// tools/metrics.mjs の確認。network は使わない（ASC の client を差し替える）。
//   node tests/metrics.Tests.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const m = await import(path.join(root, 'tools', 'metrics.mjs'));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'metrics-'));
let passed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`[PASS] ${name}`);
  } catch (e) {
    console.log(`[FAIL] ${name}\n       ${e.message}`);
    process.exitCode = 1;
  }
}
const near = (a, b, eps = 0.0006) => assert.ok(Math.abs(a - b) < eps, `${a} ≠ ${b}`);

// ASC の偽物。reports → instances → segments → 本体、の順に同じ形で返す
function fakeApi({ requests = [{ id: 'req1', attributes: { stoppedDueToInactivity: false } }], reports = {}, posts = [] } = {}) {
  const names = { discovery: 'App Store Discovery and Engagement Standard', downloads: 'App Downloads Standard', installs: 'App Store Installation and Deletion Standard' };
  return {
    posts,
    async getAll(p) {
      if (p.includes('/analyticsReportRequests?')) return requests;
      if (p.endsWith('/reports?limit=200')) {
        return [
          ...Object.keys(reports).map((k) => ({ id: k, attributes: { name: names[k], category: 'X' } })),
          { id: 'detailed', attributes: { name: 'App Downloads Detailed', category: 'COMMERCE' } },
        ];
      }
      const inst = /\/analyticsReports\/([^/]+)\/instances/.exec(p);
      if (inst) return Object.keys(reports[inst[1]]).map((d) => ({ id: `${inst[1]}|${d}`, attributes: { processingDate: d, granularity: 'DAILY' } }));
      const seg = /\/analyticsReportInstances\/([^/]+)\/segments/.exec(p);
      if (seg) return [{ id: 's', attributes: { url: `https://cdn.test/${seg[1]}` } }];
      throw new Error(`fake: ${p}`);
    },
    async download(url) {
      const [kind, date] = decodeURIComponent(url.split('/').pop()).split('|');
      return Buffer.from(reports[kind][date]);
    },
    async request(method, p, opts) {
      posts.push({ method, p, opts });
      return { data: { id: 'new-request' } };
    },
  };
}
const tsv = (head, rows) => [head, ...rows].map((r) => r.join('\t')).join('\n');

await test('週は月曜〜日曜の ISO 週（年またぎも）', () => {
  assert.equal(m.isoWeek(new Date('2026-11-30T00:00:00Z')), '2026-W49');
  assert.equal(m.isoWeek(new Date('2026-11-29T23:59:59Z')), '2026-W48');
  assert.equal(m.isoWeek(new Date('2027-01-01T00:00:00Z')), '2026-W53');
  assert.equal(m.isoWeek(new Date('2024-12-30T00:00:00Z')), '2025-W01');
  assert.deepEqual([m.weekRange('2026-W48').start, m.weekRange('2026-W48').end], ['2026-11-23', '2026-11-29']);
  assert.deepEqual([m.weekRange('2026-W53').start, m.weekRange('2026-W53').end], ['2026-12-28', '2027-01-03']);
  assert.equal(m.lastCompleteWeek('2026-11-30'), '2026-W48');
  assert.equal(m.lastCompleteWeek('2026-12-06'), '2026-W48');
  assert.equal(m.lastCompleteWeek('2026-12-07'), '2026-W49');
  assert.throws(() => m.weekRange('2025-W53'), /無い週/);
  assert.throws(() => m.weekRange('2026-48'), /週の形/);
});

await test('CSV は , と " の入ったメモを壊さない', () => {
  const row = { week: '2026-W48', metric: 'web_visitors', value: 12, source: 'user', read_on: '2026-11-30', note: 'Vercel の画面, "Visitors"' };
  const [cells] = m.parseCsv(`${m.toCsvLine(row)}\n`);
  assert.equal(cells[5], row.note);
});

await test('形の違う行は入れない（名前・値・出どころ・週）', () => {
  const ok = { week: '2026-W48', metric: 'downloads_first[source=search]', value: 3, source: 'asc-api', read_on: '2026-11-30', note: '' };
  assert.doesNotThrow(() => m.validateRow(ok));
  assert.throws(() => m.validateRow({ ...ok, metric: 'Downloads' }), /名前/);
  assert.throws(() => m.validateRow({ ...ok, metric: 'dl,first' }), /名前/);
  assert.throws(() => m.validateRow({ ...ok, value: NaN }), /数でない/);
  assert.throws(() => m.validateRow({ ...ok, source: '' }), /出どころ/);
  assert.throws(() => m.validateRow({ ...ok, week: '2026-W54' }), /無い週/);
});

await test('追記だけ。訂正は後の行が正になり、前の行は残る', () => {
  const file = path.join(tmp, 'a', 'metrics.csv');
  const base = { week: '2026-W48', metric: 'downloads_first', source: 'asc-api' };
  assert.equal(m.appendRows(file, [{ ...base, value: 40, read_on: '2026-11-30', note: '暫定（2026-12-02 以降に確定）' }]), 1);
  const before = fs.readFileSync(file, 'utf8');
  assert.equal(m.appendRows(file, [{ ...base, value: 40, read_on: '2026-12-01', note: '暫定（2026-12-02 以降に確定）' }]), 0, '同じ値・同じ暫定は足さない');
  assert.equal(m.appendRows(file, [{ ...base, value: 42, read_on: '2026-12-07', note: '' }]), 1);
  const after = fs.readFileSync(file, 'utf8');
  assert.ok(after.startsWith(before), '前の行は書き換えない');
  const rows = m.readMetrics(file);
  assert.equal(rows.length, 2);
  assert.equal(m.latest(rows).get('2026-W48|downloads_first').value, 42);
  assert.equal(m.appendRows(file, [{ ...base, value: 42, read_on: '2026-12-08', note: '' }]), 0);
  assert.throws(() => m.appendRows(file, [{ ...base, value: 'x', read_on: '2026-12-08', note: '' }]), /数でない/);
});

await test('暫定が同じ値で確定したら、確定の行を足す', () => {
  const file = path.join(tmp, 'b.csv');
  const base = { week: '2026-W48', metric: 'page_views', source: 'asc-api', value: 7 };
  m.appendRows(file, [{ ...base, read_on: '2026-11-30', note: '暫定（2026-12-03 以降に確定）' }]);
  assert.equal(m.appendRows(file, [{ ...base, read_on: '2026-12-07', note: '' }]), 1);
});

await test('率の幅と差（手で計算した値と合う）', () => {
  const w = m.wilson(6, 50);
  near(w.p, 0.12);
  near(w.low, 0.0562);
  near(w.high, 0.2380);
  const r = m.compareRates(6, 50, 14, 60);
  near(r.z, 1.534, 0.002);
  assert.equal(r.verdict, 'noise');
  assert.equal(m.compareRates(10, 200, 30, 200).verdict, 'up');
  assert.equal(m.compareRates(30, 200, 10, 200).verdict, 'down');
  assert.equal(m.compareRates(1, 10, 9, 10).verdict, 'too-few', '分母が小さい率は差が大きくても比べない');
  assert.throws(() => m.wilson(5, 0), /率の形/);
  assert.throws(() => m.wilson(6, 5), /率の形/);
});

await test('件数の前後（40→55 は誤差、40→70 は増えた）', () => {
  assert.equal(m.compareCounts(40, 55).verdict, 'noise');
  assert.equal(m.compareCounts(40, 70).verdict, 'up');
  assert.equal(m.compareCounts(70, 40).verdict, 'down');
  assert.equal(m.compareCounts(0, 0).verdict, 'noise');
  assert.match(m.checkText(['40', '55']), /誤差の範囲/);
  assert.match(m.checkText(['6/50']), /12\.0%.*5\.6%〜23\.8%/);
  assert.match(m.checkText(['3/12']), /数だけ書く/);
  assert.match(m.checkText(['6/50', '14/60']), /誤差の範囲（z=1\.53）/);
  assert.throws(() => m.checkText(['abc']), /使い方/);
});

await test('レポートは列の名前で読む（順番と大文字小文字が変わっても）', () => {
  const a = m.parseReport('Date\tEvent\tCounts\n2026-11-23\tImpression\t5\n');
  const b = m.parseReport('counts,EVENT,date\n5,Impression,2026-11-23\n');
  assert.deepEqual(a, b);
  assert.deepEqual(m.parseReport(''), []);
});

await test('指標にまとめる（ページは product page だけ、初回 DL と再 DL を分ける）', () => {
  const d = m.aggregate('discovery', m.parseReport(tsv(
    ['Date', 'Event', 'Page Type', 'Source Type', 'Engagement Type', 'Territory', 'Counts', 'Unique Counts'],
    [
      ['2026-11-23', 'Impression', 'No page', 'App Store search', '', 'JP', '100', '80'],
      ['2026-11-23', 'Page view', 'Product page', 'App Store search', '', 'JP', '20', '18'],
      ['2026-11-23', 'Page view', 'Product page', 'Web referrer', '', 'MN', '5', '5'],
      ['2026-11-23', 'Page view', 'App privacy', 'App Store search', '', 'JP', '9', '9'],
      ['2026-11-23', 'Tap', 'Product page', 'App Store search', 'Get', 'JP', '7', '7'],
    ],
  )));
  assert.deepEqual(d, { impressions: 100, page_views: 25, 'page_views[source=search]': 20, 'page_views[source=web]': 5 });
  const dl = m.aggregate('downloads', m.parseReport(tsv(
    ['Date', 'Download Type', 'Source Type', 'Territory', 'Counts'],
    [
      ['2026-11-23', 'First-time Download', 'App Store search', 'JP', '6'],
      ['2026-11-23', 'First-time download', 'Unavailable', 'MN', '2'],
      ['2026-11-23', 'Redownload', 'App Store search', 'JP', '3'],
      ['2026-11-23', 'Auto-update', 'App Store search', 'JP', '50'],
    ],
  )));
  assert.equal(dl.downloads_first, 8);
  assert.equal(dl.redownloads, 3);
  assert.equal(dl['downloads_first[source=other]'], 2);
  assert.equal(dl['downloads_first[territory=JP]'], 6);
  const p = m.aggregate('purchases', m.parseReport(tsv(['Date', 'Purchases', 'Proceeds in USD', 'Sales in USD'], [['2026-11-23', '2', '4.19', '5.98'], ['2026-11-24', '-1', '-2.10', '-2.99']])));
  assert.deepEqual(p, { purchases: 1, proceeds_usd: 2.09, sales_usd: 2.99 });
});

const dlHead = ['Date', 'Download Type', 'Source Type', 'Territory', 'Counts'];
const dlRow = (date, n) => [date, 'First-time Download', 'App Store search', 'JP', String(n)];

await test('同じ日付は新しい processingDate が正（足して二重に数えない）。週の外の日付は入れない', async () => {
  const api = fakeApi({
    reports: {
      downloads: {
        '2026-11-29': tsv(dlHead, [dlRow('2026-11-22', 99), dlRow('2026-11-28', 4), dlRow('2026-11-29', 1)]),
        '2026-11-30': tsv(dlHead, [dlRow('2026-11-29', 3), dlRow('2026-11-30', 50)]),
        '2026-11-01': tsv(dlHead, [dlRow('2026-11-28', 1000)]),
      },
    },
  });
  const got = await m.collectWeek(api, '1', '2026-W48', { today: '2026-11-30' });
  const first = got.metrics.find((x) => x.metric === 'downloads_first');
  assert.equal(first.value, 7, '11-28 の 4 + 11-29 の新しい方 3');
  assert.match(first.note, /暫定（2026-12-02 以降に確定）/);
  const later = await m.collectWeek(api, '1', '2026-W48', { today: '2026-12-02' });
  assert.equal(later.metrics.find((x) => x.metric === 'downloads_first').note, '');
});

await test('レポートが無い種類は 0 と書かず、注意に出す', async () => {
  const api = fakeApi({ reports: { downloads: { '2026-11-30': tsv(dlHead, [dlRow('2026-11-29', 3)]) }, installs: {} } });
  const got = await m.collectWeek(api, '1', '2026-W48', { today: '2026-12-10' });
  assert.ok(!got.metrics.some((x) => x.metric.startsWith('installs')), 'installs の行を作らない');
  assert.ok(!got.metrics.some((x) => x.metric === 'impressions'));
  assert.ok(got.warnings.some((w) => w.startsWith('installs:') && w.includes('まだ無い')));
  assert.ok(got.warnings.some((w) => w.startsWith('discovery:') && w.includes('無い')));
  assert.equal(got.metrics.find((x) => x.metric === 'redownloads').value, 0, 'レポートはあるが行が無い指標は 0');
});

await test('終わっていない週・依頼の無いアプリは読まずに止まる', async () => {
  await assert.rejects(() => m.collectWeek(fakeApi(), '1', '2026-W49', { today: '2026-12-06' }), /まだ終わっていない/);
  await assert.rejects(() => m.collectWeek(fakeApi({ requests: [] }), '1', '2026-W48', { today: '2026-12-06' }), /asc-setup/);
  const stopped = fakeApi({ requests: [{ id: 'r', attributes: { stoppedDueToInactivity: true } }] });
  await assert.rejects(() => m.collectWeek(stopped, '1', '2026-W48', { today: '2026-12-06' }), /止まっている/);
});

await test('asc-setup は --confirm が無ければ書き込まない', async () => {
  const lines = [];
  const print = (s) => lines.push(s);
  const none = fakeApi({ requests: [] });
  await m.main(['asc-setup', '--app', '1'], { api: none, print });
  assert.equal(none.posts.length, 0);
  assert.match(lines.pop(), /--confirm/);
  await m.main(['asc-setup', '--app', '1', '--confirm'], { api: none, print });
  assert.equal(none.posts.length, 1);
  assert.equal(none.posts[0].method, 'POST');
  assert.equal(none.posts[0].opts.body.data.attributes.accessType, 'ONGOING');
  const has = fakeApi();
  await m.main(['asc-setup', '--app', '1', '--confirm'], { api: has, print });
  assert.equal(has.posts.length, 0, '依頼があれば作らない');
});

await test('asc-week --csv と add と trend がつながる', async () => {
  const file = path.join(tmp, 'c', 'metrics.csv');
  const lines = [];
  const print = (s) => lines.push(s);
  const api = (n) => fakeApi({ reports: { downloads: { '2026-11-25': tsv(dlHead, [dlRow('2026-11-17', 40), dlRow('2026-11-24', n)]) } } });
  await m.main(['asc-week', '--app', '1', '--week', '2026-W47', '--csv', file], { api: api(0), today: '2026-12-10', print });
  await m.main(['asc-week', '--app', '1', '--week', '2026-W48', '--csv', file], { api: api(70), today: '2026-12-10', print });
  await m.main(['add', '--csv', file, '--week', '2026-W48', '--metric', 'page_views', '--value', '20', '--source', 'user', '--note', 'ASC の画面, 手で読んだ'], { today: '2026-12-10', print });
  await m.main(['add', '--csv', file, '--week', '2026-W48', '--metric', 'proceeds_usd', '--value', '2.09', '--source', 'asc-ui'], { today: '2026-12-10', print });
  await m.main(['add', '--csv', file, '--week', '2026-W47', '--metric', 'proceeds_usd', '--value', '0', '--source', 'asc-ui'], { today: '2026-12-10', print });
  lines.length = 0;
  await m.main(['trend', '--csv', file], { print });
  const table = lines.join('\n');
  assert.match(table, /\| downloads_first \| 40 \| 70 \| \+30（増えた）/);
  assert.match(table, /\| proceeds_usd \| 0 \| 2\.09 \| \+2\.09（件数でないので判定しない）/);
  assert.match(table, /ページ→初回DL.*70\/20（分母が30未満 — 率は出さない）/);
  await assert.rejects(() => m.main(['add', '--csv', file, '--week', '2026-W48', '--metric', 'x', '--source', 'user'], { print }), /--value/);
});

await test('前4週の平均とも比べる。暫定には印が付く', () => {
  const rows = [38, 41, 44, 40, 43].map((v, i) => ({ week: `2026-W4${i + 4}`, metric: 'downloads_first', value: v, source: 'asc-api', read_on: '2026-12-01', note: i === 4 ? '暫定（…）' : '' }));
  const table = m.trend(rows);
  assert.match(table, /43\* \| \+3（誤差の範囲、前4週の平均 40\.8 と比べて誤差の範囲）/);
  assert.match(table, /`\*` は暫定/);
  assert.equal(m.trend([]), '数字がまだ無い');
});

fs.rmSync(tmp, { recursive: true, force: true });
console.log(`\nRESULT pass=${passed} fail=${process.exitCode ? 'some' : 0}`);
