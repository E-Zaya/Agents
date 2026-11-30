#!/usr/bin/env node
// App Store Connect API の client（依存なし、Node 18+）。
// 鍵は環境変数から読む：ASC_KEY_ID / ASC_ISSUER_ID / ASC_KEY_P8（.p8 の中身。PEM でも、BEGIN/END 行を除いた base64 1行でもよい）。
// token と鍵は出力しない。CLI は GET だけ — 書き込みは request() を code から呼ぶ（手で打ち間違えて ASC を変えないため）。
//
//   node tools/asc.mjs get '/v1/apps?fields[apps]=name,bundleId'
//
// 接続できないときは NODE_USE_ENV_PROXY=1 を付けて試す（Node の fetch は HTTPS_PROXY を自分では読まない）。

import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { pathToFileURL } from 'node:url';

export const BASE = 'https://api.appstoreconnect.apple.com';
const TOKEN_SECONDS = 15 * 60; // Apple の上限は20分

/** .p8 の中身を PEM にそろえる。環境変数は1行しか入らないので、base64 だけの形と \n を文字で書いた形も受ける。 */
export function toPem(p8) {
  const raw = String(p8 ?? '').trim().replace(/\\n/g, '\n');
  if (!raw) throw new Error('ASC_KEY_P8 が空');
  if (raw.includes('BEGIN')) return raw.endsWith('\n') ? raw : `${raw}\n`;
  const body = raw.replace(/\s+/g, '');
  return `-----BEGIN PRIVATE KEY-----\n${body.match(/.{1,64}/g).join('\n')}\n-----END PRIVATE KEY-----\n`;
}

function credentials(env = process.env) {
  const missing = ['ASC_KEY_ID', 'ASC_ISSUER_ID', 'ASC_KEY_P8'].filter((k) => !env[k]);
  if (missing.length) throw new Error(`環境変数が無い: ${missing.join(', ')}`);
  return { keyId: env.ASC_KEY_ID, issuerId: env.ASC_ISSUER_ID, p8: env.ASC_KEY_P8 };
}

let cached = null;

/** ES256 の JWT。期限の1分前まで使い回す。 */
export function token({ keyId, issuerId, p8, now = Date.now() } = {}) {
  const fromEnv = !keyId && !issuerId && !p8;
  if (fromEnv && cached && cached.exp - 60 > now / 1000) return cached.jwt;
  const c = fromEnv ? credentials() : { keyId, issuerId, p8 };
  const iat = Math.floor(now / 1000);
  const exp = iat + TOKEN_SECONDS;
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const head = b64({ alg: 'ES256', kid: c.keyId, typ: 'JWT' });
  const body = b64({ iss: c.issuerId, iat, exp, aud: 'appstoreconnect-v1' });
  const sig = crypto
    .sign('sha256', Buffer.from(`${head}.${body}`), { key: toPem(c.p8), dsaEncoding: 'ieee-p1363' })
    .toString('base64url');
  const jwt = `${head}.${body}.${sig}`;
  if (fromEnv) cached = { jwt, exp };
  return jwt;
}

function gunzipIfNeeded(buf) {
  return buf.length > 2 && buf[0] === 0x1f && buf[1] === 0x8b ? zlib.gunzipSync(buf) : buf;
}

/** API を1回呼ぶ。JSON を返す（本文が無ければ null、gzip のレポートは展開した文字列）。2xx 以外は Apple の説明を付けて throw。 */
export async function request(method, path, { body, accept = 'application/json' } = {}) {
  const url = path.startsWith('http') ? path : `${BASE}${path}`;
  if (!url.startsWith(`${BASE}/`)) throw new Error(`ASC 以外の URL に token を送らない: ${new URL(url).host}`);
  const res = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${token()}`,
      Accept: accept,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const buf = gunzipIfNeeded(Buffer.from(await res.arrayBuffer()));
  const text = buf.toString('utf8');
  const isJson = (res.headers.get('content-type') || '').includes('json');
  if (!res.ok) {
    let detail = text.slice(0, 300);
    if (isJson) {
      try {
        detail = (JSON.parse(text).errors || []).map((e) => `${e.code}: ${e.detail || e.title}`).join(' / ') || detail;
      } catch {
        // JSON でなければ本文の頭をそのまま出す
      }
    }
    const err = new Error(`ASC ${method} ${new URL(url).pathname} → ${res.status} ${detail}`);
    err.status = res.status;
    throw err;
  }
  if (!text) return null;
  return isJson ? JSON.parse(text) : text;
}

export const get = (path, opts) => request('GET', path, opts);

/** links.next をたどって data を全部集める。 */
export async function getAll(path, { maxPages = 50 } = {}) {
  const data = [];
  let next = path;
  for (let page = 0; next && page < maxPages; page += 1) {
    const json = await get(next);
    data.push(...(json?.data ?? []));
    next = json?.links?.next ?? null;
  }
  if (next) throw new Error(`getAll: ${maxPages} ページで終わらなかった（${path}）`);
  return data;
}

/** レポートの本体を取る。署名付き URL なので token は送らない。gzip なら展開する。 */
export async function download(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`download → ${res.status} ${new URL(url).host}`);
  return gunzipIfNeeded(Buffer.from(await res.arrayBuffer()));
}

async function main(argv) {
  const [cmd, path] = argv;
  if (cmd !== 'get' || !path) {
    console.error("使い方: node tools/asc.mjs get '/v1/apps?fields[apps]=name,bundleId'（GET だけ）");
    process.exit(2);
  }
  const out = await get(path);
  process.stdout.write(typeof out === 'string' ? out : `${JSON.stringify(out, null, 2)}\n`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
