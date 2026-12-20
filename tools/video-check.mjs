#!/usr/bin/env node
// Machine check of a rendered video file against rules/content.md 3.4・3.5 (short vertical video) or the
// App Store's app preview specification. content-check.mjs reads the script before rendering; this reads
// the mp4 after it, because a render can lose its sound, start on an empty frame or come out at the wrong size
// while the script is fine.
//
//   node tools/video-check.mjs <file.mp4> [...] [--as short|preview] [--size 1080x1920] [--out <dir>] [--silent]
//
//   --as short    (default) 1080x1920, 30 fps, H.264 yuv420p, the frame at 0 s already shows something,
//                 no black stretch, no hold over 2 s with nothing moving, last frame matches the first,
//                 sound within the levels
//   --as preview  app preview: 886x1920 or 1920x886, 15〜30 s, 30 fps or less, H.264 up to High 4.0,
//                 stereo AAC at 44.1 or 48 kHz, 500 MB or less
//   --silent      the video is meant to have no sound (a silent audio track is then not reported)
//
// It writes one contact sheet per file to --out (18 frames; with --as short the safe area x 120〜900,
// y 288〜1248 is outlined). Needs Node 18+ and ffmpeg / ffprobe on PATH; nothing else.
//
// Exit code: 0 = no [FAIL] / 1 = at least one [FAIL] / 2 = could not run (no ffmpeg, file not readable).
//
// Limits (read these):
// - It cannot read the words on screen. Whether text or a logo sits outside the safe area, is cut off or
//   overlaps has to be seen on the contact sheet (content.md 7章 #15). The box is drawn so that it can be.
// - "Last frame matches the first" compares coarse pixels: it catches a different ground or a black ending,
//   not a small shift.
// - It does not know whether the sound is licensed or where the screen footage came from (content.md 3.1・3.5).

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const SAFE = { w: 1080, h: 1920, x0: 120, x1: 900, y0: 288, y1: 1248 }; // content.md 3.4
export const LEVELS = { truePeakMax: -1, lufsMin: -20, lufsMax: -13, silentBelow: -45 }; // aim −16 LUFS
const FREEZE_WARN_S = 2; // a hold with nothing moving for longer than this (the last 1.5 s may rest)
const SPECS = {
  short: { sizes: ['1080x1920'], fps: 30, exactFps: true },
  preview: { sizes: ['886x1920', '1920x886'], fps: 30, exactFps: false, minS: 15, maxS: 30, maxBytes: 500 * 1024 * 1024 },
};

const run = (cmd, args, opts = {}) => spawnSync(cmd, args, { encoding: opts.raw ? 'buffer' : 'utf8', maxBuffer: 256 * 1024 * 1024 });
const num = (s) => { const [a, b] = String(s).split('/').map(Number); return b ? a / b : a; };

/** Mean and spread of brightness of a raw rgb24 buffer. */
export function luma(buf) {
  const n = Math.floor(buf.length / 3);
  if (!n) return { mean: 0, sd: 0 };
  let sum = 0, sq = 0;
  for (let i = 0; i < n; i++) { const y = 0.2126 * buf[i * 3] + 0.7152 * buf[i * 3 + 1] + 0.0722 * buf[i * 3 + 2]; sum += y; sq += y * y; }
  const mean = sum / n;
  return { mean, sd: Math.sqrt(Math.max(0, sq / n - mean * mean)) };
}
/** Share of pixels (0..1) that differ clearly between two raw rgb24 buffers of the same size. */
export function changed(a, b) {
  const n = Math.floor(Math.min(a.length, b.length) / 3);
  if (!n) return 1;
  let c = 0;
  for (let i = 0; i < n; i++) if (Math.abs(a[i * 3] - b[i * 3]) + Math.abs(a[i * 3 + 1] - b[i * 3 + 1]) + Math.abs(a[i * 3 + 2] - b[i * 3 + 2]) > 90) c++;
  return c / n;
}
/** Parse `key: value` pairs that ffmpeg detect filters print (freeze_start, black_start, …). */
export function intervals(text, startKey, endKey, durKey) {
  const out = [];
  const re = new RegExp(`${startKey}[:=]\\s*([\\d.]+)`, 'g');
  let m;
  while ((m = re.exec(text))) {
    const rest = text.slice(m.index);
    const start = Number(m[1]);
    const d = durKey && rest.match(new RegExp(`${durKey}[:=]\\s*([\\d.]+)`));
    const e = endKey && rest.match(new RegExp(`${endKey}[:=]\\s*([\\d.]+)`));
    out.push({ start, end: e ? Number(e[1]) : d ? start + Number(d[1]) : null });
  }
  return out;
}

function parseArgs(argv) {
  const o = { files: [], as: 'short', size: '', out: '', silent: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--as') o.as = argv[++i];
    else if (a === '--size') o.size = argv[++i];
    else if (a === '--out') o.out = argv[++i];
    else if (a === '--silent') o.silent = true;
    else if (a.startsWith('--')) throw new Error(`unknown option ${a}`);
    else o.files.push(a);
  }
  if (!SPECS[o.as]) throw new Error(`--as must be short or preview, got ${o.as}`);
  if (o.size && !/^\d+x\d+$/.test(o.size)) throw new Error(`--size must look like 1080x1920, got ${o.size}`);
  return o;
}

function main() {
  let o;
  try { o = parseArgs(process.argv.slice(2)); } catch (e) { console.error(String(e.message)); process.exit(2); }
  if (!o.files.length) {
    console.error('usage: node tools/video-check.mjs <file.mp4> [...] [--as short|preview] [--size WxH] [--out <dir>] [--silent]');
    process.exit(2);
  }
  if (run('ffprobe', ['-version']).status !== 0 || run('ffmpeg', ['-version']).status !== 0) {
    console.log('[SKIP] ffmpeg / ffprobe are not on PATH, so no file was checked (未検証)');
    process.exit(2);
  }
  const spec = SPECS[o.as];
  const sizes = o.size ? [o.size] : spec.sizes;
  const outDir = o.out || fs.mkdtempSync(path.join(os.tmpdir(), 'video-check-'));
  fs.mkdirSync(outDir, { recursive: true });
  const count = { fail: 0, warn: 0 };
  let unreadable = 0;
  const say = (kind, msg) => { if (kind === 'FAIL') count.fail++; else if (kind === 'WARN') count.warn++; console.log(`[${kind}] ${msg}`); };
  const t = (s) => `${s.toFixed(2)}s`;

  for (const file of o.files) {
    console.log(`--- ${file}`);
    const pr = run('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file]);
    let info;
    try { info = JSON.parse(pr.stdout); } catch { info = null; }
    const v = info && (info.streams || []).find((s) => s.codec_type === 'video');
    if (!v) { console.log(`[SKIP] not a readable video file (未検証): ${(pr.stderr || '').trim().split('\n')[0] || 'no video stream'}`); unreadable++; continue; }
    const a = info.streams.find((s) => s.codec_type === 'audio');
    const dur = Number(info.format.duration || v.duration || 0);
    const fps = num(v.avg_frame_rate || v.r_frame_rate);
    const size = `${v.width}x${v.height}`;
    console.log(`[NOTE] ${size} ${fps.toFixed(2)}fps ${t(dur)} ${v.codec_name}/${v.pix_fmt}${a ? ` + ${a.codec_name} ${a.channels}ch ${a.sample_rate}Hz` : ' (no audio track)'}`);

    // --- container and stream
    if (!sizes.includes(size)) say('FAIL', `size ${size}, want ${sizes.join(' or ')}${o.as === 'short' ? ' (content.md 3.4)' : ''}`);
    if (spec.exactFps ? Math.abs(fps - spec.fps) > 0.01 : fps > spec.fps + 0.01) say('FAIL', `${fps.toFixed(2)} fps, want ${spec.exactFps ? '' : 'at most '}${spec.fps}`);
    if (v.codec_name !== 'h264') say(o.as === 'preview' && v.codec_name === 'prores' ? 'NOTE' : 'FAIL', `video codec ${v.codec_name}, want h264`);
    // yuvj420p is the same 4:2:0 layout with full-range levels (what Remotion writes from JPEG frames); it plays everywhere.
    if (v.codec_name === 'h264' && !['yuv420p', 'yuvj420p'].includes(v.pix_fmt)) say('FAIL', `pixel format ${v.pix_fmt}, want yuv420p (phones and the platforms do not play the others reliably)`);
    if (o.as === 'preview') {
      if (dur < spec.minS - 0.05 || dur > spec.maxS + 0.05) say('FAIL', `length ${t(dur)}, an app preview is ${spec.minS}〜${spec.maxS} s`);
      if (fs.statSync(file).size > spec.maxBytes) say('FAIL', `file is over 500 MB`);
      if (v.codec_name === 'h264' && Number(v.level) > 40) say('FAIL', `H.264 level ${(Number(v.level) / 10).toFixed(1)}, an app preview takes up to High 4.0`);
      if (!a) say('WARN', 'no audio track: the specification asks for stereo AAC. Add a silent stereo track if the upload is refused');
      else {
        if (a.channels !== 2) say('FAIL', `audio has ${a.channels} channel(s), an app preview needs stereo`);
        if (a.codec_name !== 'aac') say('FAIL', `audio codec ${a.codec_name}, want aac`);
        if (!['44100', '48000'].includes(String(a.sample_rate))) say('FAIL', `audio sample rate ${a.sample_rate}, want 44100 or 48000`);
      }
    }

    // --- first and last frame
    const grab = (args) => run('ffmpeg', ['-v', 'error', ...args, '-vf', 'scale=54:96', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { raw: true }).stdout || Buffer.alloc(0);
    const frame = 54 * 96 * 3;
    const first = grab(['-i', file, '-frames:v', '1']).subarray(0, frame);
    const tail = grab(['-sseof', '-0.5', '-i', file]);
    const last = tail.length >= frame ? tail.subarray(tail.length - frame) : Buffer.alloc(0);
    if (first.length === frame) {
      const f = luma(first);
      if (f.mean < 12) say('FAIL', 'the first frame is black: the hook has to be on screen at 0 s (content.md 3.2)');
      else if (f.sd < 3) say('FAIL', 'the first frame is one flat colour with nothing on it: the hook has to be on screen at 0 s (content.md 3.2)');
    }
    if (last.length === frame) {
      const l = luma(last);
      if (l.mean < 12) say('FAIL', 'the last frame is black: do not end on a black screen (content.md 3.4)');
      else if (l.sd < 3) say('FAIL', 'the last frame is one flat colour with nothing on it (content.md 3.4)');
      else if (o.as === 'short' && first.length === frame) {
        const c = changed(first, last);
        if (c > 0.35) say('WARN', `the last frame differs from the first on ${Math.round(c * 100)}% of the picture: keep the ground and the picture in place and swap only the words, so that the loop does not jump (content.md 3.4)`);
      }
    }

    // --- black and frozen stretches
    // n=0.0001: a stretch counts as frozen only when nothing changes at all. A slow push under a line that is
    // being read (content.md 3.7) changes about 0.01% of full scale a frame and must not be reported as a hold;
    // measured on templates/video, the default 0.001 called its slow pushes still for half the video.
    const det = run('ffmpeg', ['-v', 'info', '-nostats', '-i', file, '-map', '0:v:0', '-vf', 'blackdetect=d=0.1:pix_th=0.10,freezedetect=n=0.0001:d=0.5', '-f', 'null', '-']).stderr || '';
    for (const b of intervals(det, 'black_start', 'black_end')) {
      const end = b.end ?? dur;
      if (b.start > 0.05 && end < dur - 0.05) say('WARN', `black frames ${t(b.start)}〜${t(end)}: no empty frame between scenes`);
    }
    const freezes = intervals(det, 'freeze_start', 'freeze_end', 'freeze_duration').map((f) => ({ start: f.start, end: Math.min(f.end ?? dur, dur) }));
    let still = 0;
    for (const f of freezes) {
      still += f.end - f.start;
      const end = Math.min(f.end, dur - 1.5); // the closing card may rest
      if (o.as === 'short' && end - f.start > FREEZE_WARN_S) say('WARN', `nothing moves ${t(f.start)}〜${t(f.end)} (${t(f.end - f.start)}): a screen that is only waiting; keep a slow move under a line that is being read, or cut (content.md 3.3・3.4)`);
    }
    if (dur) console.log(`[NOTE] fully still for ${Math.round((still / dur) * 100)}% of the video`);

    // --- sound
    if (a) {
      const eb = run('ffmpeg', ['-v', 'info', '-nostats', '-i', file, '-map', '0:a:0', '-af', 'ebur128=peak=true', '-f', 'null', '-']).stderr || '';
      const sum = eb.slice(eb.lastIndexOf('Summary:'));
      const I = Number((sum.match(/I:\s*(-?[\d.]+|-inf)\s*LUFS/) || [])[1]);
      const tp = Number((sum.match(/Peak:\s*(-?[\d.]+|-inf)\s*dBFS/) || [])[1]);
      if (Number.isNaN(I) || I < LEVELS.silentBelow) { if (!o.silent) say('WARN', 'the audio track is silent: the sound was lost on the way, or pass --silent if that is intended'); }
      else {
        console.log(`[NOTE] loudness ${I.toFixed(1)} LUFS, true peak ${Number.isNaN(tp) ? '?' : tp.toFixed(1)} dBTP`);
        if (!Number.isNaN(tp) && tp > LEVELS.truePeakMax + 0.05) say('FAIL', `true peak ${tp.toFixed(1)} dBTP, keep it at ${LEVELS.truePeakMax} or under (it clips after the platform re-encodes)`);
        if (I < LEVELS.lufsMin || I > LEVELS.lufsMax) say('WARN', `loudness ${I.toFixed(1)} LUFS, aim for −16 (between ${LEVELS.lufsMin} and ${LEVELS.lufsMax})`);
      }
    }

    // --- contact sheet for the eyes
    const sheet = path.join(outDir, `${path.basename(file).replace(/\.[^.]+$/, '')}-sheet.png`);
    const box = o.as === 'short'
      ? `drawbox=x=iw*${SAFE.x0}/${SAFE.w}:y=ih*${SAFE.y0}/${SAFE.h}:w=iw*${SAFE.x1 - SAFE.x0}/${SAFE.w}:h=ih*${SAFE.y1 - SAFE.y0}/${SAFE.h}:color=red@0.9:t=6,`
      : '';
    const sh = run('ffmpeg', ['-v', 'error', '-y', '-i', file, '-vf', `fps=${(18 / Math.max(dur, 0.6)).toFixed(4)},${box}scale=240:-2,tile=6x3:padding=6:color=white`, '-frames:v', '1', '-update', '1', sheet]);
    if (sh.status === 0 && fs.existsSync(sheet)) console.log(`[NOTE] contact sheet: ${sheet}${o.as === 'short' ? ' — look: no text or logo outside the red box, nothing cut off or overlapping (content.md 7章 #15)' : ''}`);
    else say('WARN', 'could not write the contact sheet');
  }

  console.log(`RESULT fail=${count.fail} warn=${count.warn}${unreadable ? ` unreadable=${unreadable} 未検証` : ''}`);
  process.exit(count.fail ? 1 : unreadable ? 2 : 0);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
