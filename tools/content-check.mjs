#!/usr/bin/env node
// Mechanical checks for content the `content` agent hands over (rules/content.md §7).
// It only catches what a model cannot count or see reliably: lengths, reading speed, overlapping cues,
// characters a store or platform rejects, and Latin letters hidden inside Cyrillic words.
// No dependencies. Usage:
//   node tools/content-check.mjs <file.md|file.srt|file.txt> [...] [--as <kind>] [--lang ja|mn|en]
// .md  : checks every fenced block whose info string is a known kind (```tiktok, ```srt ja, ...)
// .srt : checks cues; language from --lang or the file name (x.ja.srt)
// .txt : needs --as <kind>
// Exit code 1 when any [FAIL] is printed. [WARN] never fails the run.

import { readFileSync } from 'node:fs';
import { basename } from 'node:path';

// Post text limits. `max` is the platform's hard limit in code points; `lead` is how much shows before "more".
// `tags` is the largest number of hashtags worth sending. Sources and dates: rules/content.md §4.
export const KINDS = {
  tiktok: { max: 2200, lead: 90, tags: 5, post: true },
  reels: { max: 2200, lead: 125, tags: 5, post: true },
  'shorts-title': { max: 100, lead: 40, tags: 3, post: true },
  'shorts-desc': { max: 5000, tags: 3 },
  x: { max: 280, tags: 2, weighted: true, post: true, noLink: true },
  'x-reply': { max: 280, tags: 2, weighted: true, post: true },
  threads: { max: 500, tags: 1, post: true },
  facebook: { max: 63206, lead: 125, tags: 3, post: true },
  appstore: { max: 4000, store: true },
  'appstore-promo': { max: 170, store: true },
  'blog-title': { max: 60, lead: 32 },
  'blog-summary': { max: 120 },
};

// On-screen text and subtitles (rules/content.md §3.3). cps = reading speed limit, line = longest line, both in "units":
// for ja a full-width character is 1 and a half-width one 0.5; for mn and en every character is 1.
export const CUES = {
  ja: { cps: 6, line: 13, lines: 3 },
  mn: { cps: 17, line: 26, lines: 3 },
  en: { cps: 17, line: 26, lines: 3 },
};
const MIN_CUE = 0.8; // seconds a screen of text must stay
const MAX_CUE = 7;
const LONG_VIDEO = 35; // warn above this; the default length is 15-35 s
const HOOK = 2; // warn when the first screen stays longer than this
const SLOW = 2; // warn when a screen longer than 2.5 s shows fewer units per second than this (ja)
const HOOK_TEXT = { ja: 12, mn: 34, en: 34 }; // warn when the first screen has more to read than this (§3.2)
const JA = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u;

// Phrases that mark text as machine-made or as hype (rules/content.md §6). Warn only: a human decides.
const PHRASES = [
  /いかがでしたか/, /ではないでしょうか/, /徹底解説/, /完全ガイド/, /必見/, /知らないと損/, /の世界へようこそ/,
  /紐解/, /魅力を(ご)?紹介/, /さあ、.{0,12}しょう/, /次のレベルへ/, /シームレス/,
  /\b(unlock|elevate|game[- ]changer|seamless(ly)?|dive in|delve)\b/i, /in today's .{0,20} world/i,
  /whether you're/i, /not just .{1,40}, it's/i, /—/,
  // The maker's words leaking into what viewers read (rules/content.md §4).
  /(教材|素材)から/, /着地/, /台帳/,
  // Pleas and sympathy instead of content (rules/content.md §4).
  /よろしくお願いします/, /応援(して|よろしく|お願い)/, /ぜひ.{0,10}(ダウンロード|使って|見て)/, /寝ずに/,
  /please (download|support|check)/i,
];

// A post whose first line is an announcement only means something to people who already follow the account
// (rules/content.md §4). Warn on the first line of post kinds.
const ANNOUNCE = /(リリースしました|リリース(の)?お知らせ|お知らせ|公開しました|新しいアプリ|新アプリ|\b(released|now available|now live|launch(ed|ing)?|announc(e|ing))\b)/i;

const results = { pass: 0, fail: 0, warn: 0 };
const say = (level, where, msg) => {
  results[level.toLowerCase()] += 1;
  console.log(`[${level}] ${where} ${msg}`);
};

const cp = (s) => Array.from(s);
const isHalf = (c) => {
  const n = c.codePointAt(0);
  return (n >= 0x20 && n <= 0x7e) || (n >= 0xff61 && n <= 0xff9f);
};
export const units = (s, lang) =>
  cp(s.replace(/\s/g, '')).reduce((sum, c) => sum + (lang === 'ja' && isHalf(c) ? 0.5 : 1), 0);

// X counts CJK and most non-Latin code points as 2 and URLs as 23.
export const xWeight = (s) =>
  cp(s.replace(/https?:\/\/\S+/g, 'x'.repeat(23))).reduce((sum, c) => {
    const n = c.codePointAt(0);
    const light = n <= 0x10ff || (n >= 0x2000 && n <= 0x200d) || (n >= 0x2010 && n <= 0x201f) || (n >= 0x2032 && n <= 0x2037);
    return sum + (light ? 1 : 2);
  }, 0);

// A word that mixes Cyrillic and Latin letters is almost always a look-alike slip (Latin "a" in "Сaйн").
export const mixedWords = (s) =>
  (s.match(/[\p{Script=Cyrillic}\p{Script=Latin}\p{M}]+/gu) || []).filter((w) => /\p{Script=Cyrillic}/u.test(w) && /\p{Script=Latin}/u.test(w));

// App Store Connect rejects emoji, arrows and stars in description and promotional text.
// A black square (U+25A0) went through review on 2026-11-28 but was rejected as an invalid character on 2026-12-10,
// so it is stopped. Other shapes in U+2200-25FF only warn.
const STORE_REJECTS = [[0x2190, 0x21ff], [0x2600, 0x27bf], [0x27f0, 0x27ff], [0x2900, 0x297f], [0x2b00, 0x2bff], [0xffe9, 0xffec]];
export const storeBad = (s) =>
  cp(s).filter((c) => {
    const n = c.codePointAt(0);
    return n > 0xffff || n === 0x25a0 || /\p{Extended_Pictographic}/u.test(c) || STORE_REJECTS.some(([a, b]) => n >= a && n <= b);
  });
export const storeDoubt = (s) =>
  cp(s).filter((c) => {
    const n = c.codePointAt(0);
    return n >= 0x2200 && n <= 0x25ff && !storeBad(c).length;
  });

const hashtags = (s) => s.match(/(^|\s)[#＃][^\s#＃]+/g) || [];

function checkText(kind, text, where) {
  const rule = KINDS[kind];
  const body = text.trim();
  if (!body) return say('FAIL', where, `${kind}: empty`);
  const len = rule.weighted ? xWeight(body) : cp(body).length;
  if (len > rule.max) say('FAIL', where, `${kind}: ${len} > ${rule.max} characters`);
  else say('PASS', where, `${kind}: ${len}/${rule.max} characters`);
  if (rule.tags !== undefined && hashtags(body).length > rule.tags)
    say('FAIL', where, `${kind}: ${hashtags(body).length} hashtags > ${rule.tags}`);
  if (rule.post) {
    const m = ANNOUNCE.exec(body.split('\n')[0]);
    if (m) say('WARN', where, `${kind}: first line opens with an announcement ("${m[0]}"); start with what the reader gets, a number or a surprise`);
  }
  if (rule.noLink && /https?:\/\//.test(body))
    say('WARN', where, `${kind}: link in the post itself; put it in your own reply (a \`x-reply\` block)`);
  if (rule.lead) {
    const first = body.split('\n')[0];
    if (cp(first).length > rule.lead)
      say('WARN', where, `${kind}: first line is ${cp(first).length} characters; only about ${rule.lead} show before "more"`);
  }
  if (rule.store) {
    const bad = [...new Set(storeBad(body))];
    if (bad.length) say('FAIL', where, `${kind}: characters the store rejects: ${bad.join(' ')}`);
    const doubt = [...new Set(storeDoubt(body))];
    if (doubt.length) say('WARN', where, `${kind}: symbols the store may reject: ${doubt.join(' ')}`);
  }
}

const toSec = (t) => {
  const m = /^(\d{2}):(\d{2}):(\d{2})[,.](\d{3})$/.exec(t.trim());
  return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] + +m[4] / 1000 : NaN;
};

function checkCues(lang, text, where) {
  const rule = CUES[lang];
  if (!rule) return say('FAIL', where, `srt: unknown language "${lang}" (use ja, mn or en)`);
  const blocks = text.trim().split(/\n\s*\n/).filter((b) => b.trim());
  if (!blocks.length) return say('FAIL', where, 'srt: no cues');
  let prevEnd = 0;
  let bad = 0;
  blocks.forEach((block, i) => {
    const lines = block.trim().split('\n');
    const at = `${where} cue ${i + 1}`;
    const timing = /^(.+?)\s*-->\s*(.+)$/.exec(lines[1] || '');
    const start = timing ? toSec(timing[1]) : NaN;
    const end = timing ? toSec(timing[2]) : NaN;
    const fail = (msg) => { bad += 1; say('FAIL', at, msg); };
    if (lines[0].trim() !== String(i + 1)) fail(`number is "${lines[0].trim()}", expected ${i + 1}`);
    if (Number.isNaN(start) || Number.isNaN(end)) return fail('timing must look like 00:00:01,000 --> 00:00:03,500');
    const body = lines.slice(2);
    const dur = end - start;
    if (dur <= 0) return fail('ends before it starts');
    if (start < prevEnd - 0.001) fail(`overlaps the cue before it (starts ${start}s, previous ends ${prevEnd}s)`);
    prevEnd = end;
    if (i === 0 && dur > HOOK + 0.001) say('WARN', at, `first screen stays ${dur.toFixed(1)}s; a hook should read within ${HOOK}s`);
    if (!body.join('').trim()) return fail('no text');
    if (i === 0) {
      // In a Japanese video a line with no Japanese in it is the word being shown, not text to read.
      const read = lang === 'ja' ? body.filter((line) => JA.test(line)) : body;
      const n = units(read.join(''), lang);
      if (n > HOOK_TEXT[lang]) say('WARN', at, `first screen has ${n} characters to read > ${HOOK_TEXT[lang]} (${lang})`);
    }
    if (dur < MIN_CUE) fail(`${dur.toFixed(2)}s on screen < ${MIN_CUE}s`);
    if (dur > MAX_CUE) say('WARN', at, `${dur.toFixed(1)}s on screen > ${MAX_CUE}s`);
    if (body.length > rule.lines) fail(`${body.length} lines > ${rule.lines}`);
    body.forEach((line) => {
      const w = units(line, lang);
      if (w > rule.line) fail(`line "${line}" is ${w} > ${rule.line} (${lang})`);
    });
    const speed = units(body.join(''), lang) / dur;
    if (lang === 'ja' && dur > 2.5 && speed < SLOW) say('WARN', at, `reads in ${(units(body.join(''), lang) / rule.cps).toFixed(1)}s but stays ${dur.toFixed(1)}s; the viewer waits`);
    if (speed > rule.cps) fail(`reads at ${speed.toFixed(1)}/s > ${rule.cps}/s (${lang}); needs ${(units(body.join(''), lang) / rule.cps).toFixed(1)}s`);
  });
  if (prevEnd > LONG_VIDEO) say('WARN', where, `srt: runs ${prevEnd.toFixed(0)}s; the default is 15-35s`);
  if (!bad) say('PASS', where, `srt ${lang}: ${blocks.length} cues, ${prevEnd.toFixed(1)}s`);
}

function checkMixed(text, where) {
  const mixed = [...new Set(mixedWords(text))];
  if (mixed.length) say('FAIL', where, `Latin letters inside Cyrillic words: ${mixed.join(', ')}`);
}

function checkPhrases(text, where, firstLine = 1) {
  text.split('\n').forEach((line, i) => {
    PHRASES.forEach((re) => {
      const m = re.exec(line);
      if (m) say('WARN', `${where}:${firstLine + i}`, `phrase to rewrite: "${m[0]}"`);
    });
  });
}

function checkWhole(text, where) {
  checkMixed(text, where);
  checkPhrases(text, where);
}

function checkMarkdown(text, where) {
  const fence = /^```([^\n`]*)\n([\s\S]*?)^```\s*$/gm;
  let m;
  let found = 0;
  let measured = 0; // blocks other than blog-title / blog-summary
  while ((m = fence.exec(text))) {
    const [kind, lang] = m[1].trim().split(/\s+/);
    const line = text.slice(0, m.index).split('\n').length;
    if (kind === 'srt') { found += 1; checkCues(lang, m[2], `${where}:${line}`); }
    else if (KINDS[kind]) { found += 1; checkText(kind, m[2], `${where}:${line}`); }
    else continue;
    if (!kind.startsWith('blog-')) { measured += 1; checkPhrases(m[2], where, line + 1); }
  }
  checkMixed(text, where);
  if (!found) say('WARN', where, 'no fenced blocks with a known kind; nothing was measured');
  // A file with no post or cue blocks is prose (a blog draft): read all of it for phrases.
  if (!measured) checkPhrases(text, where);
}

function main(argv) {
  const files = [];
  let as = null;
  let lang = null;
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--as') as = argv[++i];
    else if (argv[i] === '--lang') lang = argv[++i];
    else files.push(argv[i]);
  }
  if (!files.length) {
    console.error('usage: content-check.mjs <file.md|file.srt|file.txt> [...] [--as <kind>] [--lang ja|mn|en]');
    console.error(`kinds: ${Object.keys(KINDS).join(' ')} | srt <ja|mn|en>`);
    return 2;
  }
  for (const file of files) {
    let text;
    try { text = readFileSync(file, 'utf8').replace(/\r\n/g, '\n').replace(/^﻿/, ''); }
    catch { say('FAIL', file, 'cannot read'); continue; }
    const name = basename(file);
    if (name.endsWith('.srt')) {
      checkCues(lang || (/\.(ja|mn|en)\.srt$/.exec(name) || [])[1], text, name);
      checkWhole(text, name);
    } else if (as) {
      if (!KINDS[as]) { say('FAIL', name, `unknown kind "${as}"`); continue; }
      checkText(as, text, name);
      checkWhole(text, name);
    } else if (name.endsWith('.md')) checkMarkdown(text, name);
    else say('FAIL', name, 'give --as <kind> for a text file');
  }
  console.log(`RESULT pass=${results.pass} fail=${results.fail} warn=${results.warn}`);
  return results.fail ? 1 : 0;
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) process.exit(main(process.argv.slice(2)));
