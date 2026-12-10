#!/usr/bin/env node
// ストア文言の検査と App Store Connect の読み取りの道具（marketer が使う。元はリリース担当 archive/agents/release.md）。App Store Connect（ASC）の「今」を読み、提出前の不足を並べ、ストア文言を検査して入れる。
// 鍵は tools/asc.mjs と同じ環境変数（ASC_KEY_ID / ASC_ISSUER_ID / ASC_KEY_P8）。依存なし、Node 18+。
//
//   node tools/release.mjs status                     全アプリの版・状態・build
//   node tools/release.mjs preflight <app>            提出前の不足（「止める」が1つでもあれば exit 1）
//   node tools/release.mjs text <app>                 ASC に入っている文言を言語ごとに（字数つき）
//   node tools/release.mjs check <欄> <file>          草稿1つを検査（欄: name subtitle keywords promotional_text description release_notes review_notes copyright）
//   node tools/release.mjs pull <app> <dir>           ASC の文言を <dir>/<言語>/<欄>.txt に書き出す
//   node tools/release.mjs push <app> <dir>           <dir> と ASC の差分を出すだけ（何も変えない）
//   node tools/release.mjs push <app> <dir> --apply   差分を ASC の下書きに入れ、読み戻して確かめる（言語を足すときは --add-locale も）
//
// <app> は Bundle ID かその一部（typemon / futari / sainbainauu）。
// できないようにしてあること：審査へ提出・取り下げ・公開・価格・配信国・年齢区分・配信権・App 内課金の変更、
// 審査中や公開中の版への書き込み。これらはユーザーが押す（archive/rules/release.md 2章）。

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { get, getAll, request } from './asc.mjs';

// ---- 決まり（数字の出典は archive/rules/release.md 4章） -------------------------------------------

/** 欄ごとの長さ。unit が bytes の欄だけ UTF-8 の byte で数える。 */
export const LIMITS = {
  name: { min: 2, max: 30 },
  subtitle: { max: 30 },
  keywords: { max: 100 },
  promotional_text: { max: 170 },
  description: { max: 4000 },
  release_notes: { max: 4000 },
  review_notes: { max: 4000, unit: 'bytes' },
  iap_name: { min: 2, max: 30 },
  iap_description: { max: 45 },
};

const URL_FIELDS = ['privacy_url', 'support_url', 'marketing_url'];

/** 言語ごとのファイル（fastlane の metadata と同じ名前）→ ASC の欄。 */
const VERSION_FIELDS = {
  description: 'description',
  keywords: 'keywords',
  promotional_text: 'promotionalText',
  release_notes: 'whatsNew',
  support_url: 'supportUrl',
  marketing_url: 'marketingUrl',
};
const INFO_FIELDS = { name: 'name', subtitle: 'subtitle', privacy_url: 'privacyPolicyUrl' };

/** 文言を入れてよい版の状態（まだ審査に出ていない下書き・差し戻し）。 */
export const EDITABLE_STATES = new Set([
  'PREPARE_FOR_SUBMISSION',
  'DEVELOPER_REJECTED',
  'REJECTED',
  'METADATA_REJECTED',
  'INVALID_BINARY',
]);

const STATE_JA = {
  PREPARE_FOR_SUBMISSION: '提出の準備中',
  READY_FOR_REVIEW: '審査に追加済み・未提出',
  WAITING_FOR_REVIEW: '審査待ち',
  IN_REVIEW: '審査中',
  PENDING_DEVELOPER_RELEASE: '承認済み・公開ボタン待ち',
  PENDING_APPLE_RELEASE: '承認済み・Apple の公開待ち',
  PROCESSING_FOR_DISTRIBUTION: '公開の処理中',
  READY_FOR_DISTRIBUTION: '公開中',
  READY_FOR_SALE: '公開中',
  REJECTED: 'リジェクト',
  METADATA_REJECTED: '文言・画像でリジェクト',
  DEVELOPER_REJECTED: '自分で取り下げた',
  INVALID_BINARY: 'build が受け付けられなかった',
  WAITING_FOR_EXPORT_COMPLIANCE: '暗号化の書類待ち',
  ACCEPTED: '一部だけ承認',
  REPLACED_WITH_NEW_VERSION: '新しい版に置き換え済み',
};
const LIVE_STATES = new Set(['READY_FOR_DISTRIBUTION', 'READY_FOR_SALE', 'REPLACED_WITH_NEW_VERSION', 'REMOVED_FROM_SALE']);

/** EU 27か国（ASC の territory の id）。DSA の申告をしていない間は配信国から外す決まり。 */
export const EU = new Set(
  'AUT BEL BGR HRV CYP CZE DNK EST FIN FRA DEU GRC HUN IRL ITA LVA LTU LUX MLT NLD POL PRT ROU SVK SVN ESP SWE'.split(' '),
);

// ---- 文言の検査（network を使わない） -------------------------------------------------------

const chars = (s) => [...s];
const clean = (s) => String(s ?? '').replace(/\r\n/g, '\n').replace(/\n+$/, '');

// ASC の「無効な文字」。実際に弾かれたのは → ☆ ★ と絵文字、通ったのは • « »。
// ■ は 2026-11-28 の TypeMon の提出では通ったが、2026-12-10 にサインバイノーと Futari の日本語の説明文で弾かれた。新しい方を採って止める。
// 弾かれた字のある範囲は止め、どちらか分からない記号の範囲は注意にする。
const PICTO = /\p{Extended_Pictographic}/u;
const ARROWS = [[0x2190, 0x21ff], [0x27f0, 0x27ff], [0x2900, 0x297f], [0x2b00, 0x2bff], [0xffe9, 0xffec]];
const symbolLevel = (cp) => {
  if (cp > 0xffff || cp === 0xfe0f) return 'stop'; // 絵文字と、絵文字にする印
  if (ARROWS.some(([lo, hi]) => cp >= lo && cp <= hi)) return 'stop'; // 矢印（全角・半角・補助の面も）
  if (cp >= 0x2600 && cp <= 0x27bf) return 'stop'; // 星・装飾記号
  if (cp >= 0x2300 && PICTO.test(String.fromCodePoint(cp))) return 'stop'; // BMP にある絵文字（時計・再生の印など）。© ® ™ は含めない
  if (cp === 0x25a0) return 'stop'; // ■
  if (cp >= 0x2200 && cp <= 0x25ff) return 'warn'; // 数学・罫線・図形。通るかは字による
  return null;
};
const symbols = (text, level) => {
  const seen = new Map();
  for (const ch of chars(String(text ?? ''))) {
    const cp = ch.codePointAt(0);
    if (symbolLevel(cp) === level) seen.set(ch, `U+${cp.toString(16).toUpperCase().padStart(4, '0')}`);
  }
  return [...seen].map(([ch, code]) => `${ch} (${code})`);
};

/** ASC が弾く文字（絵文字・矢印・星）。 */
export const forbiddenChars = (text) => symbols(text, 'stop');
/** 通るか確かめていない記号。 */
export const unsureChars = (text) => symbols(text, 'warn');

// 価格の語。名前・サブタイトル・キーワードに入れると審査 2.3.7 に当たる（説明文とプロモーション文はよい）。
const PRICE_WORDS = /無料|無課金|タダ|free\b|үнэгүй|үнэ төлбөргүй|[¥$₮]\s?\d|\d\s?円/i;

/** 草稿1つを検査する。返り値は { level: 'stop' | 'warn', msg } の並び（空なら問題なし）。 */
export function checkText(field, raw, { name = '', subtitle = '' } = {}) {
  const out = [];
  const stop = (msg) => out.push({ level: 'stop', msg });
  const warn = (msg) => out.push({ level: 'warn', msg });
  const text = clean(raw);

  if (URL_FIELDS.includes(field)) {
    if (!text) return out;
    if (/\s/.test(text)) stop('URL に空白や改行が入っている');
    else if (!/^https:\/\/[^/]+\.[^/]+/.test(text)) stop('https:// から始まる完全な URL にする');
    return out;
  }

  const limit = LIMITS[field] ?? (field === 'copyright' ? {} : null); // 著作権は長さの決まりが頁に無いので文字だけ見る
  if (!limit) throw new Error(`知らない欄: ${field}（${[...Object.keys(LIMITS), 'copyright', ...URL_FIELDS].join(' ')}）`);
  const len = limit.unit === 'bytes' ? Buffer.byteLength(text, 'utf8') : chars(text).length;
  const unit = limit.unit === 'bytes' ? 'bytes' : '字';
  if (limit.max && len > limit.max) stop(`長すぎる: ${len}${unit}（上限 ${limit.max}${unit}、${len - limit.max}${unit}減らす）`);
  if (limit.min && len < limit.min) stop(`短すぎる: ${len}${unit}（${limit.min}${unit}以上）`);

  const bad = forbiddenChars(text);
  if (bad.length) stop(`ASC が弾く文字がある: ${bad.join(' ')}（絵文字・矢印・星は言葉か = に置き換える）`);
  const unsure = unsureChars(text);
  if (unsure.length) warn(`通るか確かめていない記号がある: ${unsure.join(' ')}（言葉に置き換えるのが確実）`);
  if (text !== text.trim()) warn('前後に空白がある');

  if (field === 'name' || field === 'subtitle' || field === 'keywords') {
    const m = text.match(PRICE_WORDS);
    if (m) warn(`価格の語「${m[0]}」が入っている（審査 2.3.7：名前・サブタイトル・キーワードに価格を書かない）`);
  }

  if (field === 'keywords' && text) {
    if (/[、，]/.test(text)) stop('区切りが全角（、，）になっている。半角の , にする（全角だと全体が1語になる）');
    const words = text.split(',');
    if (words.some((w) => w !== w.trim())) warn('カンマの前後に空白がある（字数のむだ）');
    const trimmed = words.map((w) => w.trim().toLowerCase());
    if (trimmed.some((w) => !w)) warn('空のキーワードがある（,, や末尾の ,）');
    const dup = [...new Set(trimmed.filter((w, i) => w && trimmed.indexOf(w) !== i))];
    if (dup.length) warn(`同じ語が2回ある: ${dup.join(' ')}`);
    // 名前・サブタイトルの語は Apple が自動で検索に使うので、キーワードでくり返すと字数のむだ。
    const titleWords = `${name} ${subtitle}`.toLowerCase().split(/[\s:：・\-–—,、。&]+/).filter((w) => chars(w).length >= 2);
    const repeated = [...new Set(trimmed.filter((w) => w && titleWords.includes(w)))];
    if (repeated.length) warn(`名前・サブタイトルにある語をくり返している: ${repeated.join(' ')}`);
  }
  return out;
}

// ---- ASC を読む ---------------------------------------------------------------------------

/** 1.0 と 1.0.0 を同じとみなす（ASC は 1.0 の版に 1.0.0 の build を受け付けた。2026-11-28 TypeMon）。 */
export function sameVersion(a, b) {
  const norm = (v) => String(v ?? '').trim().split('.').map(Number).join('.').replace(/(\.0)+$/, '');
  return Boolean(a) && Boolean(b) && norm(a) === norm(b);
}

export async function listApps() {
  const apps = await getAll('/v1/apps?fields[apps]=name,bundleId,primaryLocale,contentRightsDeclaration&limit=200');
  return apps.map((a) => ({ id: a.id, ...a.attributes }));
}

export async function resolveApp(query) {
  const q = String(query ?? '').toLowerCase();
  if (!q) throw new Error('アプリを指定する（Bundle ID かその一部）');
  const apps = await listApps();
  const exact = apps.filter((a) => a.bundleId.toLowerCase() === q);
  const hits = exact.length ? exact : apps.filter((a) => `${a.bundleId} ${a.name}`.toLowerCase().includes(q));
  if (hits.length === 1) return hits[0];
  const names = (hits.length ? hits : apps).map((a) => a.bundleId).join(', ');
  throw new Error(hits.length ? `「${query}」に当たるアプリが複数ある: ${names}` : `「${query}」に当たるアプリが無い。あるのは: ${names}`);
}

const orNull = async (promise) => {
  try {
    return await promise;
  } catch (e) {
    if (e.status === 404) return null; // ASC は「未設定」を 404 で返す（配信国・価格）
    throw e;
  }
};

/** 提出の判断に要るものを1つの object に集める。evaluate() に渡す。 */
export async function snapshot(app) {
  const versions = await get(
    `/v1/apps/${app.id}/appStoreVersions?filter[platform]=IOS&limit=10&include=appStoreVersionLocalizations,build,appStoreReviewDetail&fields[builds]=version`,
  );
  const ver = versions.data.find((v) => !LIVE_STATES.has(v.attributes.appVersionState)) ?? versions.data[0] ?? null;
  const hasReleased = versions.data.some((v) => LIVE_STATES.has(v.attributes.appVersionState));
  const byId = new Map((versions.included ?? []).map((i) => [`${i.type}/${i.id}`, i]));
  const related = (rel, type) => {
    const d = ver?.relationships?.[rel]?.data;
    return (Array.isArray(d) ? d : d ? [d] : []).map((x) => byId.get(`${type}/${x.id}`)).filter(Boolean);
  };

  const localizations = [];
  for (const loc of related('appStoreVersionLocalizations', 'appStoreVersionLocalizations')) {
    const sets = await get(
      `/v1/appStoreVersionLocalizations/${loc.id}/appScreenshotSets?include=appScreenshots&fields[appScreenshots]=imageAsset,assetDeliveryState&limit=50`,
    );
    const shots = new Map((sets.included ?? []).map((s) => [s.id, s.attributes]));
    localizations.push({
      id: loc.id,
      ...loc.attributes,
      screenshots: sets.data.map((set) => {
        const items = (set.relationships?.appScreenshots?.data ?? []).map((d) => shots.get(d.id)).filter(Boolean);
        return {
          type: set.attributes.screenshotDisplayType,
          count: items.length,
          sizes: [...new Set(items.map((s) => `${s.imageAsset?.width}x${s.imageAsset?.height}`))],
          failed: items.filter((s) => s.assetDeliveryState?.state === 'FAILED').length,
        };
      }),
    });
  }

  const [review] = related('appStoreReviewDetail', 'appStoreReviewDetails');
  const [attached] = related('build', 'builds');

  const infos = await get(
    `/v1/apps/${app.id}/appInfos?include=primaryCategory,appInfoLocalizations&fields[appInfoLocalizations]=locale,name,subtitle,privacyPolicyUrl`,
  );
  const info = infos.data.find((i) => !LIVE_STATES.has(i.attributes.state)) ?? infos.data[0];
  const infoLocIds = new Set((info?.relationships?.appInfoLocalizations?.data ?? []).map((d) => d.id));

  const builds = await get(
    `/v1/builds?filter[app]=${app.id}&sort=-uploadedDate&limit=5&include=preReleaseVersion&fields[preReleaseVersions]=version&fields[builds]=version,uploadedDate,processingState,expired,usesNonExemptEncryption,preReleaseVersion`,
  );
  const trains = new Map((builds.included ?? []).map((i) => [i.id, i.attributes.version]));

  const territories = await orNull(
    getAll(`/v2/appAvailabilities/${app.id}/territoryAvailabilities?limit=200&include=territory&fields[territoryAvailabilities]=available,territory`),
  );
  const price = await orNull(get(`/v1/apps/${app.id}/appPriceSchedule?include=manualPrices`));
  const iaps = await getAll(`/v1/apps/${app.id}/inAppPurchasesV2?limit=50&fields[inAppPurchases]=productId,inAppPurchaseType,state`);
  const groups = await get(`/v1/apps/${app.id}/subscriptionGroups?limit=20&include=subscriptions&fields[subscriptions]=productId,state`);
  const submissions = await get(`/v1/reviewSubmissions?filter[app]=${app.id}&limit=5`);

  return {
    app,
    hasReleased,
    version: ver && {
      id: ver.id,
      versionString: ver.attributes.versionString,
      state: ver.attributes.appVersionState,
      copyright: ver.attributes.copyright,
      releaseType: ver.attributes.releaseType,
      attachedBuild: attached?.attributes?.version ?? null,
      localizations,
      review: review && {
        id: review.id,
        hasContact: ['contactFirstName', 'contactLastName', 'contactPhone', 'contactEmail'].every((k) => review.attributes[k]),
        notes: review.attributes.notes ?? '',
        demoAccountRequired: review.attributes.demoAccountRequired,
        hasDemoAccount: Boolean(review.attributes.demoAccountName && review.attributes.demoAccountPassword),
      },
    },
    info: info && {
      id: info.id,
      state: info.attributes.state ?? info.attributes.appStoreState,
      ageRating: info.attributes.appStoreAgeRating,
      primaryCategory: info.relationships?.primaryCategory?.data?.id ?? null,
      localizations: (infos.included ?? [])
        .filter((i) => i.type === 'appInfoLocalizations' && infoLocIds.has(i.id))
        .map((i) => ({ id: i.id, ...i.attributes })),
    },
    builds: builds.data.map((b) => ({
      number: b.attributes.version,
      version: trains.get(b.relationships?.preReleaseVersion?.data?.id) ?? null,
      uploaded: b.attributes.uploadedDate,
      processingState: b.attributes.processingState,
      expired: b.attributes.expired,
      usesNonExemptEncryption: b.attributes.usesNonExemptEncryption,
    })),
    availability: territories && {
      total: territories.length,
      available: territories.filter((t) => t.attributes.available).length,
      eu: territories.filter((t) => t.attributes.available && EU.has(t.relationships?.territory?.data?.id)).length,
    },
    hasPrice: Boolean(price?.data?.relationships?.manualPrices?.data?.length),
    purchases: [
      ...iaps.map((p) => ({ productId: p.attributes.productId, kind: p.attributes.inAppPurchaseType, state: p.attributes.state })),
      ...(groups.included ?? []).map((s) => ({ productId: s.attributes.productId, kind: 'AUTO_RENEWABLE', state: s.attributes.state })),
    ],
    submission: submissions.data[0] ? { state: submissions.data[0].attributes.state, submitted: submissions.data[0].attributes.submittedDate } : null,
  };
}

/** URL が開けるかを見る。開けない（4xx・5xx）なら止める。届かないだけなら「確かめられない」。 */
export async function probeUrl(url, { timeoutMs = 15000 } = {}) {
  try {
    const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(timeoutMs), headers: { 'User-Agent': 'Mozilla/5.0' } });
    return { ok: res.ok, status: res.status };
  } catch (e) {
    return { ok: null, status: e.name === 'TimeoutError' ? 'timeout' : 'network' };
  }
}

// ---- 判定（network を使わない） -------------------------------------------------------------

/** snapshot から不足を出す。urls は { [url]: { ok, status } }（probeUrl の結果。無ければ URL は見ない）。 */
export function evaluate(snap, { urls = {} } = {}) {
  const stop = [];
  const warn = [];
  const { app, version: v, info } = snap;

  if (!v) {
    stop.push('ASC に iOS の版が無い（App の作成か新しい版の作成が要る）');
    return { stop, warn, manual: MANUAL };
  }
  if (!EDITABLE_STATES.has(v.state)) {
    warn.push(`版 ${v.versionString} は「${STATE_JA[v.state] ?? v.state}」。この状態では文言も画像も入れない（直すなら、取り下げるかをユーザーに聞く）`);
  }

  // build と版番号
  const usable = snap.builds.filter((b) => b.processingState === 'VALID' && !b.expired);
  const latest = usable[0];
  if (!snap.builds.length) stop.push('build が1つも上がっていない');
  else if (!latest) stop.push('使える build が無い（処理中・期限切れ・無効のどれか。TestFlight の build は90日で切れる）');
  if (!v.attachedBuild) stop.push(`版 ${v.versionString} に build が付いていない（「ビルドを追加」はユーザーが提出の直前に押す）`);
  else {
    const attached = snap.builds.find((b) => b.number === v.attachedBuild);
    if (attached && !sameVersion(attached.version, v.versionString)) {
      stop.push(`版が合わない: ASC の版は ${v.versionString}、付いている build ${attached.number} は ${attached.version}`);
    }
    if (latest && latest.number !== v.attachedBuild) warn.push(`付いている build は ${v.attachedBuild}、最新は ${latest.number}。意図どおりか確かめる`);
  }
  if (latest && !v.attachedBuild && !sameVersion(latest.version, v.versionString)) {
    stop.push(
      `版が合わない: ASC の版は ${v.versionString}、最新の build ${latest.number} は ${latest.version}（repo の版番号を上げて build し直すか、ASC の版を直す。build は分数を使うので先にユーザーに聞く）`,
    );
  }
  if (latest && latest.usesNonExemptEncryption == null) {
    stop.push(`build ${latest.number} は暗号化の質問が未回答（Info.plist に ITSAppUsesNonExemptEncryption を入れて build し直すか、ユーザーが ASC で答える）`);
  }

  // App 情報（全言語で共通の枠）
  if (!info?.primaryCategory) stop.push('プライマリカテゴリが未設定');
  if (!info?.ageRating) stop.push('年齢区分が未回答（答えの表を作ってユーザーに渡す。入れるのはユーザー）');
  if (!app.contentRightsDeclaration) stop.push('配信権（第三者のコンテンツを使うか）が未回答（答えるのはユーザー）');
  if (!snap.availability) stop.push('配信国が未設定（決めるのはユーザー）');
  else if (snap.availability.eu > 0) {
    stop.push(`EU 27か国のうち ${snap.availability.eu} か国が配信対象（決まり：DSA の trader 申告をしていない間は EU に出さない。外すのはユーザー。申告したらこの判定を直す）`);
  }
  if (!snap.hasPrice) stop.push('価格が未設定（無料でも「無料」を選ぶ必要がある。決めるのはユーザー）');
  if (!v.copyright) stop.push('著作権（例: 2026 販売者名）が空');

  // 言語ごとの文言と画像
  const infoByLocale = new Map((info?.localizations ?? []).map((l) => [l.locale, l]));
  if (!v.localizations.length) stop.push('版の言語が1つも無い');
  const checkUrl = (label, url) => {
    const r = urls[url];
    if (!r) return;
    if (r.ok === false) stop.push(`${label} が開けない: ${url} → ${r.status}（審査 1.5・5.1.1：開けて、中身があること）`);
    else if (r.ok === null) warn.push(`${label} を確かめられなかった: ${url}（${r.status}。ブラウザで開いて見る）`);
  };
  for (const loc of v.localizations) {
    const at = `[${loc.locale}]`;
    const il = infoByLocale.get(loc.locale) ?? {};
    const texts = {
      name: il.name,
      subtitle: il.subtitle,
      description: loc.description,
      keywords: loc.keywords,
      promotional_text: loc.promotionalText,
      release_notes: loc.whatsNew,
      privacy_url: il.privacyPolicyUrl,
      support_url: loc.supportUrl,
      marketing_url: loc.marketingUrl,
    };
    const required = ['name', 'description', 'keywords', 'support_url', 'privacy_url', ...(snap.hasReleased ? ['release_notes'] : [])];
    for (const field of required) if (!clean(texts[field])) stop.push(`${at} ${field} が空`);
    if (!clean(texts.subtitle)) warn.push(`${at} subtitle が空（検索に効く欄。空のまま出すなら理由を残す）`);
    for (const [field, text] of Object.entries(texts)) {
      if (!clean(text)) continue;
      for (const f of checkText(field, text, { name: il.name ?? '', subtitle: il.subtitle ?? '' })) {
        (f.level === 'stop' ? stop : warn).push(`${at} ${field}: ${f.msg}`);
      }
    }
    checkUrl(`${at} privacy_url`, il.privacyPolicyUrl);
    checkUrl(`${at} support_url`, loc.supportUrl);

    const shots = loc.screenshots.filter((s) => s.count > 0);
    if (!shots.length) {
      (loc.locale === app.primaryLocale ? stop : warn).push(
        loc.locale === app.primaryLocale ? `${at} スクリーンショットが無い（主言語には必須）` : `${at} スクリーンショットが無い（主言語の画像が代わりに出る）`,
      );
    }
    for (const s of loc.screenshots) if (s.failed) stop.push(`${at} ${s.type} の画像 ${s.failed} 枚が処理に失敗している（入れ直す）`);
  }
  for (const [locale] of infoByLocale) {
    if (!v.localizations.some((l) => l.locale === locale)) warn.push(`[${locale}] App 情報にはあるが、版の文言に無い`);
  }
  const names = new Set((info?.localizations ?? []).map((l) => l.name).filter(Boolean));
  if (names.size === 1 && [...names][0] === app.name && !/[\s:：\-–—]/.test(app.name)) {
    warn.push(`名前が全言語で「${app.name}」だけ。検索される語（何のアプリか）が入っていない。意図どおりか確かめる`);
  }

  // 審査に関する情報
  if (!v.review) stop.push('「App Review に関する情報」が未入力（連絡先・メモ）');
  else {
    if (!v.review.hasContact) stop.push('審査の連絡先（名・姓・電話・メール）が欠けている（入れるのはユーザー）');
    if (v.review.demoAccountRequired && !v.review.hasDemoAccount) stop.push('「サインインが必要」なのに審査用アカウントが空（パスワードはユーザーが ASC に直接入れる）');
    if (!clean(v.review.notes)) warn.push('審査メモが空（試し方・課金の場所・権限を使う理由を英語で書く）');
    else for (const f of checkText('review_notes', v.review.notes)) (f.level === 'stop' ? stop : warn).push(`審査メモ: ${f.msg}`);
  }

  // App 内課金
  for (const p of snap.purchases) {
    if (p.state !== 'APPROVED') warn.push(`App 内課金 ${p.productId} は ${p.state}（各種類の最初の1つは、新しい版と同じ提出に入れて審査に出す）`);
  }

  return { stop, warn, manual: MANUAL };
}

/** API では読めないもの。提出の前に、ユーザーの画面か browser で確かめる。 */
export const MANUAL = [
  'App のプライバシー（データの種類）が答えてあり「公開」済みか',
  '契約・税金・口座（課金があるなら「有料 App」契約が有効か）',
  'DSA の trader 申告と、Digital Goods and Services の質問（出ていれば）',
  'App Review からのメッセージ（リジェクト文は API に出ない）',
  '提出する build を TestFlight の実機で確かめたか（rules/app-store-review.md）',
];

// ---- 文言の出し入れ -------------------------------------------------------------------------

/** snapshot を「言語/欄 → 文」に平らにする（pull・push・text が共通で使う）。 */
export function flatten(snap) {
  const out = { '': { copyright: snap.version?.copyright ?? '', review_notes: snap.version?.review?.notes ?? '' } };
  const infoByLocale = new Map((snap.info?.localizations ?? []).map((l) => [l.locale, l]));
  for (const loc of snap.version?.localizations ?? []) {
    const il = infoByLocale.get(loc.locale) ?? {};
    out[loc.locale] = {};
    for (const [file, attr] of Object.entries(INFO_FIELDS)) out[loc.locale][file] = il[attr] ?? '';
    for (const [file, attr] of Object.entries(VERSION_FIELDS)) out[loc.locale][file] = loc[attr] ?? '';
  }
  return out;
}

const LOCALE = /^[a-z]{2,3}(-[A-Za-z]{2,4})?$/;

/** <dir> を読む。<dir>/<言語>/<欄>.txt と、直下の copyright.txt・review_notes.txt。知らないファイルは unknown に入れる。 */
export function readDir(dir) {
  const out = {};
  const unknown = [];
  const read = (p) => clean(fs.readFileSync(p, 'utf8'));
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!LOCALE.test(entry.name)) {
        unknown.push(`${entry.name}/`); // 言語の形（ja、en-GB、zh-Hans）でないフォルダは読まない
        continue;
      }
      for (const f of fs.readdirSync(path.join(dir, entry.name))) {
        const field = f.replace(/\.txt$/, '');
        if (f.endsWith('.txt') && (Object.hasOwn(INFO_FIELDS, field) || Object.hasOwn(VERSION_FIELDS, field))) {
          (out[entry.name] ??= {})[field] = read(path.join(dir, entry.name, f));
        } else unknown.push(`${entry.name}/${f}`);
      }
    } else if (entry.name === 'copyright.txt' || entry.name === 'review_notes.txt') {
      (out[''] ??= {})[entry.name.replace(/\.txt$/, '')] = read(path.join(dir, entry.name));
    } else unknown.push(entry.name);
  }
  return { texts: out, unknown };
}

/** <dir> と ASC の差分と、入れる前の検査。空のファイルは「触らない」（消したいときは ASC で消す）。 */
export function plan(snap, local) {
  const remote = flatten(snap);
  const changes = [];
  const problems = [];
  const skipped = [];
  for (const [locale, fields] of Object.entries(local)) {
    const name = fields.name ?? remote[locale]?.name ?? '';
    const subtitle = fields.subtitle ?? remote[locale]?.subtitle ?? '';
    for (const [field, text] of Object.entries(fields)) {
      const where = locale ? `${locale}/${field}` : field;
      if (!text) {
        skipped.push(where);
        continue;
      }
      for (const f of checkText(field, text, { name, subtitle })) problems.push({ ...f, where });
      const before = remote[locale]?.[field] ?? '';
      if (clean(before) !== text) changes.push({ locale, field, where, before: clean(before), after: text, newLocale: !(locale in remote) });
    }
  }
  return { changes, problems, skipped };
}

const patch = (type, id, attributes) => request('PATCH', `/v1/${type}/${id}`, { body: { data: { type, id, attributes } } });
const create = (type, attributes, rel, relType, relId) =>
  request('POST', `/v1/${type}`, { body: { data: { type, attributes, relationships: { [rel]: { data: { type: relType, id: relId } } } } } });

/** plan() の changes を ASC に入れる。下書きの版にだけ書く。ASC に無い言語は addLocales を明示したときだけ足す（足した言語はここでは消せない）。 */
export async function apply(snap, changes, { addLocales = false } = {}) {
  if (!snap.version) throw new Error('ASC に版が無い');
  if (!EDITABLE_STATES.has(snap.version.state)) {
    throw new Error(`版 ${snap.version.versionString} は「${STATE_JA[snap.version.state] ?? snap.version.state}」なので入れない（審査中・公開中の版には書かない）`);
  }
  // 名前・サブタイトル・プライバシーの URL は「App 情報」に入る。版とは別に状態を持つので、こちらも下書きのときだけ書く。
  if (changes.some((c) => Object.hasOwn(INFO_FIELDS, c.field)) && !(snap.info && EDITABLE_STATES.has(snap.info.state))) {
    throw new Error(`App 情報が「${STATE_JA[snap.info?.state] ?? snap.info?.state ?? 'なし'}」なので、名前・サブタイトル・プライバシーの URL は入れない`);
  }
  const known = new Set(['copyright', 'review_notes', ...Object.keys(INFO_FIELDS), ...Object.keys(VERSION_FIELDS)]);
  const stray = changes.find(
    (c) => typeof c.locale !== 'string' || !known.has(c.field) || (c.locale === '') !== (c.field === 'copyright' || c.field === 'review_notes'),
  );
  if (stray) throw new Error(`入れられない欄: ${stray.locale || '共通'}/${stray.field}`);
  const have = new Set(snap.version.localizations.map((l) => l.locale));
  const added = [...new Set(changes.map((c) => c.locale).filter((l) => l && !have.has(l)))];
  if (added.some((l) => !LOCALE.test(l))) throw new Error(`言語の形でない: ${added.join(' ')}`);
  if (added.length && !addLocales) {
    throw new Error(`ASC に無い言語がある: ${added.join(' ')}。言語を足すなら --add-locale を付ける（足した言語はこの道具では消せない）`);
  }
  const byLocale = new Map();
  for (const c of changes) byLocale.set(c.locale, [...(byLocale.get(c.locale) ?? []), c]);
  const pick = (list, map) => Object.fromEntries(list.filter((c) => Object.hasOwn(map, c.field)).map((c) => [map[c.field], c.after]));

  for (const [locale, list] of byLocale) {
    if (locale === '') {
      const copyright = list.find((c) => c.field === 'copyright');
      if (copyright) await patch('appStoreVersions', snap.version.id, { copyright: copyright.after });
      const notes = list.find((c) => c.field === 'review_notes');
      if (notes) {
        if (snap.version.review) await patch('appStoreReviewDetails', snap.version.review.id, { notes: notes.after });
        else await create('appStoreReviewDetails', { notes: notes.after }, 'appStoreVersion', 'appStoreVersions', snap.version.id);
      }
      continue;
    }
    const verAttrs = pick(list, VERSION_FIELDS);
    const verLoc = snap.version.localizations.find((l) => l.locale === locale);
    if (verLoc) {
      if (Object.keys(verAttrs).length) await patch('appStoreVersionLocalizations', verLoc.id, verAttrs);
    } else {
      // 言語を足す。ASC は版の言語を作ると App 情報の言語も作るので、作った後に読み直す。
      await create('appStoreVersionLocalizations', { locale, ...verAttrs }, 'appStoreVersion', 'appStoreVersions', snap.version.id);
    }
    const infoAttrs = pick(list, INFO_FIELDS);
    if (!Object.keys(infoAttrs).length) continue;
    let infoLoc = snap.info.localizations.find((l) => l.locale === locale);
    if (!infoLoc) {
      const fresh = await getAll(`/v1/appInfos/${snap.info.id}/appInfoLocalizations?limit=200&fields[appInfoLocalizations]=locale`);
      const found = fresh.find((l) => l.attributes.locale === locale);
      infoLoc = found && { id: found.id };
    }
    if (infoLoc) await patch('appInfoLocalizations', infoLoc.id, infoAttrs);
    else await create('appInfoLocalizations', { locale, ...infoAttrs }, 'appInfo', 'appInfos', snap.info.id);
  }
}

// ---- CLI ----------------------------------------------------------------------------------

const say = (s = '') => process.stdout.write(`${s}\n`);
process.stdout.on('error', (e) => process.exit(e.code === 'EPIPE' ? 0 : 1)); // `| head` で閉じられても stack trace を出さない
const count = (s) => chars(clean(s)).length;
const short = (s) => (count(s) > 120 ? `${chars(clean(s)).slice(0, 120).join('').replace(/\n/g, ' ')}…` : clean(s));
const head = (snap) => {
  const v = snap.version;
  return `${snap.app.name}（${snap.app.bundleId}）版 ${v?.versionString ?? 'なし'} ${v ? STATE_JA[v.state] ?? v.state : ''}`;
};

async function cmdStatus() {
  for (const app of await listApps()) {
    const snap = await snapshot(app);
    say(head(snap));
    const v = snap.version;
    if (v) {
      const sub = snap.submission?.submitted ? `、提出 ${snap.submission.submitted.slice(0, 10)}` : '';
      say(`  ${v.state}${sub}、付いている build: ${v.attachedBuild ?? 'なし'}、通ったら: ${v.releaseType === 'MANUAL' ? '自分で公開' : v.releaseType === 'SCHEDULED' ? '日時を指定して公開' : '自動で公開'}`);
    }
    const b = snap.builds[0];
    say(b ? `  最新の build: ${b.number}（${b.version}、${String(b.uploaded).slice(0, 10)}、${b.processingState}${b.expired ? '、期限切れ' : ''}）` : '  build なし');
    say(`  言語: ${(v?.localizations ?? []).map((l) => l.locale).join(' ') || 'なし'}、主言語 ${app.primaryLocale}`);
  }
}

async function cmdPreflight(query) {
  const snap = await snapshot(await resolveApp(query));
  const targets = new Set();
  for (const l of snap.version?.localizations ?? []) if (l.supportUrl) targets.add(l.supportUrl);
  for (const l of snap.info?.localizations ?? []) if (l.privacyPolicyUrl) targets.add(l.privacyPolicyUrl);
  const urls = {};
  for (const u of targets) urls[u] = await probeUrl(u);
  const r = evaluate(snap, { urls });
  say(head(snap));
  say(`\n止める ${r.stop.length}`);
  for (const s of r.stop) say(`  - ${s}`);
  say(`\n注意 ${r.warn.length}`);
  for (const s of r.warn) say(`  - ${s}`);
  say('\nAPI では読めない（提出の前に確かめる）');
  for (const s of r.manual) say(`  - ${s}`);
  if (r.stop.length) process.exitCode = 1;
}

async function cmdText(query) {
  const snap = await snapshot(await resolveApp(query));
  say(head(snap));
  for (const [locale, fields] of Object.entries(flatten(snap))) {
    say(`\n== ${locale || '共通'}`);
    for (const [field, text] of Object.entries(fields)) {
      const limit = LIMITS[field];
      const size = limit?.unit === 'bytes' ? `${Buffer.byteLength(clean(text))}/${limit.max} bytes` : limit ? `${count(text)}/${limit.max}字` : '';
      say(`-- ${field}${size ? `（${size}）` : ''}`);
      say(clean(text) || '（空）');
    }
  }
}

function cmdCheck(field, file) {
  if (!field || !file) throw new Error('使い方: check <欄> <file>');
  const findings = checkText(field, fs.readFileSync(file === '-' ? 0 : file, 'utf8'));
  for (const f of findings) say(`${f.level === 'stop' ? '止める' : '注意'}: ${f.msg}`);
  if (!findings.length) say('問題なし');
  if (findings.some((f) => f.level === 'stop')) process.exitCode = 1;
}

async function cmdPull(query, dir) {
  if (!dir) throw new Error('使い方: pull <app> <dir>');
  const snap = await snapshot(await resolveApp(query));
  let files = 0;
  for (const [locale, fields] of Object.entries(flatten(snap))) {
    const target = path.join(dir, locale);
    fs.mkdirSync(target, { recursive: true });
    for (const [field, text] of Object.entries(fields)) {
      fs.writeFileSync(path.join(target, `${field}.txt`), clean(text) ? `${clean(text)}\n` : '');
      files += 1;
    }
  }
  say(`${head(snap)}\n${files} ファイルを ${dir} に書いた（審査の連絡先・審査用アカウントは書き出さない）`);
}

async function cmdPush(query, dir, flags) {
  if (!dir) throw new Error('使い方: push <app> <dir> [--apply [--add-locale]]');
  const app = await resolveApp(query);
  const snap = await snapshot(app);
  const { texts, unknown } = readDir(dir);
  const { changes, problems, skipped } = plan(snap, texts);
  say(head(snap));
  for (const u of unknown) say(`無視: ${u}（知らないファイル）`);
  if (skipped.length) say(`触らない（空のファイル）: ${skipped.join(' ')}`);
  for (const p of problems) say(`${p.level === 'stop' ? '止める' : '注意'}: ${p.where}: ${p.msg}`);
  say(`\n変える ${changes.length}`);
  for (const c of changes) {
    say(`  - ${c.where}${c.newLocale ? '（言語を足す）' : ''}: ${count(c.before)}字 → ${count(c.after)}字`);
    if (count(c.after) <= 120) say(`      旧: ${short(c.before) || '（空）'}\n      新: ${c.after}`);
  }
  const editable = Boolean(snap.version) && EDITABLE_STATES.has(snap.version.state);
  if (!editable) say(`\nこの版は「${STATE_JA[snap.version?.state] ?? snap.version?.state ?? '版なし'}」なので、今は入れられない（次の版の草稿として見るだけ）`);
  const blocked = problems.some((p) => p.level === 'stop');
  if (blocked) process.exitCode = 1;
  if (!flags.includes('--apply')) {
    say('\n何も変えていない。入れるときは --apply（入れる文をユーザーに見せてから）');
    return;
  }
  if (blocked) throw new Error('「止める」があるので入れない');
  if (!editable) throw new Error('下書きの版ではないので入れない');
  if (!changes.length) return say('\n差分なし');
  await apply(snap, changes, { addLocales: flags.includes('--add-locale') });
  const after = plan(await snapshot(app), texts);
  if (after.changes.length) throw new Error(`入れたのに ASC と合わない欄がある: ${after.changes.map((c) => c.where).join(' ')}`);
  say(`\n${changes.length} 欄を入れ、読み戻して一致を確かめた`);
}

async function main([cmd, ...args]) {
  const flags = args.filter((a) => a.startsWith('--'));
  const rest = args.filter((a) => !a.startsWith('--'));
  if (cmd === 'status') return cmdStatus();
  if (cmd === 'preflight') return cmdPreflight(rest[0]);
  if (cmd === 'text') return cmdText(rest[0]);
  if (cmd === 'check') return cmdCheck(rest[0], rest[1]);
  if (cmd === 'pull') return cmdPull(rest[0], rest[1]);
  if (cmd === 'push') return cmdPush(rest[0], rest[1], flags);
  console.error('使い方: node tools/release.mjs status | preflight <app> | text <app> | check <欄> <file> | pull <app> <dir> | push <app> <dir> [--apply [--add-locale]]');
  process.exit(2);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
