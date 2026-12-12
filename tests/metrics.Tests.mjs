// tools/metrics.mjs の確認。network は使わない（ASC の client を差し替える）。
//   node tests/metrics.Tests.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const m = await import(pathToFileURL(path.join(root, 'tools', 'metrics.mjs')).href);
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
const day = (s, n) => new Date(new Date(`${s}T00:00:00Z`).getTime() + n * 86400000).toISOString().slice(0, 10);

// ASC の偽物。reports[種類][processingDate] = 本体。reports → instances → segments → 本体、の順に同じ形で返す
const NAMES = {
  discovery: 'App Store Discovery and Engagement Standard',
  downloads: 'App Downloads Standard',
  purchases: 'App Store Purchases Standard',
  optin: 'App Opt In',
  installs: 'App Store Installation and Deletion Standard',
  sessions: 'App Sessions Standard',
};
function fakeApi({ requests = [{ id: 'req1', attributes: { stoppedDueToInactivity: false } }], reports = {}, posts = [] } = {}) {
  return {
    posts,
    async getAll(p) {
      if (p.includes('/analyticsReportRequests?')) return requests;
      if (p.endsWith('/reports?limit=200')) {
        return [
          ...Object.keys(reports).map((k) => ({ id: k, attributes: { name: NAMES[k], category: 'X' } })),
          { id: 'detailed', attributes: { name: 'App Downloads Detailed', category: 'COMMERCE' } },
        ];
      }
      const inst = /\/analyticsReports\/([^/]+)\/instances/.exec(p);
      if (inst) return Object.keys(reports[inst[1]]).map((d) => ({ id: `${inst[1]}|${d}`, attributes: { processingDate: d } }));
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
const dlHead = ['Date', 'Download Type', 'Source Type', 'Territory', 'Counts'];
const dlRow = (date, n, source = 'App Store search') => [date, 'First-time Download', source, 'JP', String(n)];
/**
 * from〜to の毎日にレポートがある形を作る。Apple の資料どおり（確定まで2日）：processingDate が P のレポートは
 * P-2（確定の値）と P-1（まだ増えうる値）の日を持つ。final[日] が確定の値。early[日] があれば、P-1 として出るときだけその値（数か行の配列）。
 * only を渡すと、その processingDate のレポートだけを作る。
 */
function dailyDownloads(final, from, to, early = {}, only = null) {
  const out = {};
  for (let p = from; p <= to; p = day(p, 1)) {
    if (only && !only(p)) continue;
    const [d2, d1] = [day(p, -2), day(p, -1)];
    const v1 = early[d1] !== undefined ? early[d1] : final[d1];
    out[p] = tsv(dlHead, [
      ...(final[d2] !== undefined ? [dlRow(d2, final[d2])] : []),
      ...(v1 === undefined ? [] : Array.isArray(v1) ? v1 : [dlRow(d1, v1)]),
    ]);
  }
  return out;
}
const TEN = Object.fromEntries(Array.from({ length: 21 }, (_, i) => [day('2026-11-16', i), 10])); // 毎日10件。W48 の本当の数は 70
const value = (got, name) => got.metrics.find((x) => x.metric === name);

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
  assert.doesNotThrow(() => m.validateRow({ ...ok, metric: 'downloads_first[territory=United States]' }));
  for (const bad of ['Downloads', 'dl,first', 'x[territory=a|b]', 'x[territory=a\nb]', 'x[territory=a\tb]', 'x[territory=]']) {
    assert.throws(() => m.validateRow({ ...ok, metric: bad }), /名前/, bad);
  }
  assert.throws(() => m.validateRow({ ...ok, value: NaN }), /数でない/);
  assert.throws(() => m.validateRow({ ...ok, source: '' }), /出どころ/);
  assert.throws(() => m.validateRow({ ...ok, week: '2026-W54' }), /無い週/);
});

await test('空・空白・16進は数として受けない（空が 0 にならない）', async () => {
  for (const bad of ['', ' ', '0x10', '1e3', 'abc', '1,000']) assert.throws(() => m.toNumber(bad), /数でない/, `「${bad}」`);
  assert.equal(m.toNumber('-2.5'), -2.5);
  const file = path.join(tmp, 'empty-value.csv');
  fs.writeFileSync(file, 'week,metric,value,source,read_on,note\n2026-W48,web_visitors,,user,2026-11-30,\n');
  assert.throws(() => m.readMetrics(file), /数でない/);
  const add = (v) => m.main(['add', '--csv', path.join(tmp, 'v.csv'), '--week', '2026-W48', '--metric', 'x', '--value', v, '--source', 'user'], { today: '2026-12-10', print() {} });
  await assert.rejects(() => add(' '), /数でない/);
  await assert.rejects(() => add('0x10'), /数でない/);
  assert.ok(!fs.existsSync(path.join(tmp, 'v.csv')));
});

await test('終わっていない週・先の週は記録しない', async () => {
  const add = (week, today) => m.main(['add', '--csv', path.join(tmp, 'w.csv'), '--week', week, '--metric', 'x', '--value', '1', '--source', 'user'], { today, print() {} });
  await assert.rejects(() => add('2026-W49', '2026-12-06'), /まだ終わっていない/);
  await assert.rejects(() => add('2027-W20', '2026-12-06'), /まだ終わっていない/);
  await add('2026-W49', '2026-12-07');
});

await test('追記だけ。訂正は後の行が正になり、前の行は残る', () => {
  const file = path.join(tmp, 'a', 'metrics.csv');
  const base = { week: '2026-W48', metric: 'downloads_first', source: 'asc-api' };
  assert.equal(m.appendRows(file, [{ ...base, value: 40, read_on: '2026-11-30', note: '暫定（2026-12-01 以降のレポートで確定）' }]), 1);
  const before = fs.readFileSync(file, 'utf8');
  assert.equal(m.appendRows(file, [{ ...base, value: 40, read_on: '2026-12-01', note: '暫定（2026-12-01 以降のレポートで確定）' }]), 0, '同じ値・同じ状態は足さない');
  assert.equal(m.appendRows(file, [{ ...base, value: 42, read_on: '2026-12-07', note: '' }]), 1);
  assert.ok(fs.readFileSync(file, 'utf8').startsWith(before), '前の行は書き換えない');
  assert.equal(m.latest(m.readMetrics(file)).get('2026-W48|downloads_first').value, 42);
  assert.equal(m.appendRows(file, [{ ...base, value: 42, read_on: '2026-12-08', note: '' }]), 0);
  // 読んだ日が古くても、後ろの行が正（決まりは「後の行が正」だけ）。同じ内容を何度足しても増えない
  assert.equal(m.appendRows(file, [{ ...base, value: 41, read_on: '2026-11-01', note: '' }]), 1);
  assert.equal(m.latest(m.readMetrics(file)).get('2026-W48|downloads_first').value, 41);
  assert.equal(m.appendRows(file, [{ ...base, value: 41, read_on: '2026-11-01', note: '' }]), 0);
  assert.throws(() => m.appendRows(file, [{ ...base, value: 'x', read_on: '2026-12-08', note: '' }]), /数でない/);
});

await test('暫定が同じ値で確定したら、確定の行を足す', () => {
  const file = path.join(tmp, 'b.csv');
  const base = { week: '2026-W48', metric: 'page_views', source: 'asc-api', value: 7 };
  m.appendRows(file, [{ ...base, read_on: '2026-11-30', note: '暫定（2026-12-02 以降のレポートで確定）' }]);
  assert.equal(m.appendRows(file, [{ ...base, read_on: '2026-12-07', note: '' }]), 1);
});

await test('率の幅（手で計算した値と合う）', () => {
  const w = m.wilson(6, 50);
  near(w.p, 0.12);
  near(w.low, 0.0562);
  near(w.high, 0.2380);
  assert.throws(() => m.wilson(5, 0), /率の形/);
  assert.throws(() => m.wilson(6, 5), /率の形/);
  assert.match(m.checkText(['6/50']), /12\.0%.*5\.6%〜23\.8%/);
  assert.match(m.checkText(['3/12']), /数だけ書く/);
});

await test('率の差は正確検定。少ない件数で甘くならない', () => {
  near(m.compareRates(0, 100, 4, 100).p, 0.121, 0.001); // 正規近似なら「増えた」になる所
  assert.equal(m.compareRates(0, 100, 4, 100).verdict, 'noise');
  near(m.compareRates(2, 200, 9, 200).p, 0.062, 0.002);
  assert.equal(m.compareRates(2, 200, 9, 200).verdict, 'noise');
  assert.equal(m.compareRates(6, 50, 14, 60).verdict, 'noise');
  assert.equal(m.compareRates(10, 200, 30, 200).verdict, 'up');
  assert.equal(m.compareRates(30, 200, 10, 200).verdict, 'down');
  assert.equal(m.compareRates(5, 100, 5, 100).verdict, 'noise');
  assert.equal(m.compareRates(1, 10, 9, 10).verdict, 'too-few', '分母が小さい率は差が大きくても比べない');
  // 分母が大きくても近似にしない（近似だと 0/60000 → 4/60000 が p=0.045 で「増えた」になる）
  near(m.compareRates(0, 60000, 4, 60000).p, 0.125, 0.001);
  for (const [k1, n1, k2, n2] of [[0, 60000, 4, 60000], [1, 60000, 7, 60000], [2, 400000, 9, 400000]]) assert.equal(m.compareRates(k1, n1, k2, n2).verdict, 'noise', `${k1}/${n1} → ${k2}/${n2}`);
  assert.equal(m.compareRates(100, 1000000, 200, 1000000).verdict, 'up');
  near(m.compareRates(5000, 1000000, 5100, 1000000).p, 0.32, 0.01); // 大きい数でも正規近似とほぼ同じ値になる
  assert.match(m.checkText(['6/50', '14/60']), /判定: 誤差の範囲（p=0\.\d{3}）/);
  assert.match(m.checkText(['1/10', '9/10']), /率は比べない/);
});

await test('件数の前後は正確検定（0→4・1→7・0→5 は誤差、40→70 は増えた）', () => {
  near(m.compareCounts(0, 4).p, 0.125, 0.0001);
  near(m.compareCounts(1, 7).p, 0.0703, 0.0005);
  near(m.compareCounts(0, 5).p, 0.0625, 0.0001);
  for (const [a, b] of [[0, 4], [1, 7], [0, 5], [40, 55], [0, 0], [3, 3]]) assert.equal(m.compareCounts(a, b).verdict, 'noise', `${a}→${b}`);
  assert.equal(m.compareCounts(0, 6).verdict, 'up');
  assert.equal(m.compareCounts(40, 70).verdict, 'up');
  assert.equal(m.compareCounts(70, 40).verdict, 'down');
  assert.throws(() => m.compareCounts(-1, 3), /0以上の整数/);
  assert.match(m.checkText(['40', '55']), /誤差の範囲/);
  assert.throws(() => m.checkText(['abc']), /使い方/);
  assert.throws(() => m.checkText(['1.5', '3']), /使い方/);
});

await test('前の週のばらつきで見る（まとまって動く数に甘くならない）', () => {
  const clumpy = m.compareToPrior([2000, 2100, 1900, 2050], 2250);
  near(clumpy.t, 2.49, 0.01); // Poisson の見立てなら z=4.7 で「増えた」になる所
  assert.equal(clumpy.verdict, 'noise');
  assert.equal(m.compareToPrior([2000, 2100, 1900, 2050], 2600).verdict, 'up');
  assert.equal(m.compareToPrior([38, 41, 44, 40], 43, { events: true }).verdict, 'noise');
  assert.equal(m.compareToPrior([40, 42, 38, 41], 80, { events: true }).verdict, 'up');
  assert.equal(m.compareToPrior([40, 40, 40], 44, { events: true }).verdict, 'noise', '揃った3週でも Poisson の幅は残す');
  assert.equal(m.compareToPrior([0, 0, 0, 0], 1, { events: true }).verdict, 'noise');
  assert.equal(m.compareToPrior([20, 20, 20], 0, { events: true }).verdict, 'down', '揃った週のあとの 0 を見逃さない');
  assert.equal(m.compareToPrior([20, 21, 19, 20], 0, { events: true }).verdict, 'down');
  assert.equal(m.compareToPrior([5, 30, 10], 0, { events: true }).verdict, 'noise', '週ごとに大きく揺れる数は、件数の偶然だけで外れにしない');
  assert.equal(m.compareToPrior([20, 20, 20], 30, { events: true }).verdict, 'noise', '件数の偶然で説明できる（p=0.07）');
  assert.equal(m.compareToPrior([5, 5, 5], 6).verdict, 'flat');
  assert.throws(() => m.compareToPrior([1, 2], 3), /3つか4つ/);
});

await test('レポートは列の名前で読む（順番と大文字小文字が変わっても）', () => {
  const a = m.parseReport('Date\tEvent\tCounts\n2026-11-23\tImpression\t5\n');
  const b = m.parseReport('counts,EVENT,date\n5,Impression,2026-11-23\n');
  assert.deepEqual(a, b);
  assert.deepEqual([...m.parseReport('')], []);
  assert.deepEqual(m.parseReport('Date\tCounts\n').columns, ['date', 'counts']);
});

await test('指標にまとめる（ページは製品ページと store sheet、初回 DL と再 DL を分ける、更新は入れた数に入れない）', () => {
  const d = m.aggregate('discovery', m.parseReport(tsv(
    ['Date', 'Event', 'Page Type', 'Source Type', 'Engagement Type', 'Territory', 'Counts', 'Unique Counts'],
    [
      ['2026-11-23', 'Impression', 'No page', 'App Store search', '', 'JP', '100', '80'],
      ['2026-11-23', 'Page view', 'Product page', 'App Store search', '', 'JP', '20', '18'],
      ['2026-11-23', 'Page view', 'Product page', 'Web referrer', '', 'MN', '5', '5'],
      ['2026-11-23', 'Page view', 'Store sheet', 'App referrer', '', 'MN', '2', '2'],
      ['2026-11-23', 'Page view', 'App privacy', 'App Store search', '', 'JP', '9', '9'],
      ['2026-11-23', 'Tap', 'Product page', 'App Store search', 'Get', 'JP', '7', '7'],
    ],
  )));
  assert.deepEqual(d, { impressions: 100, page_views: 27, 'page_views[source=search]': 20, 'page_views[source=web]': 5, 'page_views[source=app]': 2 });
  const dl = m.aggregate('downloads', m.parseReport(tsv(dlHead, [
    ['2026-11-23', 'First-time Download', 'App Store search', 'JP', '6'],
    ['2026-11-23', 'First-time download', 'Unavailable', 'A|B\tC', '2'],
    ['2026-11-23', 'Redownload', 'App Store search', 'JP', '3'],
    ['2026-11-23', 'Auto-update', 'App Store search', 'JP', '50'],
  ].map((r) => r.map((c) => c.replace('\t', ' '))))));
  assert.equal(dl.downloads_first, 8);
  assert.equal(dl.redownloads, 3);
  assert.equal(dl['downloads_first[source=other]'], 2);
  assert.equal(dl['downloads_first[territory=JP]'], 6);
  assert.equal(dl['downloads_first[territory=A B C]'], 2, '内訳の値から | を除く');
  const p = m.aggregate('purchases', m.parseReport(tsv(['Date', 'Purchases', 'Proceeds in USD', 'Sales in USD'], [['2026-11-23', '2', '4.19', '5.98'], ['2026-11-24', '-1', '-2.10', '-2.99']])));
  assert.deepEqual(p, { purchases: 1, proceeds_usd: 2.09, sales_usd: 2.99 });
  const i = m.aggregate('installs', m.parseReport(tsv(['Date', 'Event', 'Download Type', 'Counts'], [
    ['2026-11-23', 'Install', 'First-time download', '9'], ['2026-11-23', 'Install', 'Manual update', '30'], ['2026-11-23', 'Install', 'Restore', '4'], ['2026-11-23', 'Delete', '', '3'],
  ])));
  assert.deepEqual(i, { installs_optin: 9, deletions_optin: 3 });
});

await test('同じ日付は新しい processingDate が正（足して二重に数えない）。週の外の日付は入れない', async () => {
  const reports = {
    // 11-29 は最初のレポートでは 1、遅れて届いたぶんを含む新しいレポートでは 3
    downloads: dailyDownloads({ '2026-11-22': 99, '2026-11-28': 4, '2026-11-29': 3, '2026-11-30': 50 }, '2026-11-24', '2026-12-02', { '2026-11-29': 1 }),
  };
  const got = await m.collectWeek(fakeApi({ reports }), '1', '2026-W48', { today: '2026-12-02' });
  assert.equal(value(got, 'downloads_first').value, 7, '11-28 の 4 + 11-29 の新しい方 3');
  assert.equal(value(got, 'downloads_first').note, '');
  assert.equal(value(got, 'redownloads').value, 0, 'レポートが7日とも揃っていて行が無い指標は 0');
});

await test('月曜に読むと暫定。確定のレポートがもう来ない日は欠け（暦だけで確定にしない）', async () => {
  const early = { downloads: dailyDownloads({ '2026-11-28': 4, '2026-11-29': 1 }, '2026-11-24', '2026-11-30') };
  const monday = await m.collectWeek(fakeApi({ reports: early }), '1', '2026-W48', { today: '2026-11-30' });
  assert.equal(value(monday, 'downloads_first').value, 5);
  assert.match(value(monday, 'downloads_first').note, /^暫定（2026-12-01 以降のレポートで確定）/);
  const noSunday = { downloads: dailyDownloads({ '2026-11-28': 4 }, '2026-11-24', '2026-11-29') };
  const pending = await m.collectWeek(fakeApi({ reports: noSunday }), '1', '2026-W48', { today: '2026-11-30' });
  assert.match(value(pending, 'downloads_first').note, /^暫定/, '日曜のぶんはまだ来うる');
  const later = await m.collectWeek(fakeApi({ reports: early }), '1', '2026-W48', { today: '2026-12-20' });
  assert.match(value(later, 'downloads_first').note, /^欠け（1日ぶんの確定したレポートが無い: 2026-11-29）/, '暦だけで確定にしない');
});

await test('週の一部の日のレポートが無ければ「欠け」と書く（部分の合計を黙って出さない）', async () => {
  const head = { downloads: dailyDownloads({ '2026-11-27': 2, '2026-11-28': 4, '2026-11-29': 1 }, '2026-11-28', '2026-12-02') }; // 週の途中で依頼を入れた
  const got = await m.collectWeek(fakeApi({ reports: head }), '1', '2026-W48', { today: '2026-12-10' });
  assert.equal(value(got, 'downloads_first').value, 7);
  assert.match(value(got, 'downloads_first').note, /^欠け（3日ぶんの確定したレポートが無い: 2026-11-23 2026-11-24 2026-11-25）/);
  assert.ok(got.warnings.some((w) => w.startsWith('downloads: 欠け')));
  // 月曜のレポート（中身は前の週の日付だけ）しか無い → 0 を「測って 0」として出さない
  const onlyMonday = { downloads: { '2026-11-24': tsv(dlHead, [dlRow('2026-11-21', 9), dlRow('2026-11-22', 9)]) } };
  const sparse = await m.collectWeek(fakeApi({ reports: onlyMonday }), '1', '2026-W48', { today: '2026-12-10' });
  assert.match(value(sparse, 'downloads_first').note, /^欠け（7日ぶん/);
  // 7日とも無ければ行を作らない
  const none = { downloads: { '2026-11-20': tsv(dlHead, [dlRow('2026-11-19', 9)]) }, purchases: {} };
  const empty = await m.collectWeek(fakeApi({ reports: none }), '1', '2026-W48', { today: '2026-12-10' });
  assert.equal(empty.metrics.length, 0);
  assert.ok(empty.warnings.some((w) => w.startsWith('downloads:') && w.includes('レポートが無い')));
  assert.ok(empty.warnings.some((w) => w.startsWith('purchases:') && w.includes('レポートが無い')));
  assert.ok(empty.warnings.some((w) => w.startsWith('discovery:') && w.includes('無い')));
});

await test('持っていない日を「ある」と数えない（消えたレポート・飛び飛びのレポート・途中の確定が無い日）', async () => {
  const read = (only, today = '2026-12-10') => m.collectWeek(fakeApi({ reports: { downloads: dailyDownloads(TEN, '2026-11-20', '2026-12-05', {}, only) } }), '1', '2026-W48', { today });
  const full = await read(null);
  assert.equal(value(full, 'downloads_first').value, 70);
  assert.equal(value(full, 'downloads_first').note, '');
  // 35日たって 11-25 までのレポートが消えた：月曜のぶんはどこにも無い
  const expired = await read((p) => p >= '2026-11-26', '2026-12-30');
  assert.equal(value(expired, 'downloads_first').value, 60);
  assert.match(value(expired, 'downloads_first').note, /^欠け（1日ぶんの確定したレポートが無い: 2026-11-23）/);
  // 3日おきにしかレポートが無い
  const sparse = await read((p) => ['2026-11-26', '2026-11-29', '2026-12-02'].includes(p));
  assert.match(value(sparse, 'downloads_first').note, /^欠け（5日ぶん/);
  assert.ok(sparse.warnings.some((w) => w.startsWith('downloads: 欠け')));
  // 週の途中の日の確定のレポートだけが無い：その日は確定前の値しか読めていない
  const early = { '2026-11-24': 6 };
  const gap = await m.collectWeek(fakeApi({ reports: { downloads: dailyDownloads(TEN, '2026-11-20', '2026-12-05', early, (p) => p !== '2026-11-26') } }), '1', '2026-W48', { today: '2026-12-10' });
  assert.equal(value(gap, 'downloads_first').value, 66);
  assert.match(value(gap, 'downloads_first').note, /^欠け（1日ぶんの確定したレポートが無い: 2026-11-24）/);
  // 確定のレポートが無くても、それより新しいレポートがその日の行を持ち直していれば確定
  const restated = dailyDownloads(TEN, '2026-11-20', '2026-12-05', early, (p) => p !== '2026-11-26');
  restated['2026-11-27'] += `\n${dlRow('2026-11-24', 10).join('\t')}`;
  const ok = await m.collectWeek(fakeApi({ reports: { downloads: restated } }), '1', '2026-W48', { today: '2026-12-10' });
  assert.equal(value(ok, 'downloads_first').value, 70);
  assert.equal(value(ok, 'downloads_first').note, '');
});

await test('DL が 0 の日は Apple がレポートを作らない：同じ依頼の Discovery がその日を出していれば 0 と読み、欠けにしない', async () => {
  // TypeMon の 2026-W49 と同じ形：DL は 11-30 に 4 件と 12-04 に 1 件だけ。DL のレポートは中身のある日（P-1・P-2 に行がある日）しか無い
  const dl = dailyDownloads({ '2026-11-30': 4, '2026-12-04': 1 }, '2026-11-24', '2026-12-10');
  for (const p of Object.keys(dl)) if (!/\t\d+$/m.test(dl[p].split('\n').slice(1).join('\n'))) delete dl[p];
  const discHead = ['Date', 'Event', 'Page Type', 'Source Type', 'Counts'];
  const discovery = {};
  for (let p = '2026-11-24'; p <= '2026-12-10'; p = day(p, 1)) discovery[p] = tsv(discHead, [1, 2, 3].map((k) => [day(p, -k), 'Impression', 'No page', 'App Store search', '10']));
  const optin = {}; // 少人数を伏せるので作られない
  const got = await m.collectWeek(fakeApi({ reports: { discovery, downloads: dl, optin } }), '1', '2026-W49', { today: '2026-12-13' });
  assert.equal(value(got, 'downloads_first').value, 5);
  assert.equal(value(got, 'downloads_first').note, '', 'Discovery が出ている日に DL のレポートが無いのは 0 件');
  assert.equal(value(got, 'impressions').value, 70);
  assert.equal(value(got, 'optin_downloaders'), undefined, 'Opt In は無くても 0 にしない（少人数を伏せている）');
  assert.ok(got.warnings.some((w) => w.startsWith('optin:')));
  // Discovery も無い日（Apple がその日を処理していない）は、今までどおり欠け
  const noDisc = Object.fromEntries(Object.entries(discovery).filter(([p]) => p !== '2026-12-03'));
  const gap = await m.collectWeek(fakeApi({ reports: { discovery: noDisc, downloads: dl } }), '1', '2026-W49', { today: '2026-12-13' });
  assert.match(value(gap, 'downloads_first').note, /^欠け（1日ぶんの確定したレポートが無い: 2026-12-01）/);
  // 作られる日の翌日までは待つ（まだ作っている途中かもしれない）
  const soon = await m.collectWeek(fakeApi({ reports: { discovery, downloads: dl } }), '1', '2026-W49', { today: '2026-12-08' });
  assert.match(value(soon, 'downloads_first').note, /^暫定/);
});

await test('形の違う本体は数えない（0 にしない）', async () => {
  for (const body of ['', '<html>Access Denied</html>', 'Day\tDownload Type\tCounts\n2026-11-28\tFirst-time Download\t4', tsv(dlHead, [['11/28/2026', 'First-time Download', 'x', 'JP', '4']])]) {
    const reports = { downloads: { ...dailyDownloads({}, '2026-11-24', '2026-12-02'), '2026-11-29': body } };
    const got = await m.collectWeek(fakeApi({ reports }), '1', '2026-W48', { today: '2026-12-10' });
    assert.equal(got.metrics.length, 0, body.slice(0, 20));
    assert.ok(got.warnings.some((w) => w.startsWith('downloads:') && w.includes('この種類は記録しない')), body.slice(0, 20));
  }
});

await test('利用の数字は週次レポートから。その週の物が無ければ行を作らない', async () => {
  const head = ['Date', 'Event', 'Download Type', 'Counts', 'Unique Devices'];
  const weekly = (monday, n) => tsv(head, [[monday, 'Install', 'First-time download', String(n), String(n)], [monday, 'Delete', '', '2', '2']]);
  const reports = { installs: { '2026-11-27': weekly('2026-11-16', 99), '2026-12-04': weekly('2026-11-23', 12) }, sessions: { '2026-11-27': tsv(['Date', 'Sessions', 'Total Session Duration'], [['2026-11-16', '50', '900']]) } };
  const got = await m.collectWeek(fakeApi({ reports }), '1', '2026-W48', { today: '2026-12-07' });
  assert.equal(value(got, 'installs_optin').value, 12);
  assert.equal(value(got, 'deletions_optin').value, 2);
  assert.equal(value(got, 'installs_optin').note, '');
  assert.ok(!value(got, 'sessions_optin'), '前の週の週次レポートを今週の数にしない');
  assert.ok(got.warnings.some((w) => w.startsWith('sessions:') && w.includes('週次レポートがまだ無い')));
  const monday = await m.collectWeek(fakeApi({ reports: { installs: { '2026-11-27': weekly('2026-11-16', 99) } } }), '1', '2026-W48', { today: '2026-11-30' });
  assert.ok(!value(monday, 'installs_optin'), '月曜の時点では先週の週次レポートはまだ無い');
});

await test('終わっていない週・依頼の無いアプリは読まずに止まる', async () => {
  await assert.rejects(() => m.collectWeek(fakeApi(), '1', '2026-W49', { today: '2026-12-06' }), /まだ終わっていない/);
  await assert.rejects(() => m.collectWeek(fakeApi({ requests: [] }), '1', '2026-W48', { today: '2026-12-06' }), /asc-setup/);
  const stopped = fakeApi({ requests: [{ id: 'r', attributes: { stoppedDueToInactivity: true } }] });
  await assert.rejects(() => m.collectWeek(stopped, '1', '2026-W48', { today: '2026-12-06' }), /止まっている/);
});

await test('asc-setup は裸の --confirm が無ければ書き込まない', async () => {
  const lines = [];
  const print = (s) => lines.push(s);
  const none = fakeApi({ requests: [] });
  for (const args of [[], ['--confirm=true'], ['--confirm', 'yes'], ['-confirm'], ['--Confirm'], ['confirm']]) {
    await m.main(['asc-setup', '--app', '1', ...args], { api: none, print });
    assert.equal(none.posts.length, 0, args.join(' '));
  }
  assert.match(lines.pop(), /--confirm/);
  await m.main(['asc-setup', '--app', '1', '--confirm'], { api: none, print });
  assert.equal(none.posts.length, 1);
  assert.equal(none.posts[0].method, 'POST');
  assert.equal(none.posts[0].opts.body.data.attributes.accessType, 'ONGOING');
  const has = fakeApi();
  await m.main(['asc-setup', '--app', '1', '--confirm'], { api: has, print });
  assert.equal(has.posts.length, 0, '依頼があれば作らない');
});

await test('asc-week --csv：暫定で出た内訳が確定で消えたら 0 で上書きする', async () => {
  const file = path.join(tmp, 'c', 'metrics.csv');
  const print = () => {};
  const early = { downloads: dailyDownloads({ '2026-11-28': 4 }, '2026-11-24', '2026-11-30', { '2026-11-29': [dlRow('2026-11-29', 2, 'Web referrer')] }) };
  await m.main(['asc-week', '--app', '1', '--week', '2026-W48', '--csv', file], { api: fakeApi({ reports: early }), today: '2026-11-30', print });
  assert.equal(m.latest(m.readMetrics(file)).get('2026-W48|downloads_first[source=web]').value, 2);
  const final = { downloads: dailyDownloads({ '2026-11-28': 4 }, '2026-11-24', '2026-12-02') }; // Apple が 11-29 のぶんを取り消した
  await m.main(['asc-week', '--app', '1', '--week', '2026-W48', '--csv', file], { api: fakeApi({ reports: final }), today: '2026-12-07', print });
  const now = m.latest(m.readMetrics(file));
  assert.equal(now.get('2026-W48|downloads_first').value, 4);
  assert.equal(now.get('2026-W48|downloads_first').note, '');
  assert.equal(now.get('2026-W48|downloads_first[source=web]').value, 0);
  assert.equal(now.get('2026-W48|downloads_first[source=web]').note, '');
});

await test('asc-week --csv：国の内訳は全部出す（順位が入れ替わっただけの国を 0 にしない）', async () => {
  const file = path.join(tmp, 'd', 'metrics.csv');
  const print = () => {};
  const rows = (map) => Object.entries(map).map(([t, n]) => ['2026-11-28', 'First-time Download', 'App Store search', t, String(n)]);
  const blank = dailyDownloads({}, '2026-11-24', '2026-12-02');
  const first = { downloads: { ...dailyDownloads({}, '2026-11-24', '2026-11-29'), '2026-11-29': tsv(dlHead, rows({ JP: 9, MN: 8, US: 7, KR: 6, DE: 5 })) } };
  await m.main(['asc-week', '--app', '1', '--week', '2026-W48', '--csv', file], { api: fakeApi({ reports: first }), today: '2026-11-30', print });
  const second = { downloads: { ...blank, '2026-11-30': tsv(dlHead, rows({ JP: 9, MN: 8, US: 7, KR: 6, DE: 5, FR: 6 })) } };
  await m.main(['asc-week', '--app', '1', '--week', '2026-W48', '--csv', file], { api: fakeApi({ reports: second }), today: '2026-12-07', print });
  const now = m.latest(m.readMetrics(file));
  assert.equal(now.get('2026-W48|downloads_first').value, 41);
  assert.equal(now.get('2026-W48|downloads_first[territory=DE]').value, 5);
  assert.equal(now.get('2026-W48|downloads_first[territory=FR]').value, 6);
});

await test('asc-week --csv：確定した値（画面から足した値も）を、欠けた読みで上書きしない', async () => {
  const lines = [];
  const print = (s) => lines.push(s);
  const lossy = { downloads: dailyDownloads(TEN, '2026-11-28', '2026-12-05') }; // 週の前半のレポートが無い
  // 欠けた週に、ASC の画面の値を足す → 翌週の読み直しで戻らない
  const a = path.join(tmp, 'e', 'metrics.csv');
  await m.main(['asc-week', '--app', '1', '--week', '2026-W48', '--csv', a], { api: fakeApi({ reports: lossy }), today: '2026-12-07', print });
  assert.match(m.latest(m.readMetrics(a)).get('2026-W48|downloads_first').note, /^欠け/);
  await m.main(['add', '--csv', a, '--week', '2026-W48', '--metric', 'downloads_first', '--value', '70', '--source', 'asc-ui', '--note', 'ASC の画面'], { today: '2026-12-07', print });
  await m.main(['asc-week', '--app', '1', '--week', '2026-W48', '--csv', a], { api: fakeApi({ reports: lossy }), today: '2026-12-14', print });
  assert.equal(m.latest(m.readMetrics(a)).get('2026-W48|downloads_first').value, 70);
  assert.equal(m.latest(m.readMetrics(a)).get('2026-W48|downloads_first').source, 'asc-ui');
  assert.match(lines.pop(), /確定した値が既にあるので足していない/);
  // 確定していた週を、レポートが消えたあとに読み直す → 確定の値が残る
  const b = path.join(tmp, 'f', 'metrics.csv');
  await m.main(['asc-week', '--app', '1', '--week', '2026-W48', '--csv', b], { api: fakeApi({ reports: { downloads: dailyDownloads(TEN, '2026-11-20', '2026-12-05') } }), today: '2026-12-07', print });
  await m.main(['asc-week', '--app', '1', '--week', '2026-W48', '--csv', b], { api: fakeApi({ reports: lossy }), today: '2027-01-04', print });
  assert.equal(m.latest(m.readMetrics(b)).get('2026-W48|downloads_first').value, 70);
  assert.equal(m.latest(m.readMetrics(b)).get('2026-W48|downloads_first').note, '');
});

const rowsOf = (metric, values, lastWeek = 48, notes = {}) => values.map((v, i) => (v === null ? null : { week: `2026-W${lastWeek - values.length + 1 + i}`, metric, value: v, source: 'asc-api', read_on: '2026-12-01', note: notes[i] || '' })).filter(Boolean);

await test('trend：1件ずつ起きる数は2週でも比べ、まとまって動く数は3週たまるまで判定しない', () => {
  const table = m.trend([...rowsOf('downloads_first', [40, 70]), ...rowsOf('impressions', [2000, 2600]), ...rowsOf('proceeds_usd', [0, 2.09]), ...rowsOf('page_views', [100, 20])]);
  assert.match(table, /\| downloads_first \| 40 \| 70 \| \+30（増えた。2週だけの比べ）/);
  assert.match(table, /\| impressions \| 2000 \| 2600 \| \+600（まだ判定しない。前の週が3つたまってから）/);
  assert.match(table, /\| proceeds_usd \| 0 \| 2\.09 \| \+2\.09（まだ判定しない/);
  assert.match(table, /ページ→初回DL.*70\/20（分母が30未満 — 率は出さない）/);
  assert.equal(m.trend([]), '数字がまだ無い');
});

await test('trend：前の週が揃えば、そのばらつきで判定する。暫定と欠けに印', () => {
  const table = m.trend([
    ...rowsOf('downloads_first', [38, 41, 44, 40, 43], 48, { 4: '暫定（…）' }),
    ...rowsOf('impressions', [2000, 2100, 1900, 2050, 2250]),
    ...rowsOf('sns_views', [2000, 2100, 1900, 2050, 2600]),
    ...rowsOf('web_visitors', [50, 52, 49, 51, 20], 48, { 4: '欠け（2日ぶんのレポートが無い: …）' }),
  ]);
  assert.match(table, /\| downloads_first \|.*43\* \| \+3（誤差の範囲。前4週の平均 40\.8 とばらつきから）/);
  assert.match(table, /\| impressions \|.*\+200（誤差の範囲。前4週の平均 2012\.5/);
  assert.match(table, /\| sns_views \|.*\+550（増えた。前4週の平均 2012\.5/);
  assert.match(table, /\| web_visitors \|.*20\? \| -31（欠けた日があるので比べない）/);
  assert.match(table, /`\*` は暫定/);
  assert.match(table, /`\?` は欠け/);
});

await test('trend：抜けた週は空の列にし、隣の列を前週として比べない。返金で負の週があっても落ちない', () => {
  const gap = m.trend(rowsOf('downloads_first', [40, null, 70]));
  assert.match(gap, /\| 指標 \| 2026-W46 \| 2026-W47 \| 2026-W48 \| 前週比 \|/);
  assert.match(gap, /\| downloads_first \| 40 \|  \| 70 \| — \|/);
  const refund = m.trend(rowsOf('purchases', [2, -1]));
  assert.match(refund, /\| purchases \| 2 \| -1 \| -3（まだ判定しない/);
  const yearEnd = m.trend([{ week: '2026-W53', metric: 'signups', value: 3, source: 'supabase', read_on: '2027-01-11', note: '' }, { week: '2027-W01', metric: 'signups', value: 4, source: 'supabase', read_on: '2027-01-11', note: '' }]);
  assert.match(yearEnd, /\| signups \| 3 \| 4 \| \+1（誤差の範囲。2週だけの比べ）/);
});

await test('アプリ内の回数：その週に初めて開いた人の行にし、無い出来事は 0、まだ増えうる週は暫定', () => {
  const list = [
    { app: 'zaza', event: 'first_open', cohort_week: '2026-11-30', n: 12 },
    { app: 'zaza', event: 'first_success', cohort_week: '2026-11-30', n: 7 },
    { app: 'zaza', event: 'first_open', cohort_week: '2026-12-07', n: 4 },
    { app: 'kintore', event: 'first_open', cohort_week: '2026-12-07', n: 99 },
    { app: 'zaza', event: 'lesson_done', cohort_week: '2026-12-07', n: 5 },
  ];
  const rows = m.eventRows(list, 'zaza', '2026-12-15');
  const get = (w, k) => rows.find((r) => r.week === w && r.metric === k);
  assert.equal(get('2026-W49', 'first_open').value, 12);
  assert.equal(get('2026-W49', 'first_open').note, 'その週に初めて開いた人');
  assert.equal(get('2026-W49', 'first_success').note, 'その週に初めて開いた人', '週の終わりから 7 日たてば確定');
  assert.equal(get('2026-W49', 'returned_d7').value, 0, '開いた人がいて行が無い出来事は、測って 0');
  assert.match(get('2026-W49', 'returned_d7').note, /^暫定（2026-12-20 まで/, '7〜13 日目が入りきるまでは増えうる');
  assert.equal(get('2026-W50', 'first_success').value, 0);
  assert.match(get('2026-W50', 'first_success').note, /^暫定/);
  assert.equal(rows.filter((r) => r.metric === 'lesson_done').length, 0, '知らない出来事は入れない');
  assert.equal(rows.length, 6, 'ほかのアプリの行は入れない');
  rows.forEach(m.validateRow);
  assert.throws(() => m.eventRows([{ app: 'zaza', event: 'first_open', cohort_week: '2026-12-07', n: 'x' }], 'zaza', '2026-12-15'), /数でない/);
});

await test('weekly：5 アプリを 1 つの表に。未公開は「未公開」、公開中は ASC の数と前週比、--write で各 repo に足す', async () => {
  const root = fs.mkdtempSync(path.join(tmp, 'root-'));
  fs.mkdirSync(path.join(root, 'Zaza-Lab-Mobile')); // 名前の大小は問わない
  fs.mkdirSync(path.join(root, 'type-mon-app'));
  const discHead = ['Date', 'Event', 'Page Type', 'Source Type', 'Counts'];
  const discovery = {};
  for (let p = '2026-11-24'; p <= '2026-12-19'; p = day(p, 1)) discovery[p] = tsv(discHead, [1, 2, 3].map((k) => [day(p, -k), 'Impression', 'No page', 'App Store search', '10']));
  const downloads = dailyDownloads({ '2026-12-02': 3, '2026-12-09': 6 }, '2026-11-24', '2026-12-19');
  for (const p of Object.keys(downloads)) if (!/\t\d+$/m.test(downloads[p].split('\n').slice(1).join('\n'))) delete downloads[p];
  const base = fakeApi({ reports: { discovery, downloads } });
  const api = {
    ...base,
    async getAll(p) {
      const v = /\/v1\/apps\/(\d+)\/appStoreVersions/.exec(p);
      if (v) return [{ attributes: { versionString: '1.0', appVersionState: v[1] === '6838604757' ? 'READY_FOR_DISTRIBUTION' : 'PREPARE_FOR_SUBMISSION' } }];
      return base.getAll(p);
    },
  };
  const events = [
    { app: 'zaza', event: 'first_open', cohort_week: '2026-12-07', n: 40 },
    { app: 'zaza', event: 'first_success', cohort_week: '2026-12-07', n: 22 },
    { app: 'zaza', event: 'first_open', cohort_week: '2026-11-23', n: 10 },
    { app: 'zaza', event: 'returned_d7', cohort_week: '2026-11-23', n: 3 },
  ];
  const text = await m.weekly(api, { week: '2026-W50', root, today: '2026-12-20', events });
  assert.match(text, /\| TypeMon \| 70 \| 0 \| 6・前週比 \+3（誤差の範囲。2週だけの比べ） \| — \|/);
  assert.match(text, /\| Zaza \| 未公開 \| \| \| \| 40 → 55\.0%（22\/40）\* \| 2026-W48 の人: 3\/10 \|/, '分母が 30 未満は数だけ');
  assert.match(text, /\| Futari \| 未公開 \| \| \| \| — \| — \|/);
  assert.match(text, /Futari: repo（futari）が .* に無い/);
  assert.equal(fs.existsSync(path.join(root, 'type-mon-app', 'docs', 'marketing', 'metrics.csv')), false, '--write なしでは書かない');
  await m.weekly(api, { week: '2026-W50', root, today: '2026-12-20', events, write: true });
  const tm = m.latest(m.readMetrics(path.join(root, 'type-mon-app', 'docs', 'marketing', 'metrics.csv')));
  assert.equal(tm.get('2026-W50|downloads_first').value, 6);
  assert.equal(tm.get('2026-W49|downloads_first').value, 3, '前の週も読み直して足す');
  const zz = m.latest(m.readMetrics(path.join(root, 'Zaza-Lab-Mobile', 'docs', 'marketing', 'metrics.csv')));
  assert.equal(zz.get('2026-W50|first_success').value, 22);
  assert.equal(zz.get('2026-W50|returned_d7').value, 0);
  const again = await m.weekly(api, { week: '2026-W50', root, today: '2026-12-20', events, write: true });
  assert.match(again, /TypeMon 2026-W50: 0 行を/, '同じ読みは二重に足さない');
});

fs.rmSync(tmp, { recursive: true, force: true });
console.log(`\nRESULT pass=${passed} fail=${process.exitCode ? 'some' : 0}`);
