import React from 'react';
import {AbsoluteFill, Img, OffthreadVideo, Sequence, staticFile, useCurrentFrame} from 'remotion';
import {accel, approach, at, clamp01, mix, pulse, safeArea, settle} from './kit';
import {Behind, Grain, type World} from './World';

// A film cut to music (rules/content.md 3.8). One scene = one word that does what it means, on the beats of its bars.
// Every move starts on a number in `hits` of edits/beat.json, and scripts/beat-music.py sounds the same number.
// Nothing here starts on a hand-typed frame: that is what keeps the picture on the music when the edit changes.

export type Move = 'pop' | 'beat' | 'spin' | 'float' | 'grow' | 'scatter' | 'bounce' | 'wall' | 'edge' | 'droop' | 'clip';
export type Scene = {
  bars: number; // length in bars of 4 beats; 0.25 is one beat
  hits: number[]; // beats from the start of the scene
  move: Move;
  lines?: string[]; // big text. `pop` and `beat` bring line n on hit n; `wall` brings one word a hit
  sub?: string; // one small line (a translation, a label)
  sound: string; // the part the music plays, see beat-music.py
  ground: string; ink: string;
  world?: World; cut?: string[]; // what stands behind the word and its paper colours, back to front (World.tsx)
  image?: string; // a cut-out under public/ that jumps on the beat
  clip?: {file: string; at: number}; // a real screen recording: its frame `at` (the answer, the change) lands on the last hit
};
export type BeatEdit = {
  fps: number; width: number; height: number; bpm: number;
  song?: {file: string; offset: number}; // your own song under public/ and the second its first beat falls on (beat-ear.py find)
 
  font: string; fonts?: {family: string; file: string; weight?: number}[]; scenes: Scene[];
};

/** Frames of every scene and its hits, rounded from the song's clock so that nothing drifts over the film. */
export const plan = (e: BeatEdit) => {
  const fb = (60 / e.bpm) * e.fps;
  let beat = 0;
  const scenes = e.scenes.map((s) => {
    const from = Math.round(beat * fb), b0 = beat;
    beat += s.bars * 4;
    return {from, to: Math.round(beat * fb), hits: s.hits.map((h) => Math.round((b0 + h) * fb) - from)};
  });
  return {scenes, total: Math.round(beat * fb), fb};
};

const Scn: React.FC<{s: Scene; f: number; h: number[]; len: number; fb: number; e: BeatEdit}> = ({s, f, h, len, fb, e}) => {
  const k = e.width / 1080, box = safeArea(e.width, e.height), cx = box.left + box.width / 2;
  const lines = s.lines ?? [], longest = Math.max(1, ...lines.map((l) => [...l].length));
  const room = (box.height - (s.image ? 200 * k : 0) - (s.sub ? 90 * k : 0)) / Math.max(1, lines.length);
  const size = Math.min((box.width / longest) * 0.94, room * 0.9, 330 * k);
  const top = box.top + (s.sub ? 90 * k : 0), q = pulse(f, h);
  const here = (n: number) => approach(at(f, (h[Math.min(n, h.length - 1)] ?? 0) - 2, 11)); // already well on its way on the hit itself
  const ch = (c: string, key: React.Key, x: number, y: number, o: {r?: number; sx?: number; sy?: number; size?: number; base?: string} = {}) => {
    const z = o.size ?? size;
    return <div key={key} style={{position: 'absolute', left: x - z / 2, top: y - z / 2, width: z, height: z, lineHeight: `${z}px`, fontSize: z, textAlign: 'center',
      transformOrigin: o.base ?? '50% 50%', transform: `rotate(${o.r ?? 0}deg) scale(${o.sx ?? 1},${o.sy ?? 1})`}}>{c}</div>;
  };
  // every letter at its place in the block, for the moves that act on single letters
  const letters = lines.flatMap((l, row) => [...l].map((c, i) => ({c, row, i, x: cx + (i - ([...l].length - 1) / 2) * size * 1.04, y: top + room * (row + 0.5)})));
  let body: React.ReactNode = null;

  if (s.move === 'pop' || s.move === 'beat') {
    body = <div style={{position: 'absolute', inset: 0, transformOrigin: `${cx}px ${top + (room * lines.length) / 2}px`, transform: `scale(${s.move === 'beat' ? 0.96 + q * 0.12 : 1 + q * 0.03})`}}>
      {lines.map((l, n) => f >= (h[Math.min(n, h.length - 1)] ?? 0) - 1 && <div key={n} style={{position: 'absolute', left: 0, width: cx * 2, top: top + room * n, height: room, lineHeight: `${room}px`, textAlign: 'center', whiteSpace: 'nowrap', fontSize: size,
        transform: `translateY(${n === 0 && s.move === 'pop' ? 0 : mix(here(n), -70 * k, 0)}px) scale(${1 + pulse(f, [h[n] ?? 0], 4) * 0.12})`}}>{l}</div>)}
    </div>;
  } else if (s.move === 'spin') {
    let a = 0; // a quarter turn on each hit, a whole one on the last
    h.forEach((t, i) => { if (i) a += (i === h.length - 1 ? 360 : 90) * approach(at(f, t - 1, fb * 0.9)); });
    const R = mix(approach(at(f, -2, 10)), 520, 290) * k, cy = box.top + box.height * (s.sub ? 0.52 : 0.47);
    body = letters.map((g, i) => { const t = ((-135 + (i * 360) / letters.length + a) * Math.PI) / 180; return ch(g.c, i, cx + R * Math.cos(t), cy + R * Math.sin(t), {size: Math.min(size, 250 * k)}); });
  } else if (s.move === 'float') {
    body = letters.map((g, i) => {
      const up = h.reduce((n, t, j) => n + (j % letters.length === i ? Math.sin(Math.PI * clamp01((f - t) / (fb * 1.6))) : 0), 0) * 60 * k;
      return ch(g.c, i, g.x + Math.sin(f / 15 + i * 1.6) * 14 * k, g.y - up, {r: Math.sin(f / 13 + i * 2) * 7, size: size * 0.9});
    });
  } else if (s.move === 'grow') {
    const g = h.reduce((n, t) => n + approach(at(f, t - 1, 7)) / h.length, 0), H = room * lines.length;
    body = <div style={{position: 'absolute', inset: 0, transformOrigin: `${cx}px ${top + H}px`, transform: `scale(${mix(g, 0.34, 1)},${mix(g, 0.2, 1)})`}}>{letters.map((l, i) => ch(l.c, i, l.x, l.y))}</div>;
  } else if (s.move === 'scatter') {
    const p = approach(at(f, h[0] + 2, 16)) + at(f, h[0] + 2, len) * 0.3, mid = top + (room * lines.length) / 2;
    body = letters.map((g, i) => ch(g.c, i, g.x + Math.sign(g.x - cx || 1) * (90 + i * 14) * k * p, g.y + Math.sign(g.y - mid || 1) * (110 + i * 12) * k * p, {r: (i % 2 ? 1 : -1) * (26 + i * 5) * p, sx: 1 + q * 0.12, sy: 1 + q * 0.12}));
  } else if (s.move === 'bounce') {
    body = letters.map((g, i) => { const u = Math.abs(Math.sin(Math.PI * (f / fb + i * 0.25))); return ch(g.c, i, g.x, g.y - u * 60 * k, {sx: 1.08 - u * 0.1, sy: 0.9 + u * 0.14}); });
  } else if (s.move === 'wall') {
    const rows = Math.ceil(lines.length / 2), rh = Math.min((box.height - (s.sub ? 90 * k : 0)) / rows, 176 * k), z = Math.min((box.width / 2 / longest) * 0.92, rh * 0.62);
    body = lines.map((l, i) => {
      const t = h[i] ?? 0, L = i % 2 === 0;
      return f >= t - 1 && <div key={i} style={{position: 'absolute', left: box.left + (L ? 0 : box.width / 2), width: box.width / 2, top: top + Math.floor(i / 2) * rh, height: rh, lineHeight: `${rh}px`, textAlign: 'center', whiteSpace: 'nowrap', fontSize: z,
        transform: `translateX(${mix(approach(at(f, t - 2, 9)), (L ? -400 : 400) * k, 0)}px) scale(${1 + pulse(f, [t], 4) * 0.08 + (f > t + 6 ? q * 0.045 : 0)})`}}>{l}</div>;
    });
  } else if (s.move === 'edge') { // steps in from the left, each step shorter, and stops against the right edge of the safe area
    const n = h.length, left = h.reduce((v, t, i) => v - ((i === 0 ? 0.45 : (0.55 * (n - i)) / ((n * (n - 1)) / 2 || 1)) * approach(at(f, t - 1, 9))), 1);
    const held = f > h[n - 1] + 6 ? Math.sin(f * 1.9) * 2.2 * k : 0;
    body = letters.map((g, i) => ch(g.c, i, g.x - left * 1000 * k + held, g.y, {r: q * 6, base: '50% 100%'}));
  } else if (s.move === 'droop') {
    body = letters.map((g, i) => { const d = settle(at(f, 4 + i * fb * 0.45, fb * 1.9)); return ch(g.c, i, g.x, g.y + d * 60 * k + at(f, len / 2, len / 2) * 10 * k, {r: (i % 2 ? -1 : 1) * (9 + i) * d, sx: 1 + d * 0.13, sy: 1 - d * 0.3, base: '50% 100%'}); });
  } else if (s.move === 'clip' && s.clip) {
    const land = h[h.length - 1];
    body = <div style={{position: 'absolute', inset: 0, transformOrigin: '45% 45%', transform: `translateY(${mix(approach(at(f, 0, 12)), e.height * 0.45, 0)}px) scale(${1 + 0.035 * approach(at(f, land, 16)) + q * 0.012})`}}>
      <OffthreadVideo muted src={staticFile(s.clip.file)} startFrom={Math.max(0, s.clip.at - land)} style={{width: '100%', height: '100%', objectFit: 'contain'}} /></div>;
  }

  const hop = (f % fb) / fb, sq = Math.exp(-(f % fb) / 2.6);
  return <AbsoluteFill style={{backgroundColor: s.ground, color: s.ink, overflow: 'hidden'}}>
    {s.world && <Behind w={s.world} f={f} h={h} cut={s.cut ?? [s.ink]} />}
    <div style={{position: 'absolute', inset: 0, textShadow: s.move === 'clip' ? undefined : `0 ${8 * k}px 0 rgba(20,24,28,.18)`}}>{body}</div>
    {s.sub && <div style={{position: 'absolute', left: box.left, width: box.width, top: box.top, textAlign: 'center', fontSize: 50 * k, whiteSpace: 'nowrap'}}>{s.sub}</div>}
    {s.image && <div style={{position: 'absolute', left: cx - 150 * k, top: box.top + box.height + 318 * k, width: 300 * k, height: 44 * k, borderRadius: '50%', backgroundColor: '#14181C', opacity: 0.2 - Math.sin(Math.PI * hop) * 0.09, transform: `scale(${1 - Math.sin(Math.PI * hop) * 0.25})`}} />}
    {s.image && <Img src={staticFile(s.image)} style={{position: 'absolute', left: cx - 260 * k, top: box.top + box.height - 180 * k - Math.sin(Math.PI * hop) * 70 * k, width: 520 * k, height: 520 * k, objectFit: 'contain', transformOrigin: '50% 100%', transform: `scale(${1 + sq * 0.12},${1 - sq * 0.14})`}} />}
  </AbsoluteFill>;
};

export const Beat: React.FC<BeatEdit> = (e) => {
  const f = useCurrentFrame(), p = plan(e);
  // the last screen leaves upward as the film ends, so the loop starts on a clean ground
  const out = accel(at(f, p.total - 7, 7));
  return <AbsoluteFill style={{fontFamily: e.font, fontWeight: 700, backgroundColor: e.scenes[0].ground}}>
    <style>{(e.fonts ?? []).map((x) => `@font-face{font-family:'${x.family}';src:url(${staticFile(x.file)});font-weight:${x.weight ?? 700};font-display:block;}`).join('')}</style>
    {e.scenes.map((s, i) => {
      const {from, to, hits} = p.scenes[i];
      if (f < from || f >= to) return null;
      return <Sequence key={i} from={from} durationInFrames={to - from}><AbsoluteFill style={{transform: s.move === 'clip' || i === 0 ? undefined : `translateY(${i === e.scenes.length - 1 ? -out * 50 : 0}%) scale(${1 + 0.05 * Math.exp(-(f - from) / 4)})`}}><Scn s={s} f={f - from} h={hits} len={to - from} fb={p.fb} e={e} /></AbsoluteFill></Sequence>;
    })}
    {e.scenes[p.scenes.findIndex((x) => f < x.to)]?.move !== 'clip' && <Grain f={f} size={e.width / 2.25} />}
  </AbsoluteFill>;
};
