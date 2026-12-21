#!/usr/bin/env node
// build.mjs: one command from an edit file to a checked mp4.
//
//   node scripts/build.mjs <edit.json> <out.mp4> [--draft] [--no-check]
//
//   1. reads the edit and refuses what rules/content.md 3.3 forbids (a screen too short to read, too many lines)
//   2. renders the picture with Remotion (--draft: half size and a rough encode, for looking, not for posting)
//   3. lays the sound: ticks from scripts/sfx.mjs when the edit says "sound": "ticks", over public/audio.wav
//      when that file is there (music you have the right to use; it is not in git). Level: one linear gain towards
//      -16 LUFS, never above -1.5 dBTP. No compressor, so quiet stays quiet.
//   4. runs $ZAYA_DIR/tools/video-check.mjs on the result and writes its contact sheet beside the video
//
// After a draft, look at the joins as consecutive frames:  node scripts/frames.mjs joins <out.mp4> <edit.json>
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {synth, tickTimes, timeline, wav} from './sfx.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith('--')));
const [editArg, outArg] = args.filter((a) => !a.startsWith('--'));
if (!editArg || !outArg) { console.error('usage: node scripts/build.mjs <edit.json> <out.mp4> [--draft] [--no-check]'); process.exit(2); }
const draft = flags.has('--draft');
const editPath = path.resolve(editArg);
const out = path.resolve(outArg);
const edit = JSON.parse(fs.readFileSync(editPath, 'utf8'));

// 1. the edit
const problems = [];
if (!Array.isArray(edit.screens) || edit.screens.length < 2) problems.push('screens: at least 2 (a first screen and an ending)');
for (const [i, s] of (edit.screens ?? []).entries()) {
  if (!(s.dur >= 0.8 && s.dur <= 7)) problems.push(`screen ${i + 1}: dur ${s.dur} s is outside 0.8-7 s`);
  if (!Array.isArray(s.lines) || s.lines.length < 1 || s.lines.length > 3) problems.push(`screen ${i + 1}: 1 to 3 lines`);
  // Reading speed, the same counting as content-check.mjs (content.md 3.3): Japanese 6 a second with a
  // half-width character as 0.5, English and Mongolian 17 a second. "lang" in the edit overrides the guess.
  const text = (s.lines ?? []).map((l) => String(l.text ?? '')).join('').replace(/\s/g, '');
  const ja = edit.lang ? edit.lang === 'ja' : /[\u3040-\u30ff\u4e00-\u9fff]/.test((edit.screens ?? []).flatMap((x) => x.lines ?? []).map((l) => l.text).join(''));
  const units = [...text].reduce((n, c) => n + (ja && c.codePointAt(0) < 0x2e80 ? 0.5 : 1), 0);
  const limit = ja ? 6 : 17;
  if (units / s.dur > limit) problems.push(`screen ${i + 1}: ${units} units in ${s.dur} s reads at ${(units / s.dur).toFixed(1)} a second, over ${limit} (${ja ? 'ja' : 'en / mn'}); it needs ${(units / limit).toFixed(1)} s`);
}
for (const k of ['ground', 'ink', 'soft', 'accent', 'font']) if (!edit.tokens?.[k]) problems.push(`tokens.${k} is missing (take it from the app's tokens)`);
if (problems.length) { console.error(problems.map((p) => `[FAIL] ${p}`).join('\n')); process.exit(1); }
const {total} = timeline(edit);
const seconds = total / edit.fps;

const run = (bin, a, o = {}) => {
  const r = spawnSync(bin, a, {cwd: root, encoding: 'utf8', stdio: o.quiet ? 'pipe' : 'inherit'});
  if (r.error || r.status !== 0) { console.error(o.quiet ? r.stderr || String(r.error) : `${bin} failed`); process.exit(2); }
  return r;
};

// 2. the picture
fs.mkdirSync(path.dirname(out), {recursive: true});
const picture = out.replace(/\.mp4$/, '.picture.mp4');
const remotion = path.join(root, 'node_modules', '@remotion', 'cli', 'remotion-cli.js');
if (!fs.existsSync(remotion)) { console.error('run `npm install` in this folder first'); process.exit(2); }
run(process.execPath, [remotion, 'render', 'src/index.ts', 'Short', picture, `--props=${editPath}`, '--muted', '--log=error',
  ...(draft ? ['--scale=0.5', '--crf=28'] : [])]);

// 3. the sound
const bed = path.join(root, 'public', 'audio.wav');
const hasBed = fs.existsSync(bed);
const hasTicks = edit.sound === 'ticks' && tickTimes(edit).length > 0;
if (!hasBed && !hasTicks) {
  fs.renameSync(picture, out);
} else {
  const inputs = [];
  let ticks;
  if (hasTicks) {
    ticks = out.replace(/\.mp4$/, '.ticks.wav');
    fs.writeFileSync(ticks, wav(synth(seconds, tickTimes(edit), edit.screens.length)));
    inputs.push(ticks);
  }
  if (hasBed) inputs.push(bed);
  // with music under them the ticks sit 6 dB above it (content.md 3.7: 3 to 9 dB over the bed)
  const mixed = hasBed && hasTicks ? '[1:a]volume=-6dB[b];[0:a][b]amix=inputs=2:duration=first:normalize=0' : '[0:a]anull';
  const measure = spawnSync('ffmpeg', ['-v', 'info', '-nostats', ...inputs.flatMap((f) => ['-i', f]), '-t', String(seconds),
    '-filter_complex', `${mixed},loudnorm=print_format=json`, '-f', 'null', '-'], {encoding: 'utf8'});
  const json = (measure.stderr || '').match(/\{[^{}]*"input_i"[^{}]*\}/);
  if (!json) { console.error(measure.stderr || 'ffmpeg could not measure the sound'); process.exit(2); }
  const m = JSON.parse(json[0]);
  const gain = Math.min(-16 - Number(m.input_i), -1.5 - Number(m.input_tp));
  run('ffmpeg', ['-v', 'error', '-y', '-i', picture, ...inputs.flatMap((f) => ['-i', f]), '-t', String(seconds),
    '-filter_complex', `${mixed.replace(/\[(\d):a\]/g, (_, n) => `[${Number(n) + 1}:a]`)},volume=${gain.toFixed(2)}dB[a]`,
    '-map', '0:v:0', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', '-ar', '48000', '-ac', '2', '-movflags', '+faststart', out], {quiet: true});
  fs.rmSync(picture);
  if (ticks) fs.rmSync(ticks);
  console.log(`sound: ${[hasTicks && `${tickTimes(edit).length} ticks`, hasBed && 'public/audio.wav'].filter(Boolean).join(' over ')}, gain ${gain.toFixed(1)} dB`);
}
console.log(`${path.relative(process.cwd(), out)}: ${seconds.toFixed(1)} s${draft ? ' (draft: half size, not for posting)' : ''}`);

// 4. the check
if (flags.has('--no-check')) process.exit(0);
const candidates = [process.env.ZAYA_DIR && path.join(process.env.ZAYA_DIR, 'tools', 'video-check.mjs'), path.join(root, '..', '..', 'tools', 'video-check.mjs')].filter(Boolean);
const check = candidates.find((p) => fs.existsSync(p));
if (!check) { console.log('[SKIP] video-check.mjs not found (set ZAYA_DIR to the Agents folder). The video is not checked.'); process.exit(0); }
const size = draft ? ['--size', `${Math.round(edit.width / 2)}x${Math.round(edit.height / 2)}`] : edit.width === 1080 && edit.height === 1920 ? [] : ['--size', `${edit.width}x${edit.height}`];
const r = spawnSync(process.execPath, [check, out, ...size, '--out', path.dirname(out), ...(hasBed || hasTicks ? [] : ['--silent'])], {stdio: 'inherit'});
process.exit(r.status ?? 2);
