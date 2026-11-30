#!/usr/bin/env node
// 週の数字を集め、docs/marketing/metrics.csv に積み、変化が誤差かどうかを判定する道具（依存なし、Node 18+）。
// 決まりは rules/analytics.md。暗算しないためにある — 率・前週比・誤差の判定は必ずここで出す。
//
//   node tools/metrics.mjs asc-apps                              ASC のアプリと公開の状態
//   node tools/metrics.mjs asc-setup --app <id> [--confirm]      レポートの依頼を見る。--confirm で作る（書き込み。ユーザーの OK が先）
//   node tools/metrics.mjs asc-reports --app <id>                読めるレポートの名前
//   node tools/metrics.mjs asc-week --app <id> [--week 2026-W48] [--csv <path>]
//   node tools/metrics.mjs add --csv <path> --week 2026-W48 --metric web_visitors --value 120 --source vercel [--note "..."]
//   node tools/metrics.mjs trend --csv <path> [--weeks 8]
//   node tools/metrics.mjs check 6/50 14/60      率（1つなら幅、2つなら差）
//   node tools/metrics.mjs check 40 55           件数の前後

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

// ───────── 週（ISO 8601。月曜〜日曜、UTC。Apple の週次レポートと同じ区切り）─────────

const DAY = 86400000;
const ymd = (d) => d.toISOString().slice(0, 10);
const utc = (s) => new Date(`${s}T00:00:00Z`);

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
  return isoWeek(new Date(utc(today).getTime() - ((utc(today).getUTCDay() || 7)) * DAY));
}

// ───────── metrics.csv（縦持ち・追記のみ。同じ week+metric は後の行が正）─────────

export const HEADER = ['week', 'metric', 'value', 'source', 'read_on', 'note'];
const METRIC_RE = /^[a-z][a-z0-9_]*(\[[a-z_]+=[^\[\],"]+\])?$/;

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
    return validateRow({ ...r, value: Number(r.value) });
  });
}

/** 同じ week+metric は、読んだ日が新しい行（同じ日なら後の行）が正。 */
export function latest(rows) {
  const map = new Map();
  for (const r of rows) {
    const key = `${r.week}|${r.metric}`;
    const cur = map.get(key);
    if (!cur || r.read_on >= cur.read_on) map.set(key, r);
  }
  return map;
}

const isProvisional = (r) => (r.note || '').includes('暫定');

/** 追記する。今の正の行と値も暫定かどうかも同じなら足さない。過去の行は書き換えない。 */
export function appendRows(file, rows) {
  const current = latest(readMetrics(file));
  const fresh = rows.map(validateRow).filter((r) => {
    const cur = current.get(`${r.week}|${r.metric}`);
    return !cur || cur.value !== r.value || isProvisional(cur) !== isProvisional(r);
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
export const MIN_N = 30; // これ未満の分母では率を出さない

/** 率の 95% の幅（Wilson）。 */
export function wilson(k, n) {
  if (!(n > 0) || k < 0 || k > n) throw new Error(`率の形が違う: ${k}/${n}`);
  const p = k / n;
  const denom = 1 + (Z * Z) / n;
  const center = (p + (Z * Z) / (2 * n)) / denom;
  const half = (Z * Math.sqrt((p * (1 - p)) / n + (Z * Z) / (4 * n * n))) / denom;
  return { p, low: Math.max(0, center - half), high: Math.min(1, center + half) };
}

/** 2つの率の差。分母が MIN_N 未満なら比べない。 */
export function compareRates(k1, n1, k2, n2) {
  const a = wilson(k1, n1);
  const b = wilson(k2, n2);
  if (Math.min(n1, n2) < MIN_N) return { a, b, z: null, verdict: 'too-few' };
  const pooled = (k1 + k2) / (n1 + n2);
  const se = Math.sqrt(pooled * (1 - pooled) * (1 / n1 + 1 / n2));
  const z = se === 0 ? 0 : (b.p - a.p) / se;
  return { a, b, z, verdict: Math.abs(z) >= Z ? (z > 0 ? 'up' : 'down') : 'noise' };
}

/** 2つの件数の差（件数は平方根ぶん揺れる、という見立て）。 */
export function compareCounts(a, b) {
  if (a < 0 || b < 0) throw new Error('件数が負');
  const z = a + b === 0 ? 0 : (b - a) / Math.sqrt(a + b);
  return { z, verdict: Math.abs(z) >= 2 ? (z > 0 ? 'up' : 'down') : 'noise' };
}

const VERDICT = { up: '増えた', down: '減った', noise: '誤差の範囲', 'too-few': `分母が${MIN_N}未満 — 率は比べない` };
const pct = (x) => `${(x * 100).toFixed(1)}%`;

export function checkText(args) {
  const rates = args.map((a) => /^(\d+)\/(\d+)$/.exec(a));
  if (rates.every(Boolean) && rates.length === 1) {
    const [k, n] = [Number(rates[0][1]), Number(rates[0][2])];
    const w = wilson(k, n);
    const small = n < MIN_N ? `（${VERDICT['too-few'].replace('比べない', '出さず、数だけ書く')}）` : '';
    return `${k}/${n} = ${pct(w.p)}、95% の幅 ${pct(w.low)}〜${pct(w.high)}${small}`;
  }
  if (rates.every(Boolean) && rates.length === 2) {
    const [k1, n1, k2, n2] = [rates[0][1], rates[0][2], rates[1][1], rates[1][2]].map(Number);
    const r = compareRates(k1, n1, k2, n2);
    const line = (w, k, n) => `${k}/${n} = ${pct(w.p)}（${pct(w.low)}〜${pct(w.high)}）`;
    return `前: ${line(r.a, k1, n1)}\n後: ${line(r.b, k2, n2)}\n判定: ${VERDICT[r.verdict]}${r.z === null ? '' : `（z=${r.z.toFixed(2)}）`}`;
  }
  if (args.length === 2 && args.every((a) => /^\d+(\.\d+)?$/.test(a))) {
    const [a, b] = args.map(Number);
    const r = compareCounts(a, b);
    return `前: ${a} 後: ${b}\n判定: ${VERDICT[r.verdict]}（z=${r.z.toFixed(2)}）`;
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
];

const isCount = (m, values) => !/_(usd|mnt|jpy|eur)$|_rate$|_seconds/.test(m.replace(/\[.*$/, '')) && values.every((v) => v === undefined || Number.isInteger(v));
const fmt = (v) => (v === undefined ? '' : Number.isInteger(v) ? String(v) : v.toFixed(2));

export function trend(rows, { weeks = 8 } = {}) {
  const map = latest(rows);
  const allWeeks = [...new Set(rows.map((r) => r.week))].sort();
  const shown = allWeeks.slice(-weeks);
  if (!shown.length) return '数字がまだ無い';
  const metrics = [...new Set(rows.map((r) => r.metric))].sort();
  const val = (w, m) => map.get(`${w}|${m}`)?.value;
  const mark = (w, m) => (map.get(`${w}|${m}`) && isProvisional(map.get(`${w}|${m}`)) ? '*' : '');
  const last = shown[shown.length - 1];
  const prev = shown[shown.length - 2];
  const out = [`| 指標 | ${shown.join(' | ')} | 前週比 |`, `|---|${shown.map(() => '---:').join('|')}|---|`];
  for (const m of metrics) {
    const values = shown.map((w) => val(w, m));
    let judge = '—';
    const [a, b] = [prev && val(prev, m), val(last, m)];
    if (a !== undefined && b !== undefined) {
      if (isCount(m, values)) {
        const r = compareCounts(a, b);
        const prior = shown.slice(0, -1).slice(-4).map((w) => val(w, m)).filter((v) => v !== undefined);
        let vsMean = '';
        if (prior.length >= 3) {
          const mean = prior.reduce((s, v) => s + v, 0) / prior.length;
          const lambda = (prior.reduce((s, v) => s + v, 0) + b) / (prior.length + 1);
          const z = lambda === 0 ? 0 : (b - mean) / Math.sqrt(lambda * (1 + 1 / prior.length));
          vsMean = `、前${prior.length}週の平均 ${mean.toFixed(1)} と比べて${Math.abs(z) >= 2 ? (z > 0 ? '増えた' : '減った') : '誤差の範囲'}`;
        }
        judge = `${b - a >= 0 ? '+' : ''}${b - a}（${VERDICT[r.verdict]}${vsMean}）`;
      } else judge = `${b - a >= 0 ? '+' : ''}${fmt(b - a)}（件数でないので判定しない）`;
    }
    out.push(`| ${m} | ${shown.map((w, i) => `${fmt(values[i])}${mark(w, m)}`).join(' | ')} | ${judge} |`);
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
  const provisional = shown.some((w) => metrics.some((m) => mark(w, m)));
  return [
    ...out,
    ...(provisional ? ['', '`*` は暫定（Apple の集計が確定する前に読んだ値。次の週に読み直す）'] : []),
    ...(ratioLines.length ? ['', ...ratioLines] : []),
  ].join('\n');
}

// ───────── App Store Connect の Analytics Reports ─────────

// 名前は Standard を読む。Detailed は少数を伏せ、値にノイズが足されるので、数が小さい間は使わない
export const REPORTS = {
  discovery: { label: 'App Store Discovery and Engagement Standard', match: (n) => /discovery and engagement/.test(n) && /standard/.test(n), completeDays: 3 },
  downloads: { label: 'App Downloads Standard', match: (n) => /download/.test(n) && /standard/.test(n) && !/pre-?order/.test(n), completeDays: 2 },
  purchases: { label: 'App Store Purchases Standard', match: (n) => /purchase/.test(n) && /standard/.test(n), completeDays: 2 },
  installs: { label: 'App Store Installation and Deletion Standard', match: (n) => /installation/.test(n) && /deletion/.test(n) && /standard/.test(n), completeDays: 5 },
  sessions: { label: 'App Sessions Standard', match: (n) => /^app sessions standard/.test(n), completeDays: 5 },
  optin: { label: 'App Opt In', match: (n) => /opt.?in/.test(n), completeDays: 3 },
};

const SOURCES = { 'app store search': 'search', 'app store browse': 'browse', 'web referrer': 'web', 'app referrer': 'app' };

/** レポート本体（tab 区切り、または CSV）を、小文字の列名で引ける行にする。列の位置でなく名前で読む。 */
export function parseReport(text) {
  const src = text.replace(/^﻿/, '');
  const firstLine = src.split(/\r?\n/, 1)[0];
  const table = firstLine.includes('\t')
    ? src.split(/\r?\n/).filter(Boolean).map((l) => l.split('\t'))
    : parseCsv(src);
  const [head, ...body] = table;
  if (!head) return [];
  const keys = head.map((h) => h.trim().toLowerCase());
  return body.map((cells) => Object.fromEntries(keys.map((k, i) => [k, (cells[i] ?? '').trim()])));
}

const num = (v) => (v === '' || v === undefined ? 0 : Number(v));
const eq = (v, s) => (v || '').toLowerCase() === s;
const clean = (v) => (v || 'unknown').replace(/[\[\],"=]/g, ' ').trim();

function split(out, name, dim, rows, keyOf, valueOf, top = Infinity) {
  const sums = new Map();
  for (const r of rows) sums.set(keyOf(r), (sums.get(keyOf(r)) || 0) + valueOf(r));
  [...sums].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, top)
    .forEach(([k, v]) => { out[`${name}[${dim}=${k}]`] = v; });
}

/** 1週ぶんの行（どのレポートか別）を指標にまとめる。 */
export function aggregate(kind, rows) {
  const out = {};
  const sum = (list, col) => list.reduce((s, r) => s + num(r[col]), 0);
  const source = (r) => SOURCES[(r['source type'] || '').toLowerCase()] || 'other';
  if (kind === 'discovery') {
    const imp = rows.filter((r) => eq(r.event, 'impression'));
    const pv = rows.filter((r) => eq(r.event, 'page view') && eq(r['page type'], 'product page'));
    out.impressions = sum(imp, 'counts');
    out.page_views = sum(pv, 'counts');
    split(out, 'page_views', 'source', pv, source, (r) => num(r.counts));
  } else if (kind === 'downloads') {
    const first = rows.filter((r) => eq(r['download type'], 'first-time download'));
    out.downloads_first = sum(first, 'counts');
    out.redownloads = sum(rows.filter((r) => eq(r['download type'], 'redownload')), 'counts');
    split(out, 'downloads_first', 'source', first, source, (r) => num(r.counts));
    split(out, 'downloads_first', 'territory', first, (r) => clean(r.territory), (r) => num(r.counts), 5);
  } else if (kind === 'purchases') {
    out.purchases = sum(rows, 'purchases');
    out.proceeds_usd = Math.round(sum(rows, 'proceeds in usd') * 100) / 100;
    out.sales_usd = Math.round(sum(rows, 'sales in usd') * 100) / 100;
  } else if (kind === 'installs') {
    out.installs_optin = sum(rows.filter((r) => eq(r.event, 'install')), 'counts');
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

/**
 * 1週ぶんを ASC から読む。日次のレポートを使い、同じ日付は新しい processingDate の中身を正にする（Apple の決まり。足し合わせると二重に数える）。
 * レポートが1つも無い種類は 0 と書かず、warnings に入れて行を作らない（未公開・同意した人が5人未満・まだ作られていない、の区別がつかないため）。
 */
export async function collectWeek(api, appId, week, { today = ymd(new Date()) } = {}) {
  const range = weekRange(week);
  if (today <= range.end) throw new Error(`${week} はまだ終わっていない（${range.end} まで）`);
  const { active } = await ongoingRequest(api, appId);
  if (!active) throw new Error(NO_REQUEST);
  const reports = await api.getAll(`/v1/analyticsReportRequests/${active.id}/reports?limit=200`);
  const metrics = [];
  const warnings = [];
  const lastUseful = ymd(new Date(utc(range.end).getTime() + 10 * DAY));
  for (const [kind, spec] of Object.entries(REPORTS)) {
    const found = reports.filter((r) => spec.match((r.attributes?.name || '').toLowerCase()));
    if (found.length !== 1) {
      warnings.push(`${kind}: 「${spec.label}」に当たるレポートが${found.length ? '複数ある' : '無い'}（asc-reports で名前を見る）`);
      continue;
    }
    const instances = (await api.getAll(`/v1/analyticsReports/${found[0].id}/instances?filter[granularity]=DAILY&limit=200`))
      .filter((i) => i.attributes.processingDate >= range.start && i.attributes.processingDate <= lastUseful)
      .sort((a, b) => a.attributes.processingDate.localeCompare(b.attributes.processingDate));
    if (!instances.length) {
      warnings.push(`${kind}: ${week} のレポートがまだ無い（未公開・利用データに同意した人が5人未満・作成待ちのどれか）`);
      continue;
    }
    const firstExpected = ymd(new Date(utc(range.start).getTime() + 2 * DAY));
    if (instances[0].attributes.processingDate > firstExpected) {
      warnings.push(`${kind}: 一番古いレポートが ${instances[0].attributes.processingDate} — 週の初めの日が入っていないかもしれない（依頼を週の途中で入れた週は ASC の画面と比べる）`);
    }
    const byDate = new Map(); // 日付 → その日付を含む一番新しい instance の行
    for (const inst of instances) {
      const segments = await api.getAll(`/v1/analyticsReportInstances/${inst.id}/segments`);
      const rows = [];
      for (const seg of segments) rows.push(...parseReport((await api.download(seg.attributes.url)).toString('utf8')));
      for (const d of new Set(rows.map((r) => r.date))) byDate.set(d, rows.filter((r) => r.date === d));
    }
    const rows = range.days.flatMap((d) => byDate.get(d) || []);
    const finalOn = ymd(new Date(utc(range.end).getTime() + (spec.completeDays + 1) * DAY));
    const note = today < finalOn ? `暫定（${finalOn} 以降に確定）` : '';
    for (const [metric, value] of Object.entries(aggregate(kind, rows))) metrics.push({ metric, value, note });
  }
  return { week, range, metrics, warnings };
}

async function ascSetup(api, appId, confirm) {
  const { all, active } = await ongoingRequest(api, appId);
  if (active) return `依頼あり（${active.id}）。何もしない`;
  const state = all.length ? '依頼はあるが止まっている（長く読まなかったため）' : '依頼が無い';
  if (!confirm) return `${state}。作るには --confirm（ASC への書き込み。先にユーザーに確かめる）`;
  const made = await api.request('POST', '/v1/analyticsReportRequests', {
    body: { data: { type: 'analyticsReportRequests', attributes: { accessType: 'ONGOING' }, relationships: { app: { data: { type: 'apps', id: appId } } } } },
  });
  return `${state} → 作った（${made.data.id}）。最初のレポートは1〜2日後`;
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
  if (cmd === 'trend') return print(trend(readMetrics(need(opts, 'csv')), { weeks: Number(opts.weeks || 8) }));
  if (cmd === 'add') {
    const row = { week: need(opts, 'week'), metric: need(opts, 'metric'), value: Number(need(opts, 'value')), source: need(opts, 'source'), read_on: today, note: opts.note && opts.note !== true ? String(opts.note) : '' };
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
    if (opts.csv && opts.csv !== true) {
      const added = appendRows(String(opts.csv), got.metrics.map((m) => ({ week, metric: m.metric, value: m.value, source: 'asc-api', read_on: today, note: m.note })));
      print(`${added} 行を ${opts.csv} に足した`);
    }
    return undefined;
  }
  throw new Error('使い方はこのファイルの先頭。命令: asc-apps / asc-setup / asc-reports / asc-week / add / trend / check');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
