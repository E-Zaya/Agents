#!/usr/bin/env python3
"""beat-ear.py: hears what you cannot check by looking (rules/content.md 3.8).   needs numpy and ffmpeg

  python3 scripts/beat-ear.py sync <video.mp4> <edit.json>   how far sound and picture are from every hit, in the mp4
                                                             itself. Exit 1 when one of them is late or early.
  python3 scripts/beat-ear.py find <song>                    BPM and first beat of a song you have the right to use"""
import json, subprocess, sys
import numpy as np

def pcm(path, rate):
    r = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-ac', '1', '-ar', str(rate), '-f', 'f32le', '-'], capture_output=True)
    if r.returncode or not r.stdout: sys.exit(f'no sound in {path}: {r.stderr.decode().strip()}')
    return np.frombuffer(r.stdout, np.float32)

def spectra(x, win, hop): return np.abs(np.fft.rfft(np.lib.stride_tricks.sliding_window_view(x, win)[::hop] * np.hanning(win)))

def sync(mp4, edit):
    e = json.load(open(edit)); fps, rate, win, hop = e['fps'], 48000, 512, 96  # steps of 2 ms
    v = subprocess.run(['ffmpeg', '-v', 'error', '-i', mp4, '-vf', 'scale=90:160', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], capture_output=True).stdout
    v = np.frombuffer(v, np.uint8).reshape(-1, 160, 90).astype(float); moved = np.concatenate([[0], np.abs(np.diff(v, axis=0)).mean((1, 2))])
    s = np.log1p(200 * spectra(np.pad(pcm(mp4, rate), (win, 0)), win, hop)); rise = np.maximum(s[1:] - s[:-1], 0).sum(1)
    beat, ear, eye = 0, [], []
    for n, sc in enumerate(e['scenes'], 1):
        for h in sc['hits']:
            t = (beat + h) * 60 / e['bpm']; i = round(t*rate/hop); lo = max(0, i - 30)
            a = ((lo + int(np.argmax(rise[lo:i+30])))*hop + hop - win/4)/rate - t
            f = round(t*fps); g = max(range(max(1, f-3), min(len(moved), f+4)), key=lambda j: moved[j] - moved[j-1]); p = (g - f)/fps if f else 0.
            ear.append(abs(a)); eye.append(abs(p))
            if '-v' in sys.argv or abs(a) > .03: print(f'scene {n:2} beat {h:5} {t:6.2f} s  sound {a*1000:+4.0f} ms  picture {p*1000:+4.0f} ms')
        beat += sc['bars']*4
    ear, eye = np.percentile(ear, 90)*1000, np.percentile(eye, 90)*1000; ok = ear <= 20 and eye <= 1000/fps + 1
    print(f"[{'PASS' if ok else 'FAIL'}] {sum(len(x['hits']) for x in e['scenes'])} hits: 90% of the sound within {ear:.0f} ms (limit 20), 90% of the picture within {eye:.0f} ms (limit one frame)")
    return 0 if ok else 1

def find(song):
    rate, hop, win = 22050, 128, 1024
    s = np.log1p(100 * spectra(np.pad(pcm(song, rate), win//2), win, hop)); r = np.maximum(s[1:] - s[:-1], 0); k = int(200*win/rate)
    o = r.mean(1)/r.mean() + 2*r[:, :k].mean(1)/r[:, :k].mean(); o = np.maximum(o - np.convolve(o, np.ones(43)/43, 'same'), 0)  # kicks count more
    n = np.arange(len(o))*hop/rate; best = (-1, 0, 0)
    for bpm in np.arange(75, 170, .1):
        z = (o*np.exp(-2j*np.pi*n*bpm/60)).sum(); score = abs(z)*np.exp(-.5*(np.log2(bpm/118)/.7)**2)
        if score > best[0]: best = (score, bpm, (-np.angle(z)/(2*np.pi)) % 1 * 60/bpm)
    print(f'bpm {best[1]:.1f}, a beat falls at {best[2]:.3f} s (then every {60/best[1]:.4f} s). Slow songs can read as double. Which beat opens the bar is for your ear.')
    return 0

if __name__ == '__main__':
    a = [x for x in sys.argv[1:] if x != '-v']
    if a[:1] == ['sync'] and len(a) == 3: sys.exit(sync(*a[1:]))
    if a[:1] == ['find'] and len(a) == 2: sys.exit(find(a[1]))
    sys.exit(__doc__)
