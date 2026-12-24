#!/usr/bin/env node
// アプリの repo を読んで、書き方だけで分かる欠点を止める（依存なし、Node 18+）。何も書き込まない。
//
//   node tools/app-check.mjs <アプリの repo の folder>
//
// 見る物（どれも実際に出た不具合）:
//   dialog  Swift の `.confirmationDialog` — iOS 26 では「やめる」が見えない（design-ios.md 10.2）。`.alert` にする
//   stuck   Dart の `maybePop` が、閉じるのを止める `PopScope` と同じファイルにある — 閉じる処理がもう一度止められて、画面が固まる
//   close   閉じるのを止める `PopScope` の画面に、閉じられることを押して確かめる test が無い（知らせるだけ）
//   spoken  折れを防ぐ見えない字（U+2060）を使うのに、読み上げへ渡す前に外す所が無い（design.md 1章）
//
// わざと残すときは、その行か1つ上の行に「app-check: ok 理由」と書く。理由が無いものは数えない。
// 終了コード: 0 = [FAIL] なし / 1 = [FAIL] あり / 2 = 読めなかった
//
// 限界: 文字の並びを見るだけで、動かさない。`maybePop` は同じファイルの中だけを見るので、別のファイルの部品から呼ぶ形は拾えない。
//       0 が出ても、閉じられることは templates/flutter-test/app_checks.dart の expectCloses か UI test で確かめる。

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SKIP = new Set(['.git', '.build', '.dart_tool', 'build', 'node_modules', 'Pods', 'DerivedData', 'vendor']);

export function listFiles(root, ext) {
  const out = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.isDirectory()) {
        if (!SKIP.has(e.name)) walk(path.join(dir, e.name));
      } else if (e.name.endsWith(ext)) out.push(path.join(dir, e.name));
    }
  };
  walk(root);
  return out.sort();
}

/** `//` のコメントを空白にする（行と列は変えない）。文字列の中の `//`（URL など）は残す。 */
export function withoutComments(src) {
  return src.split('\n').map((line) => {
    let quote = null;
    for (let i = 0; i < line.length; i += 1) {
      const c = line[i];
      if (quote) {
        if (c === '\\') i += 1;
        else if (c === quote) quote = null;
      } else if (c === '"' || c === "'") quote = c;
      else if (c === '/' && line[i + 1] === '/') return line.slice(0, i);
    }
    return line;
  }).join('\n');
}

const waived = (lines, i) => [lines[i], lines[i - 1]].some((l) => /app-check:\s*ok\s+\S/.test(l ?? ''));

/** 行ごとに探す。[{ line, text }] を返す（理由つきで残した行は除く）。 */
function hits(src, re) {
  const raw = src.split('\n');
  return withoutComments(src).split('\n')
    .map((text, i) => ({ line: i + 1, text: raw[i].trim(), match: re.test(text), ok: waived(raw, i) }))
    .filter((h) => h.match && !h.ok);
}

/** 閉じるのを止めることがある PopScope（canPop が true 以外）。その画面の class 名を付けて返す。 */
export function blockingScopes(src) {
  const code = withoutComments(src);
  const out = [];
  for (const m of code.matchAll(/\b(PopScope(?:<[^>]*>)?|WillPopScope)\s*\(/g)) {
    const args = code.slice(m.index + m[0].length).split(/\bchild:/)[0];
    const canPop = args.match(/\bcanPop:\s*([^,\n]+)/);
    if (!m[1].startsWith('Will') && (!canPop || canPop[1].trim() === 'true')) continue;
    const classes = [...code.slice(0, m.index).matchAll(/\bclass\s+(\w+)(?:\s+extends\s+\w*State<(\w+)>)?/g)];
    const last = classes.at(-1);
    out.push({ line: code.slice(0, m.index).split('\n').length, screen: last ? last[2] ?? last[1] : null });
  }
  return out;
}

const WJ = String.raw`(?:\\u\{?2060\}?|\u2060)`;
const USES_WJ = new RegExp(WJ, 'i');
// replaceAll('\u2060', '')、replaceAll(RegExp('[\u2060\u200b]'), '')、replacingOccurrences(of: "\u{2060}", with: "")
const STRIPS_WJ = new RegExp(`(?:replaceAll|replacingOccurrences)\\([^\\n]*${WJ}[^\\n]*,\\s*(?:with:\\s*)?(?:''|"")\\s*\\)`, 'i');

export function check(root) {
  const read = (files) => files.map((f) => ({ name: path.relative(root, f).split(path.sep).join('/'), src: fs.readFileSync(f, 'utf8') }));
  const isTest = (n) => /(^|\/)(test|tests|integration_test|\w*Tests)\//.test(n);
  const dart = read(listFiles(root, '.dart'));
  // 型の確認だけに使う偽の SwiftUI（scripts/）は、アプリの画面でない
  const swift = read(listFiles(root, '.swift')).filter((f) => !/(^|\/)scripts\//.test(f.name));
  if (!dart.length && !swift.length) throw new Error(`${root} に .dart も .swift も無い`);
  const app = [...dart, ...swift].filter((f) => !isTest(f.name));
  const tests = dart.filter((f) => isTest(f.name)).map((f) => withoutComments(f.src)).filter((s) => /\bexpectCloses\s*\(|\bhandlePopRoute\s*\(/.test(s));
  const fails = [];
  const warns = [];

  for (const f of app.filter((x) => x.name.endsWith('.swift'))) {
    for (const h of hits(f.src, /\.confirmationDialog\s*\(/)) {
      fails.push(`dialog ${f.name}:${h.line} confirmationDialog は iOS 26 で「やめる」が見えない。.alert にする`);
    }
  }
  for (const f of app.filter((x) => x.name.endsWith('.dart'))) {
    const scopes = blockingScopes(f.src);
    if (!scopes.length) continue;
    for (const h of hits(f.src, /\bmaybePop\s*\(/)) {
      fails.push(`stuck ${f.name}:${h.line} 閉じるのを止める PopScope（${scopes[0].line} 行）と同じファイルの maybePop。もう一度止められて固まる。閉じると決めた後は pop にする`);
    }
    for (const s of scopes) {
      if (s.screen && tests.some((t) => new RegExp(`\\b${s.screen}\\b`).test(t))) continue;
      warns.push(`close ${f.name}:${s.line} ${s.screen ?? '画面'} は閉じるのを止める。何もせずに×・途中で×・端末の戻るで閉じられる test が見つからない（expectCloses）`);
    }
  }
  const uses = app.find((f) => USES_WJ.test(withoutComments(f.src)));
  if (uses && !app.some((f) => STRIPS_WJ.test(withoutComments(f.src)))) {
    const src = withoutComments(uses.src).split('\n');
    const line = src.findIndex((l) => USES_WJ.test(l)) + 1;
    if (!waived(uses.src.split('\n'), line - 1)) {
      fails.push(`spoken ${uses.name}:${line} 見えない字 U+2060 を入れているのに、読み上げへ渡す前に外す所が無い`);
    }
  }
  return { fails, warns, files: app.length };
}

function main([root, ...rest]) {
  if (!root || rest.length) {
    console.error('使い方: node tools/app-check.mjs <アプリの repo の folder>');
    process.exit(2);
  }
  const { fails, warns, files } = check(path.resolve(root));
  for (const f of fails) console.log(`[FAIL] ${f}`);
  for (const w of warns) console.log(`[WARN] ${w}`);
  console.log(`RESULT files=${files} fail=${fails.length} warn=${warns.length}`);
  process.exit(fails.length ? 1 : 0);
}

const real = (p) => { try { return fs.realpathSync(p).toLowerCase(); } catch { return null; } };
if (real(fileURLToPath(import.meta.url)) === real(process.argv[1] ?? '')) {
  try {
    main(process.argv.slice(2));
  } catch (e) {
    console.error(e.message);
    process.exit(2);
  }
}
