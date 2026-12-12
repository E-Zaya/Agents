#!/usr/bin/env node
// 週の数字を集め、docs/marketing/metrics.csv に積み、変化が誤差かどうかを判定する道具（依存なし、Node 18+）。
// 決まりは rules/analytics.md。暗算しないためにある — 率・前週比・誤差の判定は必ずここで出す。
//
//   node tools/metrics.mjs asc-apps                              ASC のアプリと公開の状態
//   node tools/metrics.mjs asc-setup --app <id> [--confirm]      レポートの依頼を見る。--confirm で作る（書き込み。ユーザーの OK が先）
//   node tools/metrics.mjs asc-reports --app <id>                読めるレポートの名前
//   node tools/metrics.mjs asc-week --app <id> [--week 2026-W48] [--csv <path>]
//   node tools/metrics.mjs weekly [--week 2026-W50] [--events <json>] [--write] [--root <repo の親>]
//                                                               5 アプリの週の表（project chat に貼る形）。--write で各 repo の metrics.csv に足す
//   node tools/metrics.mjs add --csv <path> --week 2026-W48 --metric web_visitors --value 120 --source vercel [--note "..."]
//   node tools/metrics.mjs trend --csv <path> [--weeks 8]
//   node tools/metrics.mjs check 6/50 14/60      率（1つなら幅、2つなら差）
//   node tools/metrics.mjs check 40 55           件数の前後（DL・購入・登録のように1件ずつ起きる数だけ）

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

// ───────── 週（ISO 8601。月曜〜日曜、UTC。Apple の週次レポートと同じ区切り）─────────

const DAY = 86400000;
const ymd = (d) => d.toISOString().slice(0, 10);
const utc = (s) => new Date(`${s}T00:00:00Z`);
const addDays = (s, n) => ymd(new Date(utc(s).getTime() + n * DAY));

export function isoWeek(date) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dow = d.getUTCDay() || 7; // 月=1 … 日=7
  d.setUTCDate(d.getUTCDate() + 4 - dow); // その週の木曜が属する年が ISO の年
  const year = d.getUTCFullYear();
  const week = Math.ceil(((d - Date.UTC(year, 0, 1)) / DAY + 1) / 7);
  return `${year}-W${String(week).padStart(2, '0')}`;
}

export function weekRange(week) {
  const m = /^(\d{4})-W(\d{2})$/.exec(week);
  if (!m) throw new Error(`週の形が違う（例 2026-W48）: ${week}`);
  const jan4 = new Date(Date.UTC(Number(m[1]), 0, 4)); // 1月4日は必ず第1週
  const monday = new Date(jan4.getTime() - ((jan4.getUTCDay() || 7) - 1) * DAY + (Number(m[2]) - 1) * 7 * DAY);
  if (isoWeek(monday) !== week) throw new Error(`その年に無い週: ${week}`);
  const days = Array.from({ length: 7 }, (_, i) => ymd(new Date(monday.getTime() + i * DAY)));
  return { start: days[0], end: days[6], days };
}

/** today（YYYY-MM-DD）より前に終わった最後の週。 */
export function lastCompleteWeek(today) {
  return isoWeek(new Date(utc(today).getTime() - (utc(today).getUTCDay() || 7) * DAY));
}

const shiftWeek = (week, n) => isoWeek(utc(addDays(weekRange(week).start, n * 7)));

// ───────── metrics.csv（縦持ち・追記のみ。同じ week+metric は後の行が正）─────────

export const HEADER = ['week', 'metric', 'value', 'source', 'read_on', 'note'];
const METRIC_RE = /^[a-z][a-z0-9_]*(\[[a-z_]+=[^\[\],"|\s]+( [^\[\],"|\s]+)*\])?$/;
const NUMBER_RE = /^-?\d+(\.\d+)?$/;

export function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  const src = text.replace(/^﻿/, '');
  for (let i = 0; i < src.length; i += 1) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i += 1;
      row.push(cell);
      cell = '';
      if (row.some((v) => v !== '')) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((v) => v !== '')) rows.push(row);
  return rows;
}

const csvCell = (v) => (/[",\n\r]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
export const toCsvLine = (r) => HEADER.map((k) => csvCell(r[k] ?? '')).join(',');

/** 文字で来た値を数にする。空・空白・16進などは数として受けない（'' が 0 になるのを防ぐ）。 */
export function toNumber(text, what = '値') {
  if (!NUMBER_RE.test(String(text))) throw new Error(`${what}が数でない: 「${text}」`);
  return Number(text);
}

export function validateRow(r) {
  weekRange(r.week);
  if (!METRIC_RE.test(r.metric)) throw new Error(`指標の名前が違う（英小文字・数字・_、内訳は name[dim=value]）: ${r.metric}`);
  if (typeof r.value !== 'number' || !Number.isFinite(r.value)) throw new Error(`値が数でない: ${r.metric} = ${r.value}`);
  if (!r.source) throw new Error(`出どころ（source）が無い: ${r.metric}`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(r.read_on)) throw new Error(`読んだ日（read_on）の形が違う: ${r.read_on}`);
  return r;
}

export function readMetrics(file) {
  if (!fs.existsSync(file)) return [];
  const [head, ...body] = parseCsv(fs.readFileSync(file, 'utf8'));
  if (!head || HEADER.some((k, i) => head[i] !== k)) throw new Error(`${file}: 1行目は ${HEADER.join(',')}`);
  return body.map((cells) => {
    const r = Object.fromEntries(HEADER.map((k, i) => [k, cells[i] ?? '']));
    return validateRow({ ...r, value: toNumber(r.value, `${r.week} ${r.metric} の値`) });
  });
}

/** 同じ week+metric は、ファイルの後ろにある行が正。 */
export function latest(rows) {
  const map = new Map();
  for (const r of rows) map.set(`${r.week}|${r.metric}`, r);
  return map;
}

// note の頭で状態を表す。暫定＝Apple の集計が確定する前の値。欠け＝週の一部の日のレポートが無い値
const state = (r) => (/^欠け/.test(r?.note || '') ? 'partial' : /^暫定/.test(r?.note || '') ? 'provisional' : 'final');

/** 追記する。今の正の行と値も状態も同じなら足さない。過去の行は書き換えない。 */
export function appendRows(file, rows) {
  const current = latest(readMetrics(file));
  const fresh = rows.map(validateRow).filter((r) => {
    const cur = current.get(`${r.week}|${r.metric}`);
    return !cur || cur.value !== r.value || state(cur) !== state(r);
  });
  if (!fresh.length) return 0;
  const exists = fs.existsSync(file);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const prefix = !exists ? `${HEADER.join(',')}\n` : fs.readFileSync(file, 'utf8').endsWith('\n') ? '' : '\n';
  fs.appendFileSync(file, `${prefix}${fresh.map(toCsvLine).join('\n')}\n`);
  return fresh.length;
}

// ───────── 誤差かどうか ─────────

const Z = 1.96; // 95%
const ALPHA = 0.05;
export const MIN_N = 30; // これ未満の分母では率を出さない
const BINOM_EXACT_MAX = 100000; // 二項の試行がこれを超えたら正規近似（期待値が万の単位なので差が出ない）
const TIE = 1 + 1e-7; // 「観測と同じか、より起きにくい」を足すときの丸めの余裕

const LN_FACT = [0];
const TABLE_MAX = 200000;
function lnFact(n) {
  // 大きい n は Stirling の式（この大きさでは誤差は丸めより小さい）。表を際限なく伸ばさないため
  if (n > TABLE_MAX) return n * Math.log(n) - n + 0.5 * Math.log(2 * Math.PI * n) + 1 / (12 * n) - 1 / (360 * n ** 3);
  for (let i = LN_FACT.length; i <= n; i += 1) LN_FACT[i] = LN_FACT[i - 1] + Math.log(i);
  return LN_FACT[n];
}
const lnChoose = (n, k) => lnFact(n) - lnFact(k) - lnFact(n - k);

/** n 回のうち x 回が、確率 prob の二項分布から見てどれだけ珍しいか（正確、両側）。 */
function binomTwoSided(x, n, prob) {
  if (n === 0) return 1;
  if (n > BINOM_EXACT_MAX) return Math.min(1, 2 * (1 - normalCdf(Math.abs(x - n * prob) / Math.sqrt(n * prob * (1 - prob)))));
  const [lp, lq] = [Math.log(prob), Math.log(1 - prob)];
  const pmf = (k) => Math.exp(lnChoose(n, k) + k * lp + (n - k) * lq);
  const observed = pmf(x);
  let p = 0;
  for (let k = 0; k <= n; k += 1) {
    const v = pmf(k);
    if (v <= observed * TIE) p += v;
  }
  return Math.min(1, p);
}

/** 率の 95% の幅（Wilson）。 */
export function wilson(k, n) {
  if (!(n > 0) || k < 0 || k > n) throw new Error(`率の形が違う: ${k}/${n}`);
  const p = k / n;
  const denom = 1 + (Z * Z) / n;
  const center = (p + (Z * Z) / (2 * n)) / denom;
  const half = (Z * Math.sqrt((p * (1 - p)) / n + (Z * Z) / (4 * n * n))) / denom;
  return { p, low: Math.max(0, center - half), high: Math.min(1, center + half) };
}

/**
 * 2つの率の差（Fisher の正確検定、両側）。分母が MIN_N 未満なら比べない。
 * 分母がどれだけ大きくても正確に計算する — 分母が大きく件数が少ない（表示 6万に DL 4件）ときに近似は甘くなる。
 */
export function compareRates(k1, n1, k2, n2) {
  const a = wilson(k1, n1);
  const b = wilson(k2, n2);
  if (Math.min(n1, n2) < MIN_N) return { a, b, p: null, verdict: 'too-few' };
  const K = k1 + k2;
  const total = lnChoose(n1 + n2, K);
  const pmf = (x) => Math.exp(lnChoose(n1, x) + lnChoose(n2, K - x) - total);
  const observed = pmf(k1);
  let p = 0;
  for (let x = Math.max(0, K - n2); x <= Math.min(K, n1); x += 1) {
    const v = pmf(x);
    if (v <= observed * TIE) p += v;
  }
  p = Math.min(1, p);
  return { a, b, p, verdict: p < ALPHA && b.p !== a.p ? (b.p > a.p ? 'up' : 'down') : 'noise' };
}

function normalCdf(z) {
  // Abramowitz & Stegun 26.2.17（誤差 7.5e-8）
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989423 * Math.exp((-z * z) / 2);
  const tail = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return z >= 0 ? 1 - tail : tail;
}

/**
 * 2つの件数の差（正確な二項検定、両側）。1件ずつ独立に起きる数（DL・購入・登録）向け。
 * 表示・再生・セッションのように、まとまって動く数には甘すぎるので使わない（trend は前の週の実際のばらつきで見る）。
 */
export function compareCounts(a, b) {
  if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0) throw new Error(`件数は0以上の整数: ${a}, ${b}`);
  const p = binomTwoSided(b, a + b, 0.5);
  return { p, verdict: p < ALPHA && a !== b ? (b > a ? 'up' : 'down') : 'noise' };
}

// 自由度 k-1 の t の 97.5% 点（k = 前の週の数）
const T_975 = { 3: 4.303, 4: 3.182 };

/**
 * 今週の値が、前の3〜4週から見て外れているか。
 * まとまって動く数（表示・セッション・金額）：前の週の実際のばらつきで見る（次の1点の予測の幅）。
 * 1件ずつ起きる数（events）：2つの見方の両方が「外れ」と言うときだけ外れにする。
 *   ① 件数の偶然 — 今週と前の週の合計を、同じ速さで起きたとして比べる（正確な二項検定）。たまたま揃った3週（40,40,40 → 44）を外れにしない
 *   ② 前の週のばらつき — 週ごとに大きく揺れる数（5,30,10 → 0）を外れにしない。前の週が全部同じなら ① だけで決める
 * ① が無いと 20,20,20 → 0 のような明らかな変化が見えず、② が無いと揺れの大きい数に甘くなる。
 */
export function compareToPrior(prior, value, { events = false } = {}) {
  const k = prior.length;
  if (!T_975[k]) throw new Error('前の週は3つか4つ');
  const sum = prior.reduce((s, v) => s + v, 0);
  const mean = sum / k;
  const sample = prior.reduce((s, v) => s + (v - mean) ** 2, 0) / (k - 1);
  const dir = value > mean ? 'up' : 'down';
  let t;
  let spread; // 前の週のばらつきから見て
  if (sample === 0) spread = value === mean ? 'noise' : 'flat';
  else {
    t = (value - mean) / Math.sqrt(sample * (1 + 1 / k));
    spread = Math.abs(t) > T_975[k] ? dir : 'noise';
  }
  if (!events) return { mean, t, verdict: spread };
  const p = binomTwoSided(value, value + sum, 1 / (k + 1));
  const chance = p < ALPHA && value !== mean ? dir : 'noise';
  return { mean, t, p, verdict: chance !== 'noise' && (spread === 'flat' || spread === chance) ? chance : 'noise' };
}

const VERDICT = { up: '増えた', down: '減った', noise: '誤差の範囲', 'too-few': `分母が${MIN_N}未満 — 率は比べない` };
const pct = (x) => `${(x * 100).toFixed(1)}%`;
const pText = (p) => (p < 0.001 ? 'p<0.001' : `p=${p.toFixed(3)}`);

export function checkText(args) {
  const rates = args.map((a) => /^(\d+)\/(\d+)$/.exec(a));
  if (rates.every(Boolean) && rates.length === 1) {
    const [k, n] = [Number(rates[0][1]), Number(rates[0][2])];
    const w = wilson(k, n);
    const small = n < MIN_N ? `（分母が${MIN_N}未満 — 率は出さず、数だけ書く）` : '';
    return `${k}/${n} = ${pct(w.p)}、95% の幅 ${pct(w.low)}〜${pct(w.high)}${small}`;
  }
  if (rates.every(Boolean) && rates.length === 2) {
    const [k1, n1, k2, n2] = [rates[0][1], rates[0][2], rates[1][1], rates[1][2]].map(Number);
    const r = compareRates(k1, n1, k2, n2);
    const line = (w, k, n) => `${k}/${n} = ${pct(w.p)}（${pct(w.low)}〜${pct(w.high)}）`;
    return `前: ${line(r.a, k1, n1)}\n後: ${line(r.b, k2, n2)}\n判定: ${VERDICT[r.verdict]}${r.p === null ? '' : `（${pText(r.p)}）`}`;
  }
  if (args.length === 2 && args.every((a) => /^\d+$/.test(a))) {
    const [a, b] = args.map(Number);
    const r = compareCounts(a, b);
    return `前: ${a} 後: ${b}\n判定: ${VERDICT[r.verdict]}（${pText(r.p)}。1件ずつ起きる数として）`;
  }
  throw new Error('使い方: check 6/50 | check 6/50 14/60 | check 40 55');
}

// ───────── 推移の表 ─────────

// 分子 / 分母。名前は Apple の Conversion Rate と重ならないようにしてある（あちらは分母が unique device）
export const RATIOS = [
  ['page_views', 'impressions', '表示→ページ'],
  ['downloads_first', 'page_views', 'ページ→初回DL（ページを見ずに入れる人もいるので100%を超えうる）'],
  ['deletions_optin', 'installs_optin', '削除÷インストール（同意した人だけ）'],
  ['optin_users', 'optin_downloaders', '利用データの共有に同意した割合'],
  ['first_success', 'first_open', '最初の成功（その週に初めて開いた人のうち。アプリ内の回数）'],
  ['returned_d7', 'first_open', '7〜13日後にまた開いた（同じく）'],
];

// 1件ずつ独立に起きる数。ここに無い指標は、前の週が3つたまるまで判定しない
const EVENT_RE = /^(downloads_first|redownloads|purchases|signups|activated|paired|paid_new|web_store_clicks|optin_downloaders|optin_users|first_open|first_success|returned_d7)(\[|$)/;
const fmt = (v) => (v === undefined ? '' : Number.isInteger(v) ? String(v) : v.toFixed(2));
const signed = (v) => `${v >= 0 ? '+' : ''}${fmt(v)}`;

/** その週の値の前週比と判定（trend の「前週比」の列）。比べられなければ '—'。 */
export function judgeWeek(map, last, m) {
  const row = (w) => map.get(`${w}|${m}`);
  const val = (w) => row(w)?.value;
  const b = val(last);
  const a = val(shiftWeek(last, -1));
  if (b === undefined || a === undefined) return '—';
  const prior = [];
  for (const w of [1, 2, 3, 4].map((n) => shiftWeek(last, -n))) {
    if (val(w) === undefined || state(row(w)) === 'partial') break; // 途中に抜けがあれば、そこまで
    prior.push(val(w));
  }
  const events = EVENT_RE.test(m) && [a, b, ...prior].every((v) => Number.isInteger(v) && v >= 0);
  let why;
  if (state(row(last)) === 'partial' || state(row(shiftWeek(last, -1))) === 'partial') why = '欠けた日があるので比べない';
  else if (prior.length >= 3) {
    const r = compareToPrior(prior, b, { events });
    why = r.verdict === 'flat'
      ? `前${prior.length}週は全部 ${fmt(r.mean)} — ばらつきが無いので判定しない`
      : `${VERDICT[r.verdict]}。前${prior.length}週の平均 ${r.mean.toFixed(1)} とばらつきから`;
  } else if (events) why = `${VERDICT[compareCounts(a, b).verdict]}。2週だけの比べ`;
  else why = 'まだ判定しない。前の週が3つたまってから';
  return `${signed(b - a)}（${why}）`;
}

export function trend(rows, { weeks = 8 } = {}) {
  if (!rows.length) return '数字がまだ無い';
  const map = latest(rows);
  const sorted = [...new Set(rows.map((r) => r.week))].sort();
  const last = sorted[sorted.length - 1];
  const shown = []; // 抜けた週も列にする（隣の列が本当の前週になるように）
  for (let w = last; shown.length < weeks && w >= sorted[0]; w = shiftWeek(w, -1)) shown.unshift(w);
  const metrics = [...new Set(rows.map((r) => r.metric))].sort();
  const row = (w, m) => map.get(`${w}|${m}`);
  const val = (w, m) => row(w, m)?.value;
  const mark = (w, m) => ({ partial: '?', provisional: '*', final: '' })[state(row(w, m))];
  const out = [`| 指標 | ${shown.join(' | ')} | 前週比 |`, `|---|${shown.map(() => '---:').join('|')}|---|`];
  for (const m of metrics) {
    const judge = judgeWeek(map, last, m);
    out.push(`| ${m} | ${shown.map((w) => `${fmt(val(w, m))}${val(w, m) === undefined ? '' : mark(w, m)}`).join(' | ')} | ${judge} |`);
  }
  const ratioLines = [];
  for (const [num, den, label] of RATIOS) {
    const one = (ws) => {
      const pairs = ws.map((w) => [val(w, num), val(w, den)]).filter(([k, n]) => k !== undefined && n !== undefined);
      return pairs.length ? pairs.reduce(([K, N], [k, n]) => [K + k, N + n], [0, 0]) : null;
    };
    const cur = one([last]);
    if (!cur) continue;
    const show = ([k, n]) => (n < MIN_N ? `${k}/${n}（分母が${MIN_N}未満 — 率は出さない）` : `${pct(k / n)}（${k}/${n}）`);
    const four = one(shown.slice(-4));
    ratioLines.push(`- ${label}: ${last} ${show(cur)}${four && shown.length > 1 ? `、直近${Math.min(4, shown.length)}週の合計 ${show(four)}` : ''}`);
  }
  const has = (s) => shown.some((w) => metrics.some((m) => row(w, m) && state(row(w, m)) === s));
  return [
    ...out,
    ...(has('provisional') ? ['', '`*` は暫定（Apple の集計が確定する前に読んだ値。次の週に読み直す）'] : []),
    ...(has('partial') ? ['', '`?` は欠け（週の一部の日のレポートが無い値。実際より小さい。ASC の画面と比べる）'] : []),
    ...(ratioLines.length ? ['', ...ratioLines] : []),
  ].join('\n');
}

// ───────── App Store Connect の Analytics Reports ─────────

// 読むのは Standard。Detailed は少数を伏せ、値にノイズが足されるので、数が小さい間は使わない。
// 利用の数字（installs・sessions）は週次のレポートを読む：日次は「その日に同意した人が5人未満だと作られない」ので、
// 小さいアプリでは日を足しても週の数にならない。週次は金曜に出るので、月曜の時点では1週遅れる。
export const REPORTS = {
  discovery: { label: 'App Store Discovery and Engagement Standard', match: (n) => /discovery and engagement/.test(n) && /standard/.test(n), granularity: 'DAILY', completeDays: 3, emptyWhenNone: true, columns: ['date', 'event', 'page type', 'counts'] },
  downloads: { label: 'App Downloads Standard', match: (n) => /download/.test(n) && /standard/.test(n) && !/pre-?order/.test(n), granularity: 'DAILY', completeDays: 2, emptyWhenNone: true, columns: ['date', 'download type', 'counts'] },
  purchases: { label: 'App Store Purchases Standard', match: (n) => /purchase/.test(n) && /standard/.test(n), granularity: 'DAILY', completeDays: 2, columns: ['date', 'purchases', 'proceeds in usd'] },
  optin: { label: 'App Opt In', match: (n) => /opt.?in/.test(n), granularity: 'DAILY', completeDays: 3, columns: ['date', 'downloading users', 'users opting-in'] },
  installs: { label: 'App Store Installation and Deletion Standard', match: (n) => /installation/.test(n) && /deletion/.test(n) && /standard/.test(n), granularity: 'WEEKLY', columns: ['date', 'event', 'counts'] },
  sessions: { label: 'App Sessions Standard', match: (n) => /^app sessions standard/.test(n), granularity: 'WEEKLY', columns: ['date', 'sessions'] },
};

const SOURCES = { 'app store search': 'search', 'app store browse': 'browse', 'web referrer': 'web', 'app referrer': 'app' };

/** レポート本体（tab 区切り、または CSV）を、小文字の列名で引ける行にする。列の位置でなく名前で読む。 */
export function parseReport(text) {
  const src = text.replace(/^﻿/, '');
  const firstLine = src.split(/\r?\n/, 1)[0];
  const table = firstLine.includes('\t')
    ? src.split(/\r?\n/).filter(Boolean).map((l) => l.split('\t'))
    : parseCsv(src);
  const [head = [], ...body] = table;
  const keys = head.map((h) => h.trim().toLowerCase());
  const rows = body.map((cells) => Object.fromEntries(keys.map((k, i) => [k, (cells[i] ?? '').trim()])));
  Object.defineProperty(rows, 'columns', { value: keys }); // 行が0でも列を確かめられるように
  return rows;
}

const num = (v) => (v === '' || v === undefined ? 0 : Number(v));
const eq = (v, s) => (v || '').toLowerCase() === s;
const clean = (v) => (v || 'unknown').replace(/[\[\],"=|]/g, ' ').replace(/\s+/g, ' ').trim() || 'unknown';

// 内訳は全部出す。上位だけに切ると、順位が入れ替わっただけの値が「消えた」ように見える
function split(out, name, dim, rows, keyOf, valueOf) {
  const sums = new Map();
  for (const r of rows) sums.set(keyOf(r), (sums.get(keyOf(r)) || 0) + valueOf(r));
  [...sums].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1])
    .forEach(([k, v]) => { out[`${name}[${dim}=${k}]`] = v; });
}

/** 1週ぶんの行（どのレポートか別）を指標にまとめる。 */
export function aggregate(kind, rows) {
  const out = {};
  const sum = (list, col) => list.reduce((s, r) => s + num(r[col]), 0);
  const source = (r) => SOURCES[(r['source type'] || '').toLowerCase()] || 'other';
  if (kind === 'discovery') {
    const imp = rows.filter((r) => eq(r.event, 'impression'));
    // 画面の Product Page Views と同じく、他のアプリの中で開いた製品ページ（store sheet）も数える
    const pv = rows.filter((r) => eq(r.event, 'page view') && (eq(r['page type'], 'product page') || eq(r['page type'], 'store sheet')));
    out.impressions = sum(imp, 'counts');
    out.page_views = sum(pv, 'counts');
    split(out, 'page_views', 'source', pv, source, (r) => num(r.counts));
  } else if (kind === 'downloads') {
    const first = rows.filter((r) => eq(r['download type'], 'first-time download'));
    out.downloads_first = sum(first, 'counts');
    out.redownloads = sum(rows.filter((r) => eq(r['download type'], 'redownload')), 'counts');
    split(out, 'downloads_first', 'source', first, source, (r) => num(r.counts));
    split(out, 'downloads_first', 'territory', first, (r) => clean(r.territory), (r) => num(r.counts));
  } else if (kind === 'purchases') {
    out.purchases = sum(rows, 'purchases');
    out.proceeds_usd = Math.round(sum(rows, 'proceeds in usd') * 100) / 100;
    out.sales_usd = Math.round(sum(rows, 'sales in usd') * 100) / 100;
  } else if (kind === 'installs') {
    // 更新と復元は「新しく入れた」ではないので除く
    const fresh = (r) => !['manual update', 'auto-update', 'restore'].includes((r['download type'] || '').toLowerCase());
    out.installs_optin = sum(rows.filter((r) => eq(r.event, 'install') && fresh(r)), 'counts');
    out.deletions_optin = sum(rows.filter((r) => eq(r.event, 'delete')), 'counts');
  } else if (kind === 'sessions') {
    out.sessions_optin = sum(rows, 'sessions');
    out.session_seconds_optin = sum(rows, 'total session duration');
  } else if (kind === 'optin') {
    out.optin_downloaders = sum(rows, 'downloading users');
    out.optin_users = sum(rows, 'users opting-in');
  }
  return out;
}

async function ongoingRequest(api, appId) {
  const reqs = await api.getAll(`/v1/apps/${appId}/analyticsReportRequests?filter[accessType]=ONGOING`);
  return { all: reqs, active: reqs.find((r) => r.attributes?.stoppedDueToInactivity !== true) || null };
}

const NO_REQUEST = 'レポートの依頼が無い（または止まっている）。Apple は依頼の後でないとレポートを作らない。ユーザーに確かめてから asc-setup --confirm';

/** 1つの instance の中身を読む。列が足りない・日付の形が違う本体は、数えずに止める（黙って 0 にしない）。 */
async function instanceRows(api, inst, spec) {
  const rows = [];
  for (const seg of await api.getAll(`/v1/analyticsReportInstances/${inst.id}/segments`)) {
    const parsed = parseReport((await api.download(seg.attributes.url)).toString('utf8'));
    const missing = spec.columns.filter((c) => !parsed.columns.includes(c));
    if (missing.length) throw new Error(`本体に列が無い（${missing.join('・')}）。レポートの形が変わったか、レポートでない物が返った`);
    const bad = parsed.find((r) => !/^\d{4}-\d{2}-\d{2}$/.test(r.date));
    if (bad) throw new Error(`日付の形が違う（「${bad.date}」）`);
    rows.push(...parsed);
  }
  return rows;
}

/**
 * 1週ぶんを ASC から読む。
 * 日次のレポート：同じ日付は新しい processingDate の中身を正にする（Apple の決まり。足すと二重に数える）。
 *   Apple の資料では、processingDate が P のレポートは P-1 〜 P-completeDays の日を持ち、日 d の値は P = d+completeDays で確定する。
 *   週の7日それぞれについて、確定のレポート（または、それより新しいレポートにその日の行）があるかを見る。
 *   無い日があれば、まだ来うるなら「暫定」、もう来ないなら「欠け」と note に書く。疑わしい日は欠けの側に倒す。
 *   その週の日を持つレポートが1つも無ければ行を作らない。
 * 週次のレポート：その週の物が無ければ行を作らない。
 * 行を作らなかった種類は warnings に入れる — 0 と「測れていない」を混ぜないため。
 */
export async function collectWeek(api, appId, week, { today = ymd(new Date()) } = {}) {
  const range = weekRange(week);
  if (today <= range.end) throw new Error(`${week} はまだ終わっていない（${range.end} まで）`);
  const { active } = await ongoingRequest(api, appId);
  if (!active) throw new Error(NO_REQUEST);
  const reports = await api.getAll(`/v1/analyticsReportRequests/${active.id}/reports?limit=200`);
  const metrics = [];
  const warnings = [];
  const listed = new Map(); // 種類 → instance の一覧（processingDate の順）
  for (const [kind, spec] of Object.entries(REPORTS)) {
    const found = reports.filter((r) => spec.match((r.attributes?.name || '').toLowerCase()));
    if (found.length !== 1) continue;
    listed.set(kind, (await api.getAll(`/v1/analyticsReports/${found[0].id}/instances?filter[granularity]=${spec.granularity}&limit=200`))
      .sort((a, b) => a.attributes.processingDate.localeCompare(b.attributes.processingDate)));
  }
  // Apple は、持つはずの日に1行も無い日次レポートを作らない（2026-12-13 に TypeMon の DL で確かめた：DL が 0 の日の instance だけが無く、
  // 同じ依頼の Discovery はその日もある）。同じ依頼のほかの日次レポートがその processingDate を出していれば、Apple はその日を処理した —
  // それでも無い instance は「中身が空」と読む（作られる日の翌日を過ぎてから）。どの日次レポートにも無い日は、今までどおり欠け。
  // 読むのは emptyWhenNone の種類だけ。Opt In は DL が 5 件あった週も作られず（少人数を伏せるため）、購入はまだ確かめていない —
  // そこで無いのを 0 と読むと、測っていない数を 0 と書くことになる
  const processed = new Map(); // processingDate → それを出した種類
  for (const [kind, list] of listed) {
    if (REPORTS[kind].granularity !== 'DAILY') continue;
    for (const i of list) if (!processed.has(i.attributes.processingDate)) processed.set(i.attributes.processingDate, kind);
  }
  for (const [kind, spec] of Object.entries(REPORTS)) {
    try {
      if (!listed.has(kind)) {
        const n = reports.filter((r) => spec.match((r.attributes?.name || '').toLowerCase())).length;
        warnings.push(`${kind}: 「${spec.label}」に当たるレポートが${n ? '複数ある' : '無い'}（asc-reports で名前を見る）`);
        continue;
      }
      const all = listed.get(kind);
      let rows;
      let note = '';
      if (spec.granularity === 'WEEKLY') {
        rows = null;
        for (const inst of all.filter((i) => i.attributes.processingDate > range.end)) {
          const mine = (await instanceRows(api, inst, spec)).filter((r) => r.date === range.start);
          if (mine.length) rows = mine; // 新しい方で上書き
        }
        if (!rows) {
          warnings.push(`${kind}: ${week} の週次レポートがまだ無い（金曜に出る。利用データに同意した人が5人未満の週と、未公開の間は出ない）`);
          continue;
        }
      } else {
        const c = spec.completeDays;
        const finalFrom = addDays(range.end, c);
        const real = all.filter((i) => i.attributes.processingDate > range.start && i.attributes.processingDate <= finalFrom);
        const ownDates = new Set(all.map((i) => i.attributes.processingDate));
        const empty = [...processed.keys()]
          .filter((P) => P > range.start && P <= finalFrom && !ownDates.has(P) && spec.emptyWhenNone && processed.get(P) !== kind && today > addDays(P, 1))
          .map((P) => ({ id: null, attributes: { processingDate: P } }));
        const instances = [...real, ...empty].sort((a, b) => a.attributes.processingDate.localeCompare(b.attributes.processingDate));
        const dates = new Set(instances.map((i) => i.attributes.processingDate));
        const holds = (d) => [...dates].some((p) => p > d && p <= addDays(d, c)); // その日を持つはずのレポートがある
        if (!range.days.some(holds)) {
          const waiting = today <= addDays(finalFrom, 1);
          warnings.push(`${kind}: ${week} のレポートが${waiting ? 'まだ無い' : '無い'}（未公開・作成待ち・依頼を入れる前の週・35日たって消えた、のどれか）`);
          continue;
        }
        const byDate = new Map(); // 日付 → その日付を含む一番新しい instance の行
        const newest = new Map(); // 日付 → その日付の行があった一番新しい processingDate
        for (const inst of instances) {
          const got = inst.id ? await instanceRows(api, inst, spec) : [];
          const P = inst.attributes.processingDate;
          const own = Array.from({ length: c }, (_, i) => addDays(P, -1 - i)); // このレポートが持つはずの日。行が無ければ、その日は 0 に直った
          for (const d of new Set([...own, ...got.map((r) => r.date)])) byDate.set(d, got.filter((r) => r.date === d));
          for (const d of new Set(got.map((r) => r.date))) newest.set(d, P);
        }
        rows = range.days.flatMap((d) => byDate.get(d) || []);
        // 確定した日：確定のレポートがある（行が無ければその日は本当に 0）か、それより新しいレポートにその日の行がある
        const settled = (d) => dates.has(addDays(d, c)) || (newest.get(d) || '') > addDays(d, c);
        const open = range.days.filter((d) => !settled(d));
        const lost = open.filter((d) => today > addDays(d, c + 1)); // 確定のレポートは、できる日の翌日まで待つ。それを過ぎたらもう来ない
        if (lost.length) {
          note = `欠け（${lost.length}日ぶんの確定したレポートが無い: ${lost.join(' ')}）`;
          warnings.push(`${kind}: ${note} — 値は実際より小さいことがある。ASC の画面と比べる`);
        } else if (open.length) note = `暫定（${finalFrom} 以降のレポートで確定）`;
      }
      for (const [metric, value] of Object.entries(aggregate(kind, rows))) metrics.push({ metric, value, note });
    } catch (e) {
      if (e.status) throw e; // API の失敗は全体を止める
      warnings.push(`${kind}: ${e.message} — この種類は記録しない`);
    }
  }
  return { week, range, metrics, warnings };
}

async function ascSetup(api, appId, confirm) {
  const { all, active } = await ongoingRequest(api, appId);
  if (active) return `依頼あり（${active.id}）。何もしない`;
  const stateText = all.length ? '依頼はあるが止まっている（長く読まなかったため）' : '依頼が無い';
  if (!confirm) return `${stateText}。作るには --confirm（ASC への書き込み。先にユーザーに確かめる）`;
  const made = await api.request('POST', '/v1/analyticsReportRequests', {
    body: { data: { type: 'analyticsReportRequests', attributes: { accessType: 'ONGOING' }, relationships: { app: { data: { type: 'apps', id: appId } } } } },
  });
  return `${stateText} → 作った（${made.data.id}）。最初のレポートは1〜2日後`;
}

// ───────── CLI ─────────

function options(argv) {
  const opts = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i].startsWith('--')) {
      const key = argv[i].slice(2);
      const value = argv[i + 1] === undefined || argv[i + 1].startsWith('--') ? true : argv[(i += 1)];
      opts[key] = value;
    } else opts._.push(argv[i]);
  }
  return opts;
}

const need = (opts, key) => {
  if (opts[key] === undefined || opts[key] === true) throw new Error(`--${key} が要る`);
  return String(opts[key]);
};

export async function main(argv, { api, today = ymd(new Date()), print = console.log } = {}) {
  const [cmd, ...rest] = argv;
  const opts = options(rest);
  const asc = async () => api || import('./asc.mjs');
  if (cmd === 'check') return print(checkText(opts._));
  if (cmd === 'trend') return print(trend(readMetrics(need(opts, 'csv')), { weeks: toNumber(opts.weeks ?? 8, '--weeks ') }));
  if (cmd === 'add') {
    const week = need(opts, 'week');
    if (today <= weekRange(week).end) throw new Error(`${week} はまだ終わっていない（${weekRange(week).end} まで）— 終わった週だけ記録する`);
    const row = { week, metric: need(opts, 'metric'), value: toNumber(need(opts, 'value'), '--value '), source: need(opts, 'source'), read_on: today, note: opts.note && opts.note !== true ? String(opts.note) : '' };
    return print(`${appendRows(need(opts, 'csv'), [row])} 行を足した`);
  }
  if (cmd === 'asc-apps') {
    const apps = await (await asc()).getAll('/v1/apps?fields[apps]=name,bundleId&limit=200');
    for (const a of apps) {
      const versions = await (await asc()).getAll(`/v1/apps/${a.id}/appStoreVersions?fields[appStoreVersions]=versionString,appVersionState&limit=5`);
      print(`${a.id}\t${a.attributes.name}\t${a.attributes.bundleId}\t${versions.map((v) => `${v.attributes.versionString}:${v.attributes.appVersionState}`).join(' ') || '版なし'}`);
    }
    return undefined;
  }
  if (cmd === 'asc-setup') return print(await ascSetup(await asc(), need(opts, 'app'), opts.confirm === true));
  if (cmd === 'asc-reports') {
    const client = await asc();
    const { active } = await ongoingRequest(client, need(opts, 'app'));
    if (!active) throw new Error(NO_REQUEST);
    const reports = await client.getAll(`/v1/analyticsReportRequests/${active.id}/reports?limit=200`);
    return reports.forEach((r) => print(`${r.attributes.category}\t${r.attributes.name}`));
  }
  if (cmd === 'asc-week') {
    const week = opts.week && opts.week !== true ? String(opts.week) : lastCompleteWeek(today);
    const got = await collectWeek(await asc(), need(opts, 'app'), week, { today });
    for (const m of got.metrics) print(`${week}\t${m.metric}\t${m.value}${m.note ? `\t${m.note}` : ''}`);
    for (const w of got.warnings) print(`注意: ${w}`);
    if (opts.csv && opts.csv !== true) print(writeWeek(String(opts.csv), got, today));
    return undefined;
  }
  if (cmd === 'weekly') {
    const week = opts.week && opts.week !== true ? String(opts.week) : lastCompleteWeek(today);
    const root = opts.root && opts.root !== true ? String(opts.root) : path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..');
    const events = opts.events && opts.events !== true ? JSON.parse(fs.readFileSync(String(opts.events), 'utf8')) : null;
    if (events && !Array.isArray(events)) throw new Error('--events は [{ app, event, cohort_week, n }] の JSON');
    return print(await weekly(await asc(), { week, root, write: opts.write === true, today, events }));
  }
  throw new Error('使い方はこのファイルの先頭。命令: asc-apps / asc-setup / asc-reports / asc-week / weekly / add / trend / check');
}

/** asc-week の読みを metrics.csv に足す。足した行数の文を返す。 */
export function writeWeek(file, got, today) {
  const { week } = got;
  {
    {
      const rows = got.metrics.map((m) => ({ week, metric: m.metric, value: m.value, source: 'asc-api', read_on: today, note: m.note }));
      // 前に読んだときにあった内訳が今回は無い（確定で消えた）なら、0 の行で上書きする。古い内訳が正のまま残らないように。
      // 内訳は全部出しているので、合計があって内訳が無ければ、この読みではその内訳は 0
      const base = (name) => name.replace(/\[.*$/, '');
      const now = new Map(got.metrics.map((m) => [m.metric, m]));
      const current = latest(readMetrics(file));
      for (const old of current.values()) {
        const total = now.get(base(old.metric));
        if (old.week === week && old.source === 'asc-api' && old.metric.includes('[') && total && !now.has(old.metric) && old.value !== 0) {
          rows.push({ week, metric: old.metric, value: 0, source: 'asc-api', read_on: today, note: total.note });
        }
      }
      // 確定した値（ASC の画面から add で足した値も）を、暫定・欠けの読みで上書きしない。
      // 欠けは読み直しても欠けのままで、35日たつと確定していた週も欠けて読めるため
      const settledBefore = (r) => current.has(`${r.week}|${r.metric}`) && state(current.get(`${r.week}|${r.metric}`)) === 'final';
      const keep = rows.filter((r) => state(r) === 'final' || !settledBefore(r));
      const held = rows.length - keep.length;
      return `${appendRows(file, keep)} 行を ${file} に足した${held ? `（${held} 行は、確定した値が既にあるので足していない）` : ''}`;
    }
  }
}

// ───────── 5 アプリの週次（コマンド 1 つで、project chat に貼れる形）─────────

/** 5 アプリ。repo は --root（既定は Agents の repo の 1 つ上）の下を、名前の大小を無視して探す。events は app_events の app。 */
export const APPS = [
  { name: 'TypeMon', asc: '6838604757', repo: 'type-mon-app', events: 'typemon' },
  { name: 'Futari', asc: '6838605308', repo: 'futari' },
  { name: 'サインバイノー', asc: '6838605564', repo: 'sain-baina-uu-mobile', events: 'sainbainauu' },
  { name: 'Zaza', asc: '6845440044', repo: 'zaza-lab-mobile', events: 'zaza' },
  { name: '超やさしい筋トレ', asc: '6845437163', repo: 'kintore-app', events: 'kintore' },
];

export const EVENT_METRICS = ['first_open', 'first_success', 'returned_d7'];

/**
 * アプリ内の匿名の回数（E-Zaya/type-mon-app の supabase/migrations/0003）を、コホートの週ごとの行にする。
 * 入力は rules/analytics.md の SQL の結果（[{ app, event, cohort_week, n }]）。week はその週に初めて開いた人の週。
 * 7日後は初めて開いてから 13 日目まで、最初の成功はあとからも届くので、まだ増えうる週は「暫定」。
 */
export function eventRows(list, appKey, today) {
  const rows = [];
  for (const r of list.filter((x) => x.app === appKey && EVENT_METRICS.includes(x.event))) {
    const week = isoWeek(utc(String(r.cohort_week).slice(0, 10)));
    const until = r.event === 'returned_d7' ? addDays(weekRange(week).end, 14) : r.event === 'first_success' ? addDays(weekRange(week).end, 7) : weekRange(week).end;
    const note = today <= until ? `暫定（${until} まで増えうる。その週に初めて開いた人）` : 'その週に初めて開いた人';
    rows.push({ week, metric: r.event, value: toNumber(r.n, `${appKey} ${r.event} の数`), source: 'app-events', read_on: today, note });
  }
  // 初めて開いた人がいて、ほかの出来事が無い週は 0（SQL は 0 件の組を返さない。表は読めているので、測って 0）
  for (const r of rows.filter((x) => x.metric === 'first_open')) {
    for (const m of EVENT_METRICS.slice(1)) {
      if (!rows.some((x) => x.week === r.week && x.metric === m)) {
        const until = m === 'returned_d7' ? addDays(weekRange(r.week).end, 14) : addDays(weekRange(r.week).end, 7);
        rows.push({ ...r, metric: m, value: 0, note: today <= until ? `暫定（${until} まで増えうる。その週に初めて開いた人）` : 'その週に初めて開いた人' });
      }
    }
  }
  return rows;
}

function findRepo(root, name) {
  if (!fs.existsSync(root)) return null;
  const hit = fs.readdirSync(root).find((d) => d.toLowerCase() === name.toLowerCase());
  return hit ? path.join(root, hit) : null;
}

const rateText = (k, n) => (n < MIN_N ? `${k}/${n}` : `${pct(k / n)}（${k}/${n}）`);

/** 全アプリの、終わった最後の週。--write で各 repo の docs/marketing/metrics.csv に足す（前の週も読み直す）。 */
export async function weekly(api, { week, root, write = false, today, events = null }) {
  const out = [`## 週の数字 ${week}（${weekRange(week).start}〜${weekRange(week).end}、UTC）`, ''];
  out.push('| アプリ | 表示 | ページ | 初回DL（前週比） | 購入・手取り | 初めて開いた → 最初の成功 | 7日後にまた開いた |', '|---|---:|---:|---|---|---|---|');
  const notes = [];
  for (const app of APPS) {
    const versions = await api.getAll(`/v1/apps/${app.asc}/appStoreVersions?fields[appStoreVersions]=versionString,appVersionState&limit=10`);
    const live = versions.some((v) => ['READY_FOR_DISTRIBUTION', 'READY_FOR_SALE'].includes(v.attributes?.appVersionState));
    const repo = findRepo(root, app.repo);
    const file = repo && path.join(repo, 'docs', 'marketing', 'metrics.csv');
    if (!file) notes.push(`${app.name}: repo（${app.repo}）が ${root} に無いので、記録しない・前週比を出さない`);
    const fresh = [];
    if (live) {
      for (const w of [shiftWeek(week, -1), week]) {
        try {
          const got = await collectWeek(api, app.asc, w, { today });
          if (write && file) notes.push(`${app.name} ${w}: ${writeWeek(file, got, today)}`);
          else fresh.push(...got.metrics.map((m) => ({ week: w, metric: m.metric, value: m.value, source: 'asc-api', read_on: today, note: m.note })));
          if (w === week) got.warnings.filter((x) => !/まだ無い|レポートが無い/.test(x)).forEach((x) => notes.push(`${app.name}: ${x}`));
        } catch (e) {
          if (e.status) throw e;
          notes.push(`${app.name}: ${e.message}`);
          break;
        }
      }
    }
    if (events && app.events) {
      const ev = eventRows(events, app.events, today);
      if (write && file) notes.push(`${app.name}: アプリ内の回数 ${appendRows(file, ev)} 行を足した`);
      else fresh.push(...ev);
    }
    const map = latest(write && file ? readMetrics(file) : [...(file ? readMetrics(file) : []), ...fresh]);
    const row = (w, m) => map.get(`${w}|${m}`);
    const mark = (w, m) => ({ partial: '?', provisional: '*', final: '' })[state(row(w, m))];
    const cell = (w, m) => (row(w, m) ? `${fmt(row(w, m).value)}${mark(w, m)}` : '—');
    const share = (w, m) => (row(w, 'first_open') ? `${rateText(row(w, m)?.value ?? 0, row(w, 'first_open').value)}${row(w, m) ? mark(w, m) : ''}` : null);
    const d7 = shiftWeek(week, -2); // 7〜13 日目が今週の終わりまでに入りきる人
    const funnel = share(week, 'first_success') ? `${cell(week, 'first_open')} → ${share(week, 'first_success')}` : '—';
    const back = share(d7, 'returned_d7') ? `${d7} の人: ${share(d7, 'returned_d7')}` : '—';
    if (!live) {
      out.push(`| ${app.name} | 未公開 | | | | ${funnel} | ${back} |`);
      continue;
    }
    const dl = row(week, 'downloads_first') ? `${cell(week, 'downloads_first')}・前週比 ${judgeWeek(map, week, 'downloads_first')}` : '—';
    const buy = row(week, 'purchases') ? `${cell(week, 'purchases')} 件・$${fmt(row(week, 'proceeds_usd')?.value ?? 0)}` : '—';
    out.push(`| ${app.name} | ${cell(week, 'impressions')} | ${cell(week, 'page_views')} | ${dl} | ${buy} | ${funnel} | ${back} |`);
  }
  out.push('', `\`*\` は暫定（まだ増えうる）、\`?\` は欠け（週の一部のレポートが無く、実際より小さいことがある）、— は測れていない。率は分母が ${MIN_N} 未満なら数だけ。アプリ内の回数は「その週に初めて開いた人」のうちの数。7日後は数え終わった 2 週前の人で見る。Futari の登録・ペア・日記・Plus は Futari の DB（docs/marketing/metrics.sql）で数える。`);
  if (!events) out.push('', 'アプリ内の回数は入っていない（rules/analytics.md の SQL を Supabase の connector で実行し、結果を --events に渡す）。');
  if (notes.length) out.push('', ...notes.map((n) => `- ${n}`));
  return out.join('\n');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
