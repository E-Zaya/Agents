#!/usr/bin/env node
// frames.mjs: look at motion as consecutive frames. A contact sheet of the whole video shows composition and
// rhythm; it does not show how something arrives or how one screen hands over to the next (rules/content.md 3.7
// 「見方を分ける」). ffmpeg only, no browser.
//
//   node scripts/frames.mjs joins <video.mp4> <edit.json> [--out out/joins]
//        one image per join: every frame from 9 before the next screen starts to 14 after it (the leave, the
//        cut and the arrival), six frames a row. Look at every cell before the final, and again after a fix.
//   node scripts/frames.mjs strip <video.mp4> --at <seconds> [--dur 1] [--out out/strip.jpg]
//        every frame of one moment, six a row (an entrance, a counter, the ending).
//
// The sheet of the whole video is written by `$ZAYA_DIR/tools/video-check.mjs --out <folder>`, which build.mjs runs.
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {timeline} from './sfx.mjs';

const args = process.argv.slice(2);
const cmd = args[0];
const opt = (name, dflt) => { const i = args.indexOf(`--${name}`); return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : dflt; };
const COLS = 6;
const CELL = 360; // px wide: a line of text is still readable, and six fit on a screen

function need(file) {
  if (!file || !fs.existsSync(file)) { console.error(`not found: ${file ?? '(no file given)'}`); process.exit(2); }
}

function fpsOf(file) {
  const r = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=r_frame_rate', '-of', 'csv=p=0', file], {encoding: 'utf8'});
  if (r.error || r.status !== 0) { console.error('ffprobe is needed (it comes with ffmpeg)'); process.exit(2); }
  const [a, b] = r.stdout.trim().split('/').map(Number);
  return b ? a / b : a;
}

/** `count` consecutive frames starting at frame `from`, tiled into one image. */
function tile(file, fps, from, count, out) {
  const rows = Math.ceil(count / COLS);
  fs.mkdirSync(path.dirname(path.resolve(out)), {recursive: true});
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-ss', (from / fps).toFixed(4), '-i', file,
    '-vf', `select='lt(n\\,${count})',scale=${CELL}:-2,tile=${COLS}x${rows}:padding=6:margin=6:color=0x808080`,
    '-frames:v', '1', '-q:v', '3', out], {encoding: 'utf8'});
  if (r.status !== 0) { console.error(r.stderr || 'ffmpeg failed'); process.exit(2); }
  const lines = [];
  for (let row = 0; row < rows; row++) lines.push(`  row ${row + 1}: frames ${from + row * COLS}-${Math.min(from + count, from + (row + 1) * COLS) - 1}`);
  return lines.join('\n');
}

if (cmd === 'joins') {
  const [file, editPath] = [args[1], args[2]];
  need(file); need(editPath);
  const edit = JSON.parse(fs.readFileSync(editPath, 'utf8'));
  const fps = fpsOf(file);
  const {starts, total} = timeline(edit);
  const dir = opt('out', 'out/joins');
  starts.slice(1).forEach((start, i) => {
    const from = Math.max(0, start - 9);
    const count = Math.min(24, total - from);
    const out = path.join(dir, `join-${String(i + 1).padStart(2, '0')}-f${start}.jpg`);
    console.log(`${out}: screen ${i + 2} starts at frame ${start} (${(start / fps).toFixed(2)} s)\n${tile(file, fps, from, count, out)}`);
  });
  console.log('Look for: a frame with nothing on it, a cross-fade, something that stops dead before the cut, a pop.');
} else if (cmd === 'strip') {
  const file = args[1];
  need(file);
  const fps = fpsOf(file);
  const at = Number(opt('at', NaN));
  if (!Number.isFinite(at)) { console.error('strip needs --at <seconds>'); process.exit(2); }
  const dur = Number(opt('dur', 1));
  const out = opt('out', 'out/strip.jpg');
  console.log(`${out}: ${dur} s from ${at} s\n${tile(file, fps, Math.round(at * fps), Math.max(1, Math.round(dur * fps)), out)}`);
} else {
  console.error('usage:\n  node scripts/frames.mjs joins <video.mp4> <edit.json> [--out out/joins]\n  node scripts/frames.mjs strip <video.mp4> --at <seconds> [--dur 1] [--out out/strip.jpg]');
  process.exit(2);
}
