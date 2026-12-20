#!/usr/bin/env node
// Machine check of a rendered web page against rules/design.md (1, 3, 4, 7), design-web.md §9 and launch.md A.
// A model that wrote the page is a lenient judge of it, so the things a machine can measure are measured here.
// It opens the page in a real browser at several widths, light and dark, and prints one line per finding.
//
//   node tools/web-check.mjs <url|file.html> [...] [--src <dir>] [--out <dir>]
//        [--widths 1440,768,375] [--no-dark] [--external] [--lighthouse] [--max-tabs 60]
//   node tools/web-check.mjs --src <dir>            source scan only (needs no browser)
//
// Needs Node 18+ and the `playwright` package with its Chromium (present in the cloud container; on a PC
// `npm i -D playwright && npx playwright install chromium` in the project). `axe-core` and `lighthouse` are
// used when the project has them and reported as [SKIP] when it does not: a skipped check is 未検証, not a pass.
//
// Exit code: 0 = no [FAIL] / 1 = at least one [FAIL] / 2 = could not run (no browser, page did not load).
//
// Limits (read these):
// - It cannot see taste: hierarchy, whether the page is about this product, whether a picture fits. The
//   screenshots it writes to --out are for the eyes; look at them (design.md 9章・11章).
// - Contrast is computed only where the background is a plain colour. Text over an image or a gradient is
//   counted under "not measured" and has to be looked at.
// - The focus walk presses Tab; a control that only appears after a click is not reached. It looks at the
//   control's own styles, so a ring drawn on a child or a wrapper is reported as not visible: look and decide.
// - Line length is an estimate from the box width and the font size.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SRC_EXT = new Set(['.css', '.scss', '.html', '.js', '.jsx', '.ts', '.tsx', '.vue', '.svelte', '.astro', '.mdx']);
const SRC_SKIP = new Set(['node_modules', '.next', '.git', 'dist', 'build', 'out', '.vercel', 'coverage', '.turbo']);

// Patterns from design-web.md §9-2. fail = forbidden by design.md 4章; warn = count and look.
export const SRC_PATTERNS = [
  { name: 'transition: all', re: /\btransition-all\b|transition(?:-property)?\s*:\s*all\b/, fail: true, why: 'design.md 4章: list the properties' },
  { name: 'scale(0)', re: /scale\(\s*0\s*\)|\bscale-0\b/, fail: true, why: 'design.md 4章: start from 0.95 + transparent' },
  { name: 'ease-in', re: /\bease-in\b(?!-)/, fail: true, why: 'design.md 4章: UI does not use ease-in' },
  { name: 'outline: none', re: /\boutline-none\b|outline\s*:\s*(?:none|0)\b/, fail: false, why: 'needs a replacement focus style (the focus walk checks it)' },
  { name: 'text-[Npx]', re: /\btext-\[\d+(?:\.\d+)?px\]/, fail: false, why: 'arbitrary size outside the type scale' },
  { name: 'uppercase', re: /\buppercase\b|text-transform\s*:\s*uppercase/, fail: false, why: 'design.md 6章: eyebrow labels' },
  { name: 'font-mono', re: /\bfont-mono\b/, fail: false, why: 'design.md 6章: monospace as a costume' },
];

/** Scan source files for the patterns above. Returns [{name, fail, why, hits:[{file,line}]}]. */
export function scanSource(dirs) {
  const found = SRC_PATTERNS.map((p) => ({ ...p, hits: [] }));
  const walk = (p) => {
    let st;
    try { st = fs.statSync(p); } catch { return; }
    if (st.isDirectory()) {
      if (SRC_SKIP.has(path.basename(p))) return;
      for (const e of fs.readdirSync(p)) walk(path.join(p, e));
    } else if (SRC_EXT.has(path.extname(p)) && st.size < 2_000_000) {
      fs.readFileSync(p, 'utf8').split('\n').forEach((text, i) => {
        for (const f of found) if (f.re.test(text)) f.hits.push({ file: p, line: i + 1 });
      });
    }
  };
  dirs.forEach(walk);
  return found;
}

function parseArgs(argv) {
  const o = { targets: [], src: [], widths: [1440, 768, 375], dark: true, external: false, lighthouse: false, maxTabs: 60, out: '' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--src') o.src.push(argv[++i]);
    else if (a === '--out') o.out = argv[++i];
    else if (a === '--widths') o.widths = argv[++i].split(',').map(Number).filter((n) => n >= 200);
    else if (a === '--no-dark') o.dark = false;
    else if (a === '--external') o.external = true;
    else if (a === '--lighthouse') o.lighthouse = true;
    else if (a === '--max-tabs') o.maxTabs = Number(argv[++i]);
    else if (a.startsWith('--')) throw new Error(`unknown option ${a}`);
    else o.targets.push(a);
  }
  return o;
}

/** Load an optional package from the project (cwd) first, then from this repo, then from NODE_PATH. */
function load(name) {
  for (const base of [pathToFileURL(path.join(process.cwd(), 'x.js')).href, import.meta.url]) {
    try { const r = createRequire(base); return { mod: r(name), file: r.resolve(name) }; } catch { /* next */ }
  }
  return null;
}

const toUrl = (t) => (/^(https?|file):/i.test(t) ? t : pathToFileURL(path.resolve(t)).href);
const slug = (u) => u.replace(/^(https?|file):\/+/i, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(-60) || 'page';

// ---- code that runs inside the page -------------------------------------------------------------

/* eslint-disable no-undef */
const inPage = {
  overflow: () => {
    const vw = document.documentElement.clientWidth;
    const over = document.documentElement.scrollWidth - vw;
    if (over <= 1) return null;
    const wide = [];
    for (const el of document.querySelectorAll('body *')) {
      const r = el.getBoundingClientRect();
      if (r.width && r.right > vw + 1) wide.push({ tag: el.tagName.toLowerCase(), cls: String(el.className || '').slice(0, 40), right: Math.round(r.right) });
    }
    wide.sort((a, b) => b.right - a.right);
    return { over, wide: wide.slice(0, 3) };
  },

  text: () => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 1;
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    const cache = new Map();
    const rgba = (c) => {
      if (cache.has(c)) return cache.get(c);
      ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = '#000'; ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1);
      const d = ctx.getImageData(0, 0, 1, 1).data; const v = [d[0], d[1], d[2], d[3] / 255];
      cache.set(c, v); return v;
    };
    const lum = ([r, g, b]) => { const f = (x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
    const over = (top, under) => { const a = top[3]; return [0, 1, 2].map((i) => top[i] * a + under[i] * (1 - a)).concat(1); };
    const background = (el) => { // null = cannot tell (image, gradient, filter)
      const layers = [];
      for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
        const cs = getComputedStyle(n);
        if (cs.backgroundImage !== 'none' || cs.backdropFilter !== 'none' && cs.backdropFilter) return null;
        const c = rgba(cs.backgroundColor);
        if (c[3] > 0) { layers.push(c); if (c[3] >= 0.999) break; }
      }
      let base = [255, 255, 255, 1];
      const canvasBg = rgba(getComputedStyle(document.documentElement).backgroundColor);
      if (canvasBg[3] === 0 && matchMedia('(prefers-color-scheme: dark)').matches && getComputedStyle(document.documentElement).colorScheme.includes('dark')) base = [18, 18, 18, 1];
      for (let i = layers.length - 1; i >= 0; i--) base = over(layers[i], base);
      return base;
    };
    const sizes = new Map(), small = [], smallJa = [], long = [], low = [];
    let unmeasured = 0;
    const ja = /[\u3040-\u30ff\u4e00-\u9fff]/;
    for (const el of document.querySelectorAll('body *')) {
      const own = [...el.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim()).map((n) => n.textContent.trim()).join(' ');
      if (!own) continue;
      const cs = getComputedStyle(el), r = el.getBoundingClientRect();
      if (!r.width || !r.height || cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) === 0) continue;
      if (r.width <= 2 && r.height <= 2) continue; // visually hidden text for screen readers
      if (cs.clip === 'rect(0px, 0px, 0px, 0px)' || cs.clipPath === 'inset(50%)') continue;
      const fs = Math.round(parseFloat(cs.fontSize) * 100) / 100;
      const label = own.slice(0, 24);
      sizes.set(fs, (sizes.get(fs) || 0) + 1);
      if (fs < 12) small.push(`${fs}px「${label}」`);
      else if (fs < 13 && ja.test(own)) smallJa.push(`${fs}px「${label}」`);
      if (el.tagName === 'P' && own.length > 40) {
        const per = Math.round(r.width / fs);
        const isJa = ja.test(own);
        if (isJa ? per > 42 : per * 2 > 80) long.push(`${isJa ? per : per * 2}${isJa ? '字' : ' chars'}/行「${label}」`);
      }
      const bg = background(el);
      if (!bg) { unmeasured++; continue; }
      const fg = over(rgba(cs.color), bg);
      const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x);
      const ratio = (a + 0.05) / (b + 0.05);
      const big = fs >= 24 || (fs >= 18.66 && Number(cs.fontWeight) >= 700);
      if (ratio < (big ? 3 : 4.5) - 0.005) low.push(`${ratio.toFixed(2)}:1 (${fs}px)「${label}」`);
    }
    return { sizes: [...sizes.keys()].sort((a, b) => b - a), small, smallJa, long, low, unmeasured };
  },

  taps: () => {
    const out = [];
    for (const el of document.querySelectorAll('a[href], button, input:not([type=hidden]), select, textarea, [role=button], summary')) {
      const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
      if (!r.width || !r.height || cs.visibility === 'hidden') continue;
      if (el.tagName === 'A' && cs.display === 'inline' && el.parentElement && el.parentElement.textContent.trim().length > el.textContent.trim().length + 10) continue; // a link inside a sentence
      const m = Math.min(r.width, r.height);
      if (m < 44) out.push({ min: Math.round(m), what: `${el.tagName.toLowerCase()}「${(el.textContent || el.getAttribute('aria-label') || el.getAttribute('name') || '').trim().slice(0, 20)}」` });
    }
    return out;
  },

  meta: () => {
    const q = (s) => document.querySelector(s);
    const content = (s) => (q(s) ? (q(s).getAttribute('content') || '').trim() : null);
    const alts = [...document.querySelectorAll('link[rel="alternate"][hreflang]')].map((l) => l.getAttribute('hreflang'));
    const heads = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].filter((h) => h.getBoundingClientRect().height).map((h) => Number(h.tagName[1]));
    const skips = []; let prev = 0;
    for (const h of heads) { if (prev && h > prev + 1) skips.push(`h${prev}→h${h}`); prev = h; }
    const name = (el) => (el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent || [...el.querySelectorAll('img[alt]')].map((i) => i.alt).join('') || (el.getAttribute('aria-labelledby') ? 'x' : '') || el.value || '').trim();
    const unnamed = [...document.querySelectorAll('a[href], button, [role=button]')].filter((el) => el.getBoundingClientRect().width && !el.closest('[aria-hidden="true"]') && !name(el)).map((el) => el.outerHTML.slice(0, 70));
    const unlabeled = [...document.querySelectorAll('input:not([type=hidden]):not([type=submit]):not([type=button]), select, textarea')].filter((el) => {
      if (!el.getBoundingClientRect().width) return false;
      return !(el.labels && el.labels.length) && !el.getAttribute('aria-label') && !el.getAttribute('aria-labelledby');
    }).map((el) => el.outerHTML.slice(0, 70));
    const imgs = [...document.querySelectorAll('img')];
    return {
      lang: document.documentElement.getAttribute('lang'), title: document.title.trim(),
      description: content('meta[name="description"]'), viewport: content('meta[name="viewport"]'),
      og: { title: content('meta[property="og:title"]'), description: content('meta[property="og:description"]'), image: content('meta[property="og:image"]') },
      hreflang: alts, h1: heads.filter((h) => h === 1).length, skips, unnamed, unlabeled,
      noAlt: imgs.filter((i) => !i.hasAttribute('alt')).map((i) => (i.getAttribute('src') || '').slice(-50)),
      broken: imgs.filter((i) => i.complete && !i.naturalWidth && i.getAttribute('src')).map((i) => (i.getAttribute('src') || '').slice(-50)),
      links: [...new Set([...document.querySelectorAll('a[href]')].map((a) => a.getAttribute('href')))],
      ids: [...document.querySelectorAll('[id]')].map((e) => e.id),
      bg: getComputedStyle(document.body).backgroundColor + '|' + getComputedStyle(document.documentElement).backgroundColor,
    };
  },

  focusPrepare: () => {
    const key = (el) => { const cs = getComputedStyle(el); return [cs.outlineStyle, cs.outlineWidth, cs.outlineColor, cs.boxShadow, cs.borderColor, cs.backgroundColor, cs.textDecorationLine, cs.color].join('|'); };
    // Visible = the control's own outline, shadow, border, background, underline or text colour differs from its unfocused state.
    const changed = (el) => {
      const before = window.__wc.before.get(el), now = key(el), cs = getComputedStyle(el);
      const ring = cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0;
      return now !== before && (ring || now.split('|').slice(3).join('|') !== before.split('|').slice(3).join('|'));
    };
    window.__wc = { key, changed, before: new WeakMap(), seen: new Set() };
    const list = [...document.querySelectorAll('a[href], button, input:not([type=hidden]), select, textarea, summary, [tabindex]:not([tabindex="-1"])')]
      .filter((el) => !el.disabled && el.getBoundingClientRect().width && getComputedStyle(el).visibility !== 'hidden');
    list.forEach((el) => window.__wc.before.set(el, key(el)));
    return list.length;
  },
  focusStep: () => {
    const el = document.activeElement;
    if (!el || el === document.body || el === document.documentElement) return { none: true };
    const w = window.__wc;
    if (w.seen.has(el)) return { again: true };
    w.seen.add(el);
    const before = w.before.get(el);
    if (before === undefined) return { skip: true };
    return { visible: w.changed(el), what: `${el.tagName.toLowerCase()}「${(el.textContent || el.getAttribute('aria-label') || el.getAttribute('name') || '').trim().slice(0, 20)}」` };
  },

  motion: () => document.getAnimations().filter((a) => a.playState === 'running' && a.effect && a.effect.getComputedTiming().iterations === Infinity)
    .map((a) => (a.animationName || a.id || (a.effect.target && a.effect.target.tagName) || 'animation')).slice(0, 5),
};
/* eslint-enable no-undef */

// ---- runner -------------------------------------------------------------------------------------

async function main() {
  let o;
  try { o = parseArgs(process.argv.slice(2)); } catch (e) { console.error(String(e.message)); process.exit(2); }
  if (!o.targets.length && !o.src.length) {
    console.error('usage: node tools/web-check.mjs <url|file.html> [...] [--src <dir>] [--out <dir>] [--widths 1440,768,375] [--no-dark] [--external] [--lighthouse]');
    process.exit(2);
  }
  const count = { fail: 0, warn: 0, skip: 0 };
  const say = (kind, msg, items = []) => {
    if (kind === 'FAIL') count.fail++; else if (kind === 'WARN') count.warn++; else if (kind === 'SKIP') count.skip++;
    console.log(`[${kind}] ${msg}`);
    items.slice(0, 5).forEach((i) => console.log(`       ${i}`));
    if (items.length > 5) console.log(`       … +${items.length - 5}`);
  };

  if (o.src.length) {
    for (const f of scanSource(o.src)) {
      if (!f.hits.length) continue;
      say(f.fail ? 'FAIL' : 'WARN', `source: ${f.name} × ${f.hits.length} — ${f.why}`, f.hits.map((h) => `${path.relative(process.cwd(), h.file)}:${h.line}`));
    }
    if (!count.fail && !count.warn) say('PASS', 'source: no banned pattern');
  }

  if (o.targets.length) {
    const pw = load('playwright');
    if (!pw) {
      say('SKIP', 'playwright is not installed here, so no page was opened (未検証). npm i -D playwright && npx playwright install chromium');
      console.log(`RESULT fail=${count.fail} warn=${count.warn} skip=${count.skip} 未検証`);
      process.exit(2);
    }
    const out = o.out || fs.mkdtempSync(path.join(os.tmpdir(), 'web-check-'));
    fs.mkdirSync(out, { recursive: true });
    let browser;
    try { browser = await pw.mod.chromium.launch(); } catch (e) {
      say('SKIP', `could not start Chromium (未検証): ${String(e.message).split('\n')[0]}`);
      console.log(`RESULT fail=${count.fail} warn=${count.warn} skip=${count.skip} 未検証`);
      process.exit(2);
    }
    const axe = load('axe-core');
    try {
      for (const target of o.targets) {
        const url = toUrl(target);
        console.log(`--- ${url}`);
        const schemes = o.dark ? ['light', 'dark'] : ['light'];
        const bgs = {};
        let meta = null;
        for (const width of o.widths) {
          for (const scheme of schemes) {
            const ctx = await browser.newContext({ viewport: { width, height: width < 500 ? 812 : 900 }, colorScheme: scheme });
            const page = await ctx.newPage();
            const errors = [];
            page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text().slice(0, 120)}`); });
            page.on('pageerror', (e) => errors.push(`error: ${String(e.message).slice(0, 120)}`));
            page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url().slice(-80)}`); });
            page.on('requestfailed', (r) => errors.push(`failed ${r.url().slice(-80)}`));
            const tag = `${width} ${scheme}`;
            try {
              const res = await page.goto(url, { waitUntil: 'load', timeout: 30000 });
              if (res && res.status() >= 400) throw new Error(`status ${res.status()}`);
            } catch (e) {
              say('FAIL', `${tag}: page did not load — ${String(e.message).split('\n')[0]}`);
              await ctx.close();
              continue;
            }
            await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
            await page.evaluate(() => document.fonts.ready.then(() => true)).catch(() => {});
            const shot = path.join(out, `${slug(url)}-${width}-${scheme}.png`);
            await page.screenshot({ path: shot, fullPage: true }).catch(() => {});

            const ov = await page.evaluate(inPage.overflow);
            if (ov) say('FAIL', `${tag}: horizontal overflow ${ov.over}px (design.md 11章 #19)`, ov.wide.map((w) => `${w.tag}.${w.cls} right=${w.right}`));

            const t = await page.evaluate(inPage.text);
            if (t.low.length) say('FAIL', `${tag}: contrast below 4.5:1 (large text 3:1) × ${t.low.length} (design.md 3章)`, t.low);
            if (scheme === 'light') {
              if (t.small.length) say('FAIL', `${tag}: text under 12px × ${t.small.length} (design.md 1章)`, t.small);
              if (t.smallJa.length) say('FAIL', `${tag}: Japanese text under 13px × ${t.smallJa.length} (design.md 1章)`, t.smallJa);
              if (t.sizes.length > 8) say('FAIL', `${tag}: ${t.sizes.length} font sizes, the scale is 6〜8 (design.md 1章): ${t.sizes.join(' / ')}`);
              if (t.long.length) say('WARN', `${tag}: long lines × ${t.long.length} (和文 40字・欧文 75 chars まで)`, t.long);
              if (t.unmeasured) console.log(`[NOTE] ${tag}: ${t.unmeasured} text block(s) sit on an image or gradient; contrast not measured, look at ${path.basename(shot)}`);
              if (width <= 768) {
                const taps = await page.evaluate(inPage.taps);
                const tiny = taps.filter((x) => x.min < 24), smallish = taps.filter((x) => x.min >= 24);
                if (tiny.length) say('FAIL', `${tag}: tap target under 24px × ${tiny.length} (design.md 7章)`, tiny.map((x) => `${x.min}px ${x.what}`));
                if (smallish.length) say('WARN', `${tag}: tap target under 44px × ${smallish.length} (touch needs 44)`, smallish.map((x) => `${x.min}px ${x.what}`));
              }
            }
            if (errors.length) say('FAIL', `${tag}: console errors or failed requests × ${errors.length}`, [...new Set(errors)]);

            const m = await page.evaluate(inPage.meta);
            bgs[scheme] = m.bg;
            if (!meta) {
              meta = m;
              if (!m.lang) say('FAIL', 'no <html lang> (design-web.md 10.4, launch.md A-1)');
              if (!m.title) say('FAIL', 'no <title> (launch.md A-1)');
              if (!m.viewport) say('FAIL', 'no <meta name="viewport">');
              if (!m.description) say('WARN', 'no meta description (launch.md A-1)');
              const noOg = Object.entries(m.og).filter(([, v]) => !v).map(([k]) => `og:${k}`);
              if (noOg.length) say('WARN', `missing ${noOg.join(' ')} (launch.md A-2)`);
              else if (!/^https?:\/\//.test(m.og.image)) say('WARN', `og:image is not an absolute URL: ${m.og.image}`);
              if (m.hreflang.length && !m.hreflang.includes('x-default')) say('WARN', `hreflang without x-default: ${m.hreflang.join(' ')} (launch.md A-3)`);
              if (m.h1 !== 1) say('WARN', `${m.h1} visible <h1> (one per page)`);
              if (m.skips.length) say('WARN', `heading levels skipped: ${m.skips.join(' ')} (design.md 7章)`);
              if (m.unnamed.length) say('FAIL', `link or button with no name × ${m.unnamed.length} (design.md 7章)`, m.unnamed);
              if (m.unlabeled.length) say('FAIL', `form field with no label × ${m.unlabeled.length} (design.md 7章)`, m.unlabeled);
              if (m.noAlt.length) say('FAIL', `<img> without alt × ${m.noAlt.length}`, m.noAlt);
              if (m.broken.length) say('FAIL', `image did not load × ${m.broken.length}`, m.broken);

              // links
              const bad = [];
              const base = new URL(url);
              let checked = 0;
              for (const href of m.links) {
                if (!href || /^(mailto|tel|javascript|data|sms):/i.test(href)) continue;
                if (href.startsWith('#')) { if (href.length > 1 && !m.ids.includes(decodeURIComponent(href.slice(1)))) bad.push(`${href} (no element with this id)`); continue; }
                let u; try { u = new URL(href, url); } catch { bad.push(`${href} (not a URL)`); continue; }
                if (u.protocol === 'file:') { if (!fs.existsSync(fileURLToPath(u.href.split('#')[0].split('?')[0]))) bad.push(`${href} (no such file)`); continue; }
                const same = u.origin === base.origin;
                if (!same && !o.external) continue;
                if (checked++ >= 200) continue;
                try {
                  const r = await ctx.request.get(u.href, { timeout: 15000, maxRedirects: 5 });
                  if (r.status() >= 400) bad.push(`${href} (${r.status()})`);
                } catch (e) { if (same) bad.push(`${href} (${String(e.message).split('\n')[0].slice(0, 60)})`); }
              }
              if (bad.length) say('FAIL', `broken links × ${bad.length} (launch.md A-5)`, bad);

              // keyboard focus
              const total = await page.evaluate(inPage.focusPrepare);
              const hidden = []; let reached = 0;
              for (let i = 0; i < Math.min(o.maxTabs, total + 5); i++) {
                await page.keyboard.press('Tab');
                await page.waitForTimeout(40);
                const s = await page.evaluate(inPage.focusStep);
                if (s.again) break;
                if (s.none || s.skip) continue;
                reached++;
                if (!s.visible) { // a ring that is transitioned (box-shadow flips halfway) shows up late: look once more
                  await page.waitForTimeout(350);
                  // eslint-disable-next-line no-undef
                  if (!(await page.evaluate(() => window.__wc.changed(document.activeElement)))) hidden.push(s.what);
                }
              }
              if (hidden.length) say('FAIL', `focus is not visible on × ${hidden.length} of ${reached} (design.md 7章: outline: none needs a replacement)`, hidden);
              else if (total) console.log(`[PASS] keyboard focus visible on ${reached} control(s)`);
              if (total > reached && reached >= o.maxTabs) console.log(`[NOTE] ${total - reached} control(s) not reached within --max-tabs ${o.maxTabs}`);

              if (axe) {
                await page.addScriptTag({ path: axe.file });
                // eslint-disable-next-line no-undef
                const res = await page.evaluate(() => axe.run(document, { resultTypes: ['violations'] }));
                const serious = res.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
                if (serious.length) say('FAIL', `axe: ${serious.length} serious rule(s)`, serious.map((v) => `${v.id} × ${v.nodes.length} — ${v.help}`));
                else console.log('[PASS] axe: no serious violation');
              } else say('SKIP', 'axe-core is not installed in this project, so the axe audit did not run (未検証). npm i -D axe-core');
            }
            await ctx.close();
          }
        }
        if (o.dark && bgs.light && bgs.dark && bgs.light === bgs.dark) console.log('[NOTE] the page background is the same in light and dark: no dark styles (fine if light-only was chosen on purpose, design.md 3章)');

        // reduced motion
        {
          const ctx = await browser.newContext({ viewport: { width: o.widths[0], height: 900 }, reducedMotion: 'reduce' });
          const page = await ctx.newPage();
          try {
            await page.goto(url, { waitUntil: 'load', timeout: 30000 });
            await page.waitForTimeout(600);
            const running = await page.evaluate(inPage.motion);
            if (running.length) say('WARN', `still animating forever with "reduce motion" on × ${running.length} (design.md 4章)`, running);
          } catch { /* load failure already reported */ }
          await ctx.close();
        }

        if (o.lighthouse) {
          const local = path.join(process.cwd(), 'node_modules', '.bin', process.platform === 'win32' ? 'lighthouse.cmd' : 'lighthouse');
          const bin = fs.existsSync(local) ? local : (spawnSync(process.platform === 'win32' ? 'where' : 'which', ['lighthouse'], { encoding: 'utf8' }).stdout || '').split('\n')[0].trim();
          if (!/^https?:/.test(url)) say('SKIP', 'lighthouse needs an http(s) URL (未検証)');
          else if (!bin) say('SKIP', 'lighthouse is not installed in this project (未検証). npm i -D lighthouse');
          else {
            const r = spawnSync(bin, [url, '--output=json', '--quiet', '--only-categories=performance', '--form-factor=mobile', '--chrome-flags=--headless=new --no-sandbox'],
              { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: { ...process.env, CHROME_PATH: process.env.CHROME_PATH || pw.mod.chromium.executablePath() }, shell: process.platform === 'win32' });
            try {
              const a = JSON.parse(r.stdout).audits;
              const lcp = a['largest-contentful-paint'].numericValue, cls = a['cumulative-layout-shift'].numericValue;
              say(lcp <= 2500 && cls <= 0.1 ? 'PASS' : 'FAIL', `lighthouse mobile: LCP ${(lcp / 1000).toFixed(2)}s (≤ 2.5) CLS ${cls.toFixed(3)} (≤ 0.1) (launch.md A-4)`);
            } catch { say('SKIP', `lighthouse did not return a report (未検証): ${(r.stderr || '').split('\n')[0].slice(0, 100)}`); }
          }
        }
      }
    } finally { await browser.close(); }
    console.log(`screenshots: ${out}`);
  }

  console.log(`RESULT fail=${count.fail} warn=${count.warn} skip=${count.skip}`);
  process.exit(count.fail ? 1 : 0);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
