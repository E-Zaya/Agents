#!/usr/bin/env node
// sfx.mjs: the sound of a short made of text and motion, written as a WAV with no dependency and no download.
//
//   node scripts/sfx.mjs <edit.json> <out.wav>
//
// It makes one dry, short tick where each screen arrives (rules/content.md 3.7: few, quiet, dry sounds, on a
// meaningful event, the attack on the frame of the event). No tick on frame 0 and none on the ending screen.
// Every tick differs a little (pitch, level) from a seed, so a row of them does not sound like a machine.
// Sounds from outside (music, recorded effects) are not fetched here: each source has its own terms (content.md 3.5).
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

export const RATE = 48000;

/** Start frame of every screen and the total length, the same arithmetic as src/Short.tsx `starts`. */
export function timeline(edit) {
  const starts = [];
  let f = 0;
  for (const s of edit.screens) { starts.push(f); f += Math.round(s.dur * edit.fps); }
  return {starts, total: f};
}

/** Seconds where a tick sounds: the arrival of every screen except the first and the ending. */
export function tickTimes(edit) {
  const {starts} = timeline(edit);
  return starts.slice(1, -1).map((f) => f / edit.fps);
}

// mulberry32: a tiny seeded generator, so the same edit always gives the same file
const rng = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** Mono samples (Float32Array, -1..1) of `seconds` of silence with a tick at each of `times`. */
export function synth(seconds, times, seed = 1) {
  const out = new Float32Array(Math.ceil(seconds * RATE));
  const rand = rng(seed);
  for (const t of times) {
    const freq = 1500 * (1 + (rand() - 0.5) * 0.16); // a small wooden knock, not a bell: no long ring
    const level = 0.5 * (1 + (rand() - 0.5) * 0.2);
    const n0 = Math.round(t * RATE);
    const len = Math.round(0.12 * RATE);
    for (let i = 0; i < len && n0 + i < out.length; i++) {
      const s = i / RATE;
      const body = Math.sin(2 * Math.PI * freq * s) * Math.exp(-s / 0.014);
      const low = Math.sin(2 * Math.PI * (freq / 3) * s) * Math.exp(-s / 0.028) * 0.7;
      const click = (rand() * 2 - 1) * Math.exp(-s / 0.0012) * 0.35;
      const attack = Math.min(1, i / 24); // 0.5 ms, so the start does not crack
      out[n0 + i] += (body + low + click) * level * attack;
    }
  }
  return out;
}

/** 16-bit stereo WAV (the same signal on both sides). */
export function wav(samples) {
  const data = Buffer.alloc(samples.length * 4);
  for (let i = 0; i < samples.length; i++) {
    const v = Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767);
    data.writeInt16LE(v, i * 4);
    data.writeInt16LE(v, i * 4 + 2);
  }
  const head = Buffer.alloc(44);
  head.write('RIFF', 0); head.writeUInt32LE(36 + data.length, 4); head.write('WAVE', 8);
  head.write('fmt ', 12); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(2, 22);
  head.writeUInt32LE(RATE, 24); head.writeUInt32LE(RATE * 4, 28); head.writeUInt16LE(4, 32); head.writeUInt16LE(16, 34);
  head.write('data', 36); head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [editPath, outPath] = process.argv.slice(2);
  if (!editPath || !outPath) { console.error('usage: node scripts/sfx.mjs <edit.json> <out.wav>'); process.exit(2); }
  const edit = JSON.parse(fs.readFileSync(editPath, 'utf8'));
  const {total} = timeline(edit);
  const times = tickTimes(edit);
  fs.mkdirSync(path.dirname(path.resolve(outPath)), {recursive: true});
  fs.writeFileSync(outPath, wav(synth(total / edit.fps, times, edit.screens.length)));
  console.log(`${outPath}: ${times.length} ticks at ${times.map((t) => t.toFixed(2)).join(', ')} s`);
}
