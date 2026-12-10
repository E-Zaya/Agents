#!/usr/bin/env node
// Length and pattern check for UI labels: buttons, tabs/menu items and headings (rules/design.md §8 「文言の長さ」).
// A model writes these like explanations; it cannot count its own words reliably, so this does the counting.
// No dependencies. Usage:
//   node tools/ui-text-check.mjs <file.txt|file.json|file.arb> [...] [--lang ja|mn|en]
// .txt        : one label per line, `<kind> <lang>: <text>` (kind = button | tab | heading). Lines starting with # are skipped.
// .json/.arb  : string values; the kind comes from the key name (button/btn/cta/action, tab/menu/nav, title/heading/header),
//               other keys are skipped. Language from --lang or the file name (app_mn.arb, ja.json).
// Exit code 1 when any [FAIL] is printed. [WARN] never fails the run.

import { readFileSync } from 'node:fs';
import { basename } from 'node:path';

// ideal = what a good label usually is; max = hard limit. en/mn count words, ja counts characters
// (full-width 1, half-width 0.5). A placeholder such as {price} or {price}/year counts as one word / 2 characters.
export const LIMITS = {
  button: { en: { ideal: 2, max: 3 }, mn: { ideal: 2, max: 3 }, ja: { ideal: 6, max: 8 } },
  tab: { en: { ideal: 1, max: 2 }, mn: { ideal: 1, max: 2 }, ja: { ideal: 4, max: 6 } },
  heading: { en: { ideal: 3, max: 5 }, mn: { ideal: 3, max: 4 }, ja: { ideal: 10, max: 14 } },
};

// Sentence and explanation patterns. fail = never right in a label; warn = usually explanation, look again.
const ALL = [
  { re: /[。．.!！]$/u, fail: true, why: 'ends like a sentence' },
  { re: /[→⟶➜»]|->/u, fail: true, why: 'arrow in a label (§6)' },
  { re: /\s[—–-]\s|[:：]\s*\S/u, fail: true, why: '"word — fragment" / "word: explanation" (§6)' },
  { re: /\p{Extended_Pictographic}/u, fail: true, why: 'emoji in a label' },
  { re: /[·・]\s/u, fail: false, why: 'dot-joined meta line (§6)' },
];
const BY_LANG = {
  ja: [
    { re: /(できます|ましょう|ください|下さい|ませんか)/u, fail: true, why: 'polite sentence, not a label' },
    { re: /(ここを|こちらを|クリック|タップして)/u, fail: true, why: 'describes the gesture, not the result' },
    { re: /(するために|のために|ための|について|することで)/u, fail: false, why: 'explains the purpose' },
    { re: /(です|ます|ません|でした|ました)$/u, fail: true, why: 'sentence ending; a label is 「〜する」 or a noun (a toast may say 「保存しました」)' },
  ],
  en: [
    { re: /\b(click|tap) here\b|\bclick\b/i, fail: true, why: 'describes the gesture, not the result' },
    { re: /\b(let's|please)\b/i, fail: true, why: 'chatty filler' },
    { re: /\b(in order to|so that|which|that will|to help you|you can)\b/i, fail: false, why: 'explains the purpose' },
    { re: /^(the|a|an)\s/i, fail: false, why: 'leading article' },
  ],
  mn: [
    { re: /(дарна уу|дарж|товчийг)/iu, fail: true, why: 'describes the gesture, not the result' },
    { re: /(х(ы|и)н тулд|ийн тулд|ын тулд)/iu, fail: false, why: 'explains the purpose' },
    { re: /(та |таны |боломжтой|болно$)/iu, fail: false, why: 'sentence, not a label' },
  ],
};

const isHalf = (c) => {
  const n = c.codePointAt(0);
  return (n >= 0x20 && n <= 0x7e) || (n >= 0xff61 && n <= 0xff9f);
};
const PH = /(?:\{[^{}]*\}|%(\d+\$)?[@dsf]|\$\w+)(?:\/[\p{L}]+)?/gu; // {price}/year is one word

export const size = (text, lang) => {
  if (lang === 'ja') {
    const ph = (text.match(PH) || []).length;
    return Array.from(text.replace(PH, '').replace(/\s/g, '')).reduce((s, c) => s + (isHalf(c) ? 0.5 : 1), 0) + ph * 2;
  }
  return text.replace(PH, ' X ').trim().split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
};

export function check(kind, lang, text) {
  const out = [];
  const lim = LIMITS[kind]?.[lang];
  if (!lim) return [{ level: 'FAIL', msg: `unknown kind or language: ${kind} ${lang}` }];
  const t = text.trim();
  if (!t) return [{ level: 'FAIL', msg: 'empty' }];
  const n = size(t, lang);
  const unit = lang === 'ja' ? '字' : ' words';
  if (n > lim.max) out.push({ level: 'FAIL', msg: `${n}${unit} > ${lim.max}` });
  else if (n > lim.ideal) out.push({ level: 'WARN', msg: `${n}${unit} > ${lim.ideal} (ideal); drop a word if the meaning stays` });
  for (const p of [...ALL, ...(BY_LANG[lang] || [])]) {
    if (p.re.test(t)) out.push({ level: p.fail ? 'FAIL' : 'WARN', msg: p.why });
  }
  return out;
}

const KEY_KIND = [
  [/(button|btn|cta|action)/i, 'button'],
  [/(tab|menu|nav)/i, 'tab'],
  [/(title|heading|header)/i, 'heading'],
];
const kindOfKey = (k) => KEY_KIND.find(([re]) => re.test(k))?.[1];
const langOfFile = (f) => (basename(f).match(/(?:^|[._-])(ja|mn|en)(?=[._-]|$)/) || [])[1];

function* entries(file, forcedLang) {
  const src = readFileSync(file, 'utf8');
  if (/\.(json|arb)$/i.test(file)) {
    const lang = forcedLang || langOfFile(file);
    const walk = function* (obj, path) {
      for (const [k, v] of Object.entries(obj)) {
        if (k.startsWith('@')) continue;
        const key = path ? `${path}.${k}` : k;
        if (v && typeof v === 'object') yield* walk(v, key);
        else if (typeof v === 'string') {
          const kind = kindOfKey(k);
          if (kind) yield { at: key, kind, lang, text: v };
        }
      }
    };
    yield* walk(JSON.parse(src), '');
    return;
  }
  const lines = src.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const m = line.match(/^\s*(\w+)\s+(\w+)\s*:\s?(.*)$/);
    if (!m) {
      yield { at: `${i + 1}`, bad: `expected "<kind> <lang>: <text>", got: ${line}` };
      continue;
    }
    yield { at: `${i + 1}`, kind: m[1], lang: forcedLang || m[2], text: m[3] };
  }
}

function main(argv) {
  const files = [];
  let lang;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--lang') lang = argv[++i];
    else files.push(argv[i]);
  }
  if (!files.length) {
    console.error('usage: node tools/ui-text-check.mjs <file.txt|file.json|file.arb> [...] [--lang ja|mn|en]');
    return 2;
  }
  let fails = 0, warns = 0, count = 0;
  for (const f of files) {
    for (const e of entries(f, lang)) {
      const where = `${basename(f)}:${e.at}`;
      if (e.bad) { console.log(`[FAIL] ${where} ${e.bad}`); fails++; continue; }
      if (!e.lang) { console.log(`[FAIL] ${where} unknown language; pass --lang or name the file x.ja.json`); fails++; continue; }
      count++;
      for (const r of check(e.kind, e.lang, e.text)) {
        console.log(`[${r.level}] ${where} ${e.kind} ${e.lang} 「${e.text}」: ${r.msg}`);
        r.level === 'FAIL' ? fails++ : warns++;
      }
    }
  }
  console.log(`ui-text: ${count} labels, fail=${fails}, warn=${warns}`);
  return fails ? 1 : 0;
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('ui-text-check.mjs')) {
  process.exitCode = main(process.argv.slice(2));
}
