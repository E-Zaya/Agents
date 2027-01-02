#!/usr/bin/env python3
"""beat-music.py: writes the music of a film cut to music from the numbers the picture uses (rules/content.md 3.8).

  python3 scripts/beat-music.py <edit.json> <out.wav>      needs numpy and scipy

Every scene names the part it wants in "sound", and each number in "hits" gets a sound at that beat:
  open   one rising note a hit            end    the same, falling, so the film can loop
  heart  a low double thump, no drums     air    drums leave; one soft note a hit
  rise   a roll that climbs, then a short silence before the next scene
  drop   the full band (the chorus)       stop   short creaks, then silence to the end of the scene
  tape   the chorus again, slowing to a halt
Everything is synthesised here, so there is no licence to clear. Change chords and the hook in CHORDS and HOOK."""
import json, sys
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt, fftconvolve

SR = 48000
CHORDS = [([57, 60, 64], 45), ([53, 57, 60], 41), ([48, 52, 55], 36), ([55, 59, 62], 43)]  # Am F C G, with the bass note
HOOK = [(0, 76), (.5, 79), (1, 76), (1.5, 74), (2.5, 72), (3, 74), (4, 76), (4.5, 79), (5, 81), (5.5, 79), (6.5, 76), (7, 74)]
ROLES = ('open', 'heart', 'air', 'rise', 'drop', 'stop', 'tape', 'end')
rng = np.random.default_rng(7)

hz = lambda note: 440 * 2 ** ((note - 69) / 12)
T = lambda sec: np.arange(int(sec * SR)) / SR
noise = lambda t: rng.uniform(-1, 1, len(t))
def filt(x, f, kind='low'): return sosfilt(butter(2, f, kind, fs=SR, output='sos'), x)
def saw(f, t, ph=0.): return .6 * sum(np.sin(2*np.pi*k*f*t + ph*k) / k for k in range(1, min(40, int(SR / 2.2 / f))))

# instruments
def kick(v=1.):
    t = T(.45); return np.tanh(1.6 * (np.sin(2*np.pi*np.cumsum(46 + 110*np.exp(-t/.035))/SR) * np.exp(-t/.22) + noise(t)*np.exp(-t/.002)*.25)) * v
def thump(v=1., f=70):
    t = T(.3); return np.tanh(1.8 * np.sin(2*np.pi*np.cumsum(f*.62 + f*.9*np.exp(-t/.03))/SR) * np.exp(-t/.09)) * v
def clap(v=1.):
    t = T(.35); e = sum(np.where(t >= o, np.exp(-np.maximum(t-o, 0)/d), 0) for o, d in ((0, .006), (.011, .006), (.022, .09)))
    return filt(noise(t), [900, 7000], 'band') * e * 1.4 * v
def snare(v=1.):
    t = T(.3); return (filt(noise(t), [900, 7000], 'band')*np.exp(-t/.11) + .5*np.sin(2*np.pi*190*t)*np.exp(-t/.05)) * v
def hat(v=1., tail=.018):
    t = T(.06 if tail < .05 else .25); return filt(noise(t), 7500, 'high') * np.exp(-t/tail) * v
def marimba(note, v=.9):
    t, f = T(.9), hz(note); return (np.sin(2*np.pi*f*t)*np.exp(-t/.35) + .35*np.sin(2*np.pi*f*3.93*t)*np.exp(-t/.06) + .1*np.sin(2*np.pi*f*9.5*t)*np.exp(-t/.02)) * v
def pluck(note, v=.6, d=.16, bright=4500):
    t = T(d + .3); x = saw(hz(note), t) + .5*saw(hz(note)*1.004, t, 1.3)
    return (filt(x, bright)*np.exp(-t/.05) + filt(x, 700)*(1 - np.exp(-t/.05))) * np.minimum(t/.002, 1) * np.exp(-t/d) * v
def pad(notes, sec, v=.5, tone=1800):
    t = T(sec + .5); x = sum(saw(hz(n)*2**(c/12), t, rng.uniform(0, 6)) for n in notes for c in (-.12, 0, .12))
    return filt(x, tone) * np.minimum(t/.2, 1) * np.where(t > sec, np.exp(-(t-sec)/.15), 1) * v / len(notes)
def sub(note, sec, v=.9):
    t, f = T(sec + .1), hz(note); return np.tanh(1.3*(np.sin(2*np.pi*f*t) + .25*np.sin(4*np.pi*f*t))) * np.minimum(t/.004, 1) * np.where(t > sec, np.exp(-(t-sec)/.03), 1) * v
def rim(f=1700, v=.9):
    t = T(.05); return (np.sin(2*np.pi*f*t)*np.exp(-t/.006) + .6*np.sin(2*np.pi*f*.53*t)*np.exp(-t/.012)) * v
def creak(note, sec=.3):
    t = T(sec); ph = np.cumsum(hz(note)*(1 + .18*t/sec))/SR
    return filt((2*(ph % 1) - 1)*(.6 + .4*np.sign(np.sin(2*np.pi*31*t))), [300, 2600], 'band') * np.minimum(t/.003, 1) * np.exp(-t/(sec*.45))

def main(edit_path, out_path):
    e = json.load(open(edit_path)); spb = 60 / e['bpm']
    at, scenes = 0., []
    for s in e['scenes']:
        if s['sound'] not in ROLES: sys.exit(f"[FAIL] sound \"{s['sound']}\": one of {', '.join(ROLES)}")
        scenes.append((at, s['bars'] * 4, s['sound'], s['hits'])); at += s['bars'] * 4
    N = int(round(at * spb * SR)); bus, kicks = {}, []
    def add(name, x, beat, gain=1., pan=0.):
        i = int(round(beat * spb * SR))
        if i >= N: return
        x = x[:N - i] * gain; b = bus.setdefault(name, np.zeros((2, N)))
        for c, g in enumerate((np.cos((pan + 1)*np.pi/4), np.sin((pan + 1)*np.pi/4))): b[c, i:i+len(x)] += x * g * 1.414
        if name == 'kick': kicks.append(i)
    def stab(ch, b, g=.45, d=.14):
        for i, n in enumerate(ch): add('stab', pluck(n + 12, .6, d), b, g, -.25 + .25*i)
    def band(b0, beats, step):  # `step` counts beats inside one chorus, so that chords and hook run on over short scenes
        for x in np.arange(0, beats, 1.):
            ch, root = CHORDS[int((step + x) // 4) % 4]; b = b0 + x
            if (step + x) % 4 == 0 or x == 0: add('pad', pad([n + 12 for n in ch], min(4 - (step + x) % 4, beats - x) * spb), b, .5)
            add('kick', kick(), b); stab(ch, b + .5); add('bass', sub(root, spb*.4), b + .5, .85); add('drums', hat(.4, .09), b + .5, pan=.3)
            for y in (.25, .75): add('drums', hat(.16), b + y, pan=-.35)
            if (step + x) % 2 == 1: add('drums', clap(.75), b)
        for loop in range(0, int(step + beats) + 8, 8):
            for x, n in HOOK:
                if step <= loop + x < step + beats: add('lead', marimba(n), b0 + loop + x - step, .72, .1); add('lead', pluck(n, .5), b0 + loop + x - step, .4, -.15)

    quiet, tapes, step, first = [], [], 0., None
    for j, (b, beats, role, hits) in enumerate(scenes):
        end = b + beats; step = step if j and scenes[j-1][2] == 'drop' else 0.
        if role in ('open', 'end'):
            notes, ch = ([69, 72, 74, 76, 79, 81], CHORDS[0]) if role == 'open' else ([79, 76, 74, 71, 69, 67], CHORDS[3])
            add('bass', sub(ch[1], beats*spb*.75), b, .5)
            for x in np.arange(0, beats, 1.): add('kick', kick(.9), b + x); add('drums', hat(.3), b + x + .5, pan=.3); x % 2 == 1 and add('drums', clap(.6), b + x)
            for i, x in enumerate(hits): add('lead', marimba(notes[i % 6]), b + x, .75); stab(ch[0], b + x, .35)
        elif role == 'heart':
            add('pad', pad(CHORDS[1][0], beats*spb, .6, 700), b, .5)
            for x in hits: add('kick', thump(1.25, 78), b + x); add('heart', thump(.7, 58), b + x + .22)
            for x in np.arange(0, beats, .5): add('drums', hat(.16), b + x, pan=.3)
        elif role == 'air':
            add('pad', pad([67, 71, 74, 79], beats*spb, .75), b, .36)
            for i, x in enumerate(hits): add('air', marimba([79, 83, 86, 91, 88, 86, 83, 86][i % 8]), b + x, .42, .45 if i % 2 else -.45)
        elif role == 'rise':
            add('pad', pad([57, 64, 69], beats*spb*.85, .6, 1500), b, .5)
            for i, x in enumerate(hits):
                u = i / max(1, len(hits) - 1); add('drums', snare(.35 + .6*u), b + x); add('kick', kick(.5 + .4*u), b + x)
                add('lead', pluck([57, 59, 60, 62, 64, 65, 67, 69, 71, 72, 76][round(u*10)] + 12, .7, .14, 1500 + 4500*u), b + x, .65)
            last = b + max(hits); quiet.append((last + (end - last)*.44, end))
        elif role == 'drop':
            first = (b, 0) if first is None else first; band(b, beats, step)
            if step == 0: t = T(1.6); add('crash', filt(noise(t), 4500, 'high')*np.exp(-t/.4)*.5, b)
            for i, x in enumerate(hits): add('drums', rim(1200 + 110*i), b + x, .8, .4 if i % 2 else -.4); stab(CHORDS[int((step + x)//4) % 4][0], b + x, .45)
            step += beats
        elif role == 'stop':
            for i, x in enumerate(hits): add('kick', kick(1 - .08*i), b + x); add('creak', creak(45 + 2*i), b + x, .9); add('drums', rim(900), b + x)
            quiet.append((b + max(hits) + .42, end))
        elif role == 'tape': tapes.append((b, beats))

    duck = np.ones(N); t = T(.64); shape = 1 - .55*np.exp(-t/.16)*np.minimum(t/.004, 1)  # the band breathes under the kick
    for i in kicks: n = min(len(shape), N - i); duck[i:i+n] = np.minimum(duck[i:i+n], shape[:n])
    wet = {'pad': .3, 'stab': .2, 'lead': .25, 'air': .6, 'drums': .06, 'crash': .3}
    t = T(1.6); rooms = [filt(rng.normal(0, 1, len(t)), 5500)*np.exp(-t/.32)*(t > .012) for _ in range(2)]; rooms = [r/np.abs(r).sum()*30 for r in rooms]
    mix = np.zeros((2, N))
    for k, x in bus.items():
        if k in ('pad', 'stab', 'bass', 'lead'): x = x * duck
        mix += x + (np.stack([fftconvolve(x[c], rooms[c])[:N] for c in range(2)])*wet[k] if k in wet else 0)
    for a, z in quiet:  # cut the room too: a silence with a tail is not a silence
        i, j, n = int(a*spb*SR), int(z*spb*SR), int(.012*SR); mix[:, i:i+n] *= np.linspace(1, 0, n)[:mix[:, i:i+n].shape[1]]; mix[:, i+n:j] = 0
    for b, beats in tapes:
        i, n = int(b*spb*SR), int(beats*spb*SR); src = mix[:, int((first[0] if first else 0)*spb*SR):].copy(); x = np.arange(n); stop = n*.58
        pos = np.where(x < stop, x - x**2/(2*stop), stop/2)
        mix[:, i:i+n] = (np.stack([np.interp(pos, np.arange(src.shape[1]), c) for c in src]) * np.clip(1.05 - x/stop, 0, 1)**.7)[:, :N-i]
    low = filt(mix.mean(0), 130); mix = np.stack([filt(filt(c, 130, 'high') + low, 28, 'high') for c in mix])  # bass in the middle
    mix /= np.sqrt((mix**2).mean()) / .16; mix = .78*np.tanh(mix/.78)  # round the peaks; beat-build.mjs sets the final level
    mix[:, -480:] *= np.linspace(1, 0, 480)
    wavfile.write(out_path, SR, (mix.T*32767).astype(np.int16))
    print(f'music: {N/SR:.1f} s at {e["bpm"]} BPM, {sum(len(s[3]) for s in scenes)} hits')

if __name__ == '__main__':
    if len(sys.argv) != 3: sys.exit(__doc__)
    main(*sys.argv[1:])
