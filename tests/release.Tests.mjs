// tools/release.mjs の確認。network は使わない（fetch を差し替える）。
//   node tests/release.Tests.mjs
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
process.env.ASC_KEY_ID = 'TESTKEY123';
process.env.ASC_ISSUER_ID = '00000000-0000-0000-0000-000000000000';
process.env.ASC_KEY_P8 = privateKey.export({ type: 'pkcs8', format: 'pem' });

const rel = await import(pathToFileURL(path.join(root, 'tools', 'release.mjs')).href);
const realFetch = globalThis.fetch;
let passed = 0;
let failed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`[PASS] ${name}`);
  } catch (e) {
    failed += 1;
    console.log(`[FAIL] ${name}\n       ${e.message}`);
    process.exitCode = 1;
  } finally {
    globalThis.fetch = realFetch;
  }
}
const levels = (field, text, ctx) => rel.checkText(field, text, ctx).map((f) => f.level);
const has = (list, re) => list.some((s) => re.test(s));

/** 提出できる状態の snapshot。各 test はここから1か所だけ壊す。 */
function good() {
  return {
    app: { id: '1', name: 'Demo: Notes', bundleId: 'com.example.demo', primaryLocale: 'en-GB', contentRightsDeclaration: 'DOES_NOT_USE_THIRD_PARTY_CONTENT' },
    hasReleased: false,
    version: {
      id: 'v1',
      versionString: '1.0',
      state: 'PREPARE_FOR_SUBMISSION',
      copyright: '2026 Example',
      releaseType: 'MANUAL',
      attachedBuild: '8',
      localizations: [
        {
          id: 'vl-en',
          locale: 'en-GB',
          description: 'A small notes app.',
          keywords: 'memo,journal,diary',
          promotionalText: '',
          whatsNew: null,
          supportUrl: 'https://example.com/support',
          marketingUrl: null,
          screenshots: [{ type: 'APP_IPHONE_61', count: 6, sizes: ['1206x2622'], failed: 0 }],
        },
      ],
      review: { id: 'r1', hasContact: true, notes: 'No login. Open the app and tap +.', demoAccountRequired: false, hasDemoAccount: false },
    },
    info: {
      id: 'i1',
      state: 'PREPARE_FOR_SUBMISSION',
      ageRating: 'FOUR_PLUS',
      primaryCategory: 'PRODUCTIVITY',
      localizations: [{ id: 'il-en', locale: 'en-GB', name: 'Demo: Notes', subtitle: 'Write it down', privacyPolicyUrl: 'https://example.com/privacy' }],
    },
    builds: [{ number: '8', version: '1.0.0', uploaded: '2026-11-28T00:00:00Z', processingState: 'VALID', expired: false, usesNonExemptEncryption: false }],
    availability: { total: 175, available: 148, eu: 0 },
    hasPrice: true,
    purchases: [],
    submission: null,
  };
}

await test('そろった版は「止める」が0', () => {
  const r = rel.evaluate(good());
  assert.deepEqual(r.stop, []);
  assert.deepEqual(r.warn, []);
  assert.ok(r.manual.length >= 4, 'API で読めない項目を必ず並べる');
});

await test('絵文字・矢印・星は止める。通った記号（• « »）は止めない', () => {
  assert.deepEqual(levels('description', 'sain → сайн'), ['stop']);
  assert.deepEqual(levels('promotional_text', 'New ★ themes'), ['stop']);
  assert.deepEqual(levels('subtitle', 'Type 😀 fast'), ['stop']);
  assert.deepEqual(levels('description', '• «сайн» と打てる'), []);
  assert.deepEqual(levels('description', '■ 特長'), ['stop'], '2026-12-10 に弾かれた');
  assert.deepEqual(levels('description', '◆ 特長'), ['warn'], '確かめていない記号は注意');
  for (const ch of ['⟶', '⤴', '￫', '⌚', '⏰', '▶', '⭐']) assert.deepEqual(levels('description', `a ${ch} b`), ['stop'], ch);
  assert.deepEqual(levels('copyright', '2026 Example © ®'), []);
  assert.deepEqual(levels('copyright', '2026 ★ Example'), ['stop'], '著作権も文字を見る');
});

await test('長さ：字で数える欄と byte で数える欄', () => {
  assert.deepEqual(levels('subtitle', 'あ'.repeat(30)), []);
  assert.deepEqual(levels('subtitle', 'あ'.repeat(31)), ['stop']);
  assert.deepEqual(levels('name', 'A'), ['stop'], '名前は2字以上');
  assert.deepEqual(levels('keywords', 'a'.repeat(100)), []);
  assert.deepEqual(levels('keywords', 'a'.repeat(101)), ['stop']);
  assert.deepEqual(levels('keywords', 'あ'.repeat(96)), [], 'キーワードは字数（96字・288 bytes が通る）');
  assert.deepEqual(levels('review_notes', 'あ'.repeat(1333)), []);
  assert.deepEqual(levels('review_notes', 'あ'.repeat(1334)), ['stop'], '審査メモは 4000 bytes');
  assert.throws(() => rel.checkText('nope', 'x'), /知らない欄/);
});

await test('キーワード：全角の区切りは止め、むだは注意', () => {
  assert.deepEqual(levels('keywords', 'モンゴル、キリル'), ['stop']);
  assert.deepEqual(levels('keywords', 'memo, journal'), ['warn']);
  assert.deepEqual(levels('keywords', 'memo,memo'), ['warn']);
  assert.deepEqual(levels('keywords', 'memo,,diary'), ['warn']);
  assert.deepEqual(levels('keywords', 'notes,diary', { name: 'Demo: Notes' }), ['warn'], '名前にある語のくり返し');
});

await test('価格の語は名前・サブタイトル・キーワードで注意、説明文ではよい', () => {
  assert.deepEqual(levels('keywords', 'モンゴル語,無料'), ['warn']);
  assert.deepEqual(levels('subtitle', 'Free Mongolian keyboard'), ['warn']);
  assert.deepEqual(levels('description', '無料。フルアクセス不要。'), []);
});

await test('URL は https の完全な形だけ', () => {
  assert.deepEqual(levels('support_url', 'https://example.com/support'), []);
  assert.deepEqual(levels('privacy_url', 'http://example.com'), ['stop']);
  assert.deepEqual(levels('support_url', 'https://example.com/a b'), ['stop']);
});

await test('版と build が合わなければ止める（1.0 と 1.0.0 は同じ）', () => {
  assert.ok(rel.sameVersion('1.0', '1.0.0'));
  assert.ok(!rel.sameVersion('1.0', '0.1.0'));
  assert.ok(!rel.sameVersion('1.0', null));
  const attached = good();
  attached.builds[0].version = '0.1.0';
  assert.ok(has(rel.evaluate(attached).stop, /版が合わない/));
  const loose = good();
  loose.version.attachedBuild = null;
  loose.builds[0].version = '0.1.0';
  const r = rel.evaluate(loose);
  assert.ok(has(r.stop, /build が付いていない/));
  assert.ok(has(r.stop, /版が合わない.*0\.1\.0/));
});

await test('build が無い・期限切れ・暗号化が未回答なら止める', () => {
  const none = good();
  none.builds = [];
  none.version.attachedBuild = null;
  assert.ok(has(rel.evaluate(none).stop, /1つも上がっていない/));
  const expired = good();
  expired.builds[0].expired = true;
  assert.ok(has(rel.evaluate(expired).stop, /使える build が無い/));
  const crypto = good();
  crypto.builds[0].usesNonExemptEncryption = null;
  assert.ok(has(rel.evaluate(crypto).stop, /暗号化/));
});

await test('申告・配信国・価格・著作権・カテゴリの未設定は止める', () => {
  const s = good();
  s.info.ageRating = null;
  s.info.primaryCategory = null;
  s.app.contentRightsDeclaration = null;
  s.availability = null;
  s.hasPrice = false;
  s.version.copyright = null;
  const { stop } = rel.evaluate(s);
  for (const re of [/年齢区分/, /カテゴリ/, /配信権/, /配信国/, /価格/, /著作権/]) assert.ok(has(stop, re), String(re));
});

await test('EU が配信対象なら止める', () => {
  const s = good();
  s.availability.eu = 3;
  assert.ok(has(rel.evaluate(s).stop, /EU 27か国のうち 3 か国/));
  assert.equal(rel.EU.size, 27);
});

await test('空の欄と入っている文の違反を言語つきで出す', () => {
  const s = good();
  s.version.localizations[0].description = '';
  s.version.localizations[0].keywords = 'memo、diary';
  s.info.localizations[0].subtitle = null;
  const r = rel.evaluate(s);
  assert.ok(has(r.stop, /\[en-GB\] description が空/));
  assert.ok(has(r.stop, /\[en-GB\] keywords: 区切りが全角/));
  assert.ok(has(r.warn, /\[en-GB\] subtitle が空/));
});

await test('新機能の文は、公開済みの版があるときだけ必須', () => {
  const first = good();
  assert.ok(!has(rel.evaluate(first).stop, /release_notes/));
  const update = good();
  update.hasReleased = true;
  assert.ok(has(rel.evaluate(update).stop, /release_notes が空/));
});

await test('スクリーンショット：主言語に無ければ止め、他の言語は注意、処理失敗は止める', () => {
  const s = good();
  s.version.localizations.push({ ...s.version.localizations[0], id: 'vl-ja', locale: 'ja', screenshots: [] });
  s.info.localizations.push({ ...s.info.localizations[0], id: 'il-ja', locale: 'ja' });
  assert.ok(has(rel.evaluate(s).warn, /\[ja\] スクリーンショットが無い/));
  s.version.localizations[0].screenshots = [];
  assert.ok(has(rel.evaluate(s).stop, /\[en-GB\] スクリーンショットが無い/));
  const failed = good();
  failed.version.localizations[0].screenshots[0].failed = 2;
  assert.ok(has(rel.evaluate(failed).stop, /2 枚が処理に失敗/));
});

await test('開けない URL は止め、届かないだけなら注意', () => {
  const dead = rel.evaluate(good(), { urls: { 'https://example.com/privacy': { ok: false, status: 404 } } });
  assert.ok(has(dead.stop, /privacy_url が開けない.*404/));
  const blocked = rel.evaluate(good(), { urls: { 'https://example.com/support': { ok: null, status: 'network' } } });
  assert.deepEqual(blocked.stop, []);
  assert.ok(has(blocked.warn, /support_url を確かめられなかった/));
});

await test('審査の情報：連絡先・審査用アカウントが欠ければ止め、メモが空なら注意', () => {
  const none = good();
  none.version.review = null;
  assert.ok(has(rel.evaluate(none).stop, /App Review に関する情報/));
  const s = good();
  s.version.review = { id: 'r1', hasContact: false, notes: '', demoAccountRequired: true, hasDemoAccount: false };
  const r = rel.evaluate(s);
  assert.ok(has(r.stop, /連絡先/));
  assert.ok(has(r.stop, /審査用アカウント/));
  assert.ok(has(r.warn, /審査メモが空/));
});

await test('審査中の版は「入れない」と注意し、未承認の課金も出す', () => {
  const s = good();
  s.version.state = 'WAITING_FOR_REVIEW';
  s.purchases = [{ productId: 'demo.plus', kind: 'NON_CONSUMABLE', state: 'MISSING_METADATA' }];
  const r = rel.evaluate(s);
  assert.ok(has(r.warn, /審査待ち/));
  assert.ok(has(r.warn, /demo\.plus/));
});

await test('版が無ければ、それだけを止める理由にする', () => {
  const s = good();
  s.version = null;
  assert.deepEqual(rel.evaluate(s).stop.length, 1);
});

await test('plan：差分だけを出し、空のファイルは触らず、違反を場所つきで出す', () => {
  const local = {
    '': { copyright: '2026 Example', review_notes: '' },
    'en-GB': { description: 'A small notes app.', keywords: 'memo,journal,diary,todo', subtitle: 'Write it → down' },
    ja: { name: 'デモ: メモ', description: 'メモのアプリ。' },
  };
  const p = rel.plan(good(), local);
  assert.deepEqual(p.changes.map((c) => c.where).sort(), ['en-GB/keywords', 'en-GB/subtitle', 'ja/description', 'ja/name']);
  assert.deepEqual(p.skipped, ['review_notes']);
  assert.ok(p.changes.find((c) => c.where === 'ja/name').newLocale);
  assert.ok(!p.changes.find((c) => c.where === 'en-GB/keywords').newLocale);
  assert.deepEqual(p.problems.map((x) => [x.level, x.where]), [['stop', 'en-GB/subtitle']]);
  const c = rel.plan(good(), { '': { copyright: '2026 → Example' } });
  assert.deepEqual(c.problems.map((x) => [x.level, x.where]), [['stop', 'copyright']]);
});

await test('readDir：言語のフォルダと共通の2ファイルだけ読み、他は unknown', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'release-test-'));
  fs.mkdirSync(path.join(dir, 'ja'));
  fs.writeFileSync(path.join(dir, 'ja', 'subtitle.txt'), 'ひとこと\r\n\n');
  fs.writeFileSync(path.join(dir, 'ja', 'memo.md'), 'x');
  fs.writeFileSync(path.join(dir, 'copyright.txt'), '2026 Example\n');
  fs.writeFileSync(path.join(dir, 'README.txt'), 'x');
  fs.writeFileSync(path.join(dir, 'ja', 'constructor.txt'), 'x');
  for (const odd of ['__proto__', '.git', 'screenshots']) {
    fs.mkdirSync(path.join(dir, odd));
    fs.writeFileSync(path.join(dir, odd, 'description.txt'), 'x');
  }
  const { texts, unknown } = rel.readDir(dir);
  assert.deepEqual(texts, { ja: { subtitle: 'ひとこと' }, '': { copyright: '2026 Example' } });
  assert.deepEqual(unknown.sort(), ['.git/', 'README.txt', '__proto__/', 'ja/constructor.txt', 'ja/memo.md', 'screenshots/']);
  assert.equal({}.description, undefined, 'Object.prototype を汚さない');
  fs.rmSync(dir, { recursive: true });
});

/** fetch を差し替え、ASC への request を全部記録する。 */
function recordFetch(reply = () => ({ data: [] })) {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    const u = new URL(url);
    const call = { method: init.method ?? 'GET', path: u.pathname, body: init.body ? JSON.parse(init.body) : null };
    calls.push(call);
    return new Response(JSON.stringify(reply(call)), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  return calls;
}

await test('apply：審査中・公開中の版には1回も request を出さない', async () => {
  for (const state of ['WAITING_FOR_REVIEW', 'IN_REVIEW', 'READY_FOR_REVIEW', 'PENDING_DEVELOPER_RELEASE', 'READY_FOR_SALE', 'READY_FOR_DISTRIBUTION']) {
    const calls = recordFetch();
    const s = good();
    s.version.state = state;
    await assert.rejects(rel.apply(s, [{ locale: 'en-GB', field: 'description', after: 'x' }]), /入れない/, state);
    assert.equal(calls.length, 0, state);
  }
});

await test('apply：App 情報が下書きでなければ、名前・サブタイトル・プライバシーの URL を入れない', async () => {
  for (const state of ['READY_FOR_DISTRIBUTION', 'READY_FOR_SALE', 'WAITING_FOR_REVIEW', undefined]) {
    const calls = recordFetch();
    const s = good();
    s.info.state = state;
    await assert.rejects(rel.apply(s, [{ locale: 'en-GB', field: 'description', after: 'x' }, { locale: 'en-GB', field: 'name', after: 'New name' }]), /App 情報/, String(state));
    assert.equal(calls.length, 0, `${state}: 版の欄も含めて何も送らない`);
  }
  const calls = recordFetch();
  const s = good();
  s.info = null;
  await assert.rejects(rel.apply(s, [{ locale: 'en-GB', field: 'privacy_url', after: 'https://example.com/p' }]), /App 情報/);
  assert.equal(calls.length, 0);
});

await test('apply：知らない欄・置き場の違う欄は、何も送らずに断る', async () => {
  for (const change of [
    { locale: 'en-GB', field: 'constructor', after: 'x' },
    { locale: 'en-GB', field: 'contentRightsDeclaration', after: 'x' },
    { locale: 'en-GB', field: 'copyright', after: 'x' },
    { locale: '', field: 'description', after: 'x' },
    { locale: undefined, field: 'description', after: 'x' },
    { locale: null, field: 'description', after: 'x' },
  ]) {
    const calls = recordFetch();
    await assert.rejects(rel.apply(good(), [{ locale: 'en-GB', field: 'description', after: 'ok' }, change]), /入れられない欄/, change.field);
    assert.equal(calls.length, 0, change.field);
  }
});

await test('apply：下書きの版には、欄に合う resource へだけ書く', async () => {
  const calls = recordFetch();
  const s = good();
  await rel.apply(s, [
    { locale: '', field: 'copyright', after: '2027 Example' },
    { locale: '', field: 'review_notes', after: 'Tap +.' },
    { locale: 'en-GB', field: 'description', after: 'New text' },
    { locale: 'en-GB', field: 'release_notes', after: 'Fixes' },
    { locale: 'en-GB', field: 'subtitle', after: 'Short' },
    { locale: 'en-GB', field: 'privacy_url', after: 'https://example.com/p' },
  ]);
  assert.deepEqual(
    calls.map((c) => `${c.method} ${c.path}`),
    ['PATCH /v1/appStoreVersions/v1', 'PATCH /v1/appStoreReviewDetails/r1', 'PATCH /v1/appStoreVersionLocalizations/vl-en', 'PATCH /v1/appInfoLocalizations/il-en'],
  );
  assert.deepEqual(calls[0].body.data.attributes, { copyright: '2027 Example' });
  assert.deepEqual(calls[1].body.data.attributes, { notes: 'Tap +.' }, '連絡先や審査用アカウントには触らない');
  assert.deepEqual(calls[2].body.data.attributes, { description: 'New text', whatsNew: 'Fixes' });
  assert.deepEqual(calls[3].body.data.attributes, { subtitle: 'Short', privacyPolicyUrl: 'https://example.com/p' });
});

await test('apply：言語を足すときは版の言語を作り、ASC が作った App 情報の言語を直す', async () => {
  const calls = recordFetch((c) => (c.method === 'GET' ? { data: [{ id: 'il-ja', attributes: { locale: 'ja' } }] } : { data: {} }));
  const changes = [
    { locale: 'ja', field: 'description', after: 'メモのアプリ。' },
    { locale: 'ja', field: 'name', after: 'デモ: メモ' },
  ];
  await assert.rejects(rel.apply(good(), changes), /--add-locale/, '言語は明示したときだけ足す');
  await assert.rejects(rel.apply(good(), [{ locale: '../x', field: 'description', after: 'x' }], { addLocales: true }), /言語の形でない/);
  assert.equal(calls.length, 0);
  await rel.apply(good(), changes, { addLocales: true });
  assert.deepEqual(
    calls.map((c) => `${c.method} ${c.path}`),
    ['POST /v1/appStoreVersionLocalizations', 'GET /v1/appInfos/i1/appInfoLocalizations', 'PATCH /v1/appInfoLocalizations/il-ja'],
  );
  assert.deepEqual(calls[0].body.data.attributes, { locale: 'ja', description: 'メモのアプリ。' });
  assert.equal(calls[0].body.data.relationships.appStoreVersion.data.id, 'v1');
});

await test('道具は提出・公開・価格・配信国・申告の resource を書かない', () => {
  const src = fs.readFileSync(path.join(root, 'tools', 'release.mjs'), 'utf8');
  const written = [...src.matchAll(/(?:patch|create)\(\s*'([A-Za-z]+)'/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(written)].sort(), ['appInfoLocalizations', 'appStoreReviewDetails', 'appStoreVersionLocalizations', 'appStoreVersions']);
  const writes = [...src.matchAll(/request\(\s*'(POST|PATCH|PUT|DELETE)'/g)].map((m) => m[1]);
  assert.deepEqual(writes, ['PATCH', 'POST'], '書き込みは patch() と create() の2か所だけ');
  assert.ok(!/'DELETE'/.test(src), '消す request は無い');
});

await test('CLI：check は違反で exit 1、知らない命令で exit 2', () => {
  const tool = path.join(root, 'tools', 'release.mjs');
  const bad = spawnSync(process.execPath, [tool, 'check', 'subtitle', '-'], { input: 'モンゴル語 → キリル', encoding: 'utf8' });
  assert.equal(bad.status, 1);
  assert.match(bad.stdout, /止める: ASC が弾く文字/);
  const ok = spawnSync(process.execPath, [tool, 'check', 'subtitle', '-'], { input: 'モンゴル語キーボード\n', encoding: 'utf8' });
  assert.equal(ok.status, 0);
  assert.match(ok.stdout, /問題なし/);
  assert.equal(spawnSync(process.execPath, [tool, 'submit'], { encoding: 'utf8' }).status, 2);
});

console.log(`\nRESULT pass=${passed} fail=${failed}`);
