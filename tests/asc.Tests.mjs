// tools/asc.mjs の確認。network は使わない（fetch を差し替える）。
//   node tests/asc.Tests.mjs
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
const pem = privateKey.export({ type: 'pkcs8', format: 'pem' });
const oneLine = pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');

process.env.ASC_KEY_ID = 'TESTKEY123';
process.env.ASC_ISSUER_ID = '00000000-0000-0000-0000-000000000000';
process.env.ASC_KEY_P8 = oneLine;

const asc = await import(pathToFileURL(path.join(root, 'tools', 'asc.mjs')).href);
const realFetch = globalThis.fetch;
let passed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`[PASS] ${name}`);
  } catch (e) {
    console.log(`[FAIL] ${name}\n       ${e.message}`);
    process.exitCode = 1;
  } finally {
    globalThis.fetch = realFetch;
  }
}
const json = (status, body) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

await test('base64 1行の鍵を PEM に包み直す', () => {
  assert.equal(asc.toPem(oneLine).trim(), pem.trim());
  assert.equal(asc.toPem(pem).trim(), pem.trim());
  assert.equal(asc.toPem(pem.trim().replace(/\n/g, '\\n')).trim(), pem.trim());
  assert.throws(() => asc.toPem(''), /空/);
});

await test('token は ES256 で署名され、公開鍵で検証できる', () => {
  const jwt = asc.token();
  const [h, b, s] = jwt.split('.');
  const head = JSON.parse(Buffer.from(h, 'base64url'));
  const body = JSON.parse(Buffer.from(b, 'base64url'));
  assert.deepEqual(head, { alg: 'ES256', kid: 'TESTKEY123', typ: 'JWT' });
  assert.equal(body.iss, process.env.ASC_ISSUER_ID);
  assert.equal(body.aud, 'appstoreconnect-v1');
  assert.ok(body.exp - body.iat <= 20 * 60, '期限は20分以内');
  const ok = crypto.verify(
    'sha256',
    Buffer.from(`${h}.${b}`),
    { key: publicKey, dsaEncoding: 'ieee-p1363' },
    Buffer.from(s, 'base64url'),
  );
  assert.ok(ok, '署名が合う');
});

await test('ASC 以外の URL には token を送らない', async () => {
  let called = false;
  globalThis.fetch = async () => {
    called = true;
    return json(200, {});
  };
  await assert.rejects(() => asc.request('GET', 'https://example.com/v1/apps'), /ASC 以外/);
  await assert.rejects(() => asc.request('GET', 'https://api.appstoreconnect.apple.com.evil.test/v1/apps'), /ASC 以外/);
  assert.equal(called, false);
});

await test('エラーは Apple の説明を付け、token を含めない', async () => {
  let auth = '';
  globalThis.fetch = async (_url, init) => {
    auth = init.headers.Authorization;
    return json(403, { errors: [{ code: 'FORBIDDEN_ERROR', title: 'x', detail: 'This key cannot do that.' }] });
  };
  const err = await asc.get('/v1/apps').catch((e) => e);
  assert.match(err.message, /403 FORBIDDEN_ERROR: This key cannot do that\./);
  assert.equal(err.status, 403);
  assert.ok(auth.startsWith('Bearer '));
  assert.ok(!err.message.includes(auth.slice(7)), 'token が message に出ていない');
});

await test('getAll は links.next をたどり、終わらなければ止まる', async () => {
  const pages = {
    'https://api.appstoreconnect.apple.com/v1/x': { data: [{ id: 'a' }], links: { next: 'https://api.appstoreconnect.apple.com/v1/x?cursor=2' } },
    'https://api.appstoreconnect.apple.com/v1/x?cursor=2': { data: [{ id: 'b' }], links: {} },
  };
  globalThis.fetch = async (url) => json(200, pages[url]);
  assert.deepEqual((await asc.getAll('/v1/x')).map((d) => d.id), ['a', 'b']);
  globalThis.fetch = async () => json(200, { data: [{ id: 'z' }], links: { next: 'https://api.appstoreconnect.apple.com/v1/x' } });
  await assert.rejects(() => asc.getAll('/v1/x', { maxPages: 3 }), /終わらなかった/);
});

await test('gzip のレポートを展開する（request と download）', async () => {
  const tsv = 'Date\tCounts\n2026-11-23\t5\n';
  const gz = zlib.gzipSync(tsv);
  globalThis.fetch = async () => new Response(gz, { status: 200, headers: { 'content-type': 'application/a-gzip' } });
  assert.equal(await asc.get('/v1/salesReports', { accept: 'application/a-gzip' }), tsv);
  let headers = 'unset';
  globalThis.fetch = async (_url, init) => {
    headers = init;
    return new Response(gz, { status: 200 });
  };
  assert.equal((await asc.download('https://example-cdn.test/segment.gz?sig=1')).toString('utf8'), tsv);
  assert.equal(headers, undefined, '署名付き URL には Authorization を付けない');
});

await test('CLI は GET だけ', () => {
  const r = spawnSync(process.execPath, [path.join(root, 'tools', 'asc.mjs'), 'post', '/v1/analyticsReportRequests'], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /GET だけ/);
});

console.log(`\nRESULT pass=${passed} fail=${process.exitCode ? 'some' : 0}`);
