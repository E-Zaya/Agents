#!/usr/bin/env node
// beat-build.mjs: one command from a beat edit to a checked mp4 (rules/content.md 3.8).
//
//   node scripts/beat-build.mjs <edit.json> <out.mp4> [--draft] [--no-check]
//
//   1. reads the edit and refuses hits outside their scene, a moving line with no hit, and a missing clip or song
//   2. renders the picture, and at the same time writes the music from the same hits (beat-music.py),
//      or takes edit.song (your own song, from its first beat)
//   3. joins them at -16 LUFS with one linear gain, never above -1.5 dBTP
//   4. measures the joined file: beat-ear.py sync (sound and picture on every hit), then tools/video-check.mjs
import {spawn, spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2), flags = new Set(args.filter((a) => a.startsWith('--')));
const [editArg, outArg] = args.filter((a) => !a.startsWith('--'));
if (!editArg || !outArg) { console.error('usage: node scripts/beat-build.mjs <edit.json> <out.mp4> [--draft] [--no-check]'); process.exit(2); }
const draft = flags.has('--draft'), editPath = path.resolve(editArg), out = path.resolve(outArg);
const e = JSON.parse(fs.readFileSync(editPath, 'utf8'));

// 1. the edit
const bad = [], file = (f) => fs.existsSync(path.join(root, 'public', f));
if (!(e.bpm > 0) || !(e.fps > 0)) bad.push('bpm and fps are needed');
if (!e.scenes?.length) bad.push('scenes: at least one');
for (const [i, s] of (e.scenes ?? []).entries()) {
  const n = `scene ${i + 1}`;
  if (!s.hits?.length) { bad.push(`${n}: no hits`); continue; }
  if (s.hits.some((h, j) => h < 0 || h >= s.bars * 4 || (j && h <= s.hits[j - 1]))) bad.push(`${n}: hits go up and stay inside its ${s.bars * 4} beats`);
  if (s.move === 'wall' && s.hits.length < (s.lines ?? []).length) bad.push(`${n}: wall needs one hit for each of its ${s.lines.length} words`);
  if (s.move === 'clip' && !(s.clip && file(s.clip.file))) bad.push(`${n}: public/${s.clip?.file ?? '(clip.file)'} is not there`);
  if (s.image && !file(s.image)) bad.push(`${n}: public/${s.image} is not there`);
}
if (e.song && !file(e.song.file)) bad.push(`song: public/${e.song.file} is not there`);
if (bad.length) { console.error(bad.map((p) => `[FAIL] ${p}`).join('\n')); process.exit(1); }
const frame = (60 / e.bpm) * e.fps;
if (Math.abs(frame - Math.round(frame)) > 1e-6) console.log(`[NOTE] one beat is ${frame.toFixed(2)} frames, so some hits sit up to half a frame off. ${(60 * e.fps / Math.round(frame)).toFixed(1)} BPM is exactly ${Math.round(frame)} frames`);
const seconds = (e.scenes.reduce((n, s) => n + s.bars * 4, 0) * 60) / e.bpm;

const run = (bin, a) => new Promise((ok) => { const p = spawn(bin, a, {cwd: root, stdio: 'inherit'}); p.on('error', (x) => { console.error(String(x)); ok(2); }); p.on('close', ok); });
const remotion = path.join(root, 'node_modules', '@remotion', 'cli', 'remotion-cli.js');
if (!fs.existsSync(remotion)) { console.error('run `npm install` in this folder first'); process.exit(2); }
fs.mkdirSync(path.dirname(out), {recursive: true});
const picture = out.replace(/\.mp4$/, '.picture.mp4'), music = out.replace(/\.mp4$/, '.wav');

// 2. picture and music, side by side
const made = await Promise.all([
  run(process.execPath, [remotion, 'render', 'src/index.ts', 'Beat', picture, `--props=${editPath}`, '--muted', '--log=error', ...(draft ? ['--scale=0.5', '--crf=28'] : ['--crf=20'])]),
  e.song ? 0 : run('python3', ['scripts/beat-music.py', editPath, music]),
]);
if (made.some(Boolean)) process.exit(2);

// 3. one file
const song = e.song ? ['-ss', String(e.song.offset ?? 0), '-t', String(seconds), '-i', path.join(root, 'public', e.song.file)] : ['-i', music];
const m = spawnSync('ffmpeg', ['-nostats', ...song, '-af', 'loudnorm=print_format=json', '-f', 'null', '-'], {encoding: 'utf8'}).stderr?.match(/\{[^{}]*"input_i"[^{}]*\}/);
if (!m) { console.error('ffmpeg could not measure the music'); process.exit(2); }
const {input_i: I, input_tp: TP} = JSON.parse(m[0]), gain = Math.min(-16 - Number(I), -1.5 - Number(TP));
if (await run('ffmpeg', ['-v', 'error', '-y', '-i', picture, ...song, '-map', '0:v:0', '-map', '1:a:0', '-t', String(seconds), '-af', `volume=${gain.toFixed(2)}dB`, '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', '-ar', '48000', '-ac', '2', '-movflags', '+faststart', out])) process.exit(2);
fs.rmSync(picture);
console.log(`${path.relative(process.cwd(), out)}: ${seconds.toFixed(1)} s, gain ${gain.toFixed(1)} dB${draft ? ' (draft: half size, not for posting)' : ''}`);

// 4. the checks. With your own song a hit without a drum under it can read as off: look at it with -v
if (flags.has('--no-check')) process.exit(0);
const onBeat = await run('python3', ['scripts/beat-ear.py', 'sync', out, editPath]);
const check = [process.env.ZAYA_DIR && path.join(process.env.ZAYA_DIR, 'tools', 'video-check.mjs'), path.join(root, '..', '..', 'tools', 'video-check.mjs')].filter(Boolean).find((p) => fs.existsSync(p));
if (!check) { console.log('[SKIP] video-check.mjs not found (set ZAYA_DIR to the Agents folder). The video is not checked.'); process.exit(onBeat); }
const size = draft ? ['--size', `${Math.round(e.width / 2)}x${Math.round(e.height / 2)}`] : e.width === 1080 && e.height === 1920 ? [] : ['--size', `${e.width}x${e.height}`];
process.exit((await run(process.execPath, [check, out, ...size, '--out', path.dirname(out)])) || onBeat);
