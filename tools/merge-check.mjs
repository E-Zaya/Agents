#!/usr/bin/env node
// merge の前に rules/automation.md 1節・3節のうち機械で見られる所を確かめる（依存なし、Node 18+）。
// GitHub は `gh api` の GET だけで読む。何も書き込まない。merge もしない。
//
//   node tools/merge-check.mjs <owner>/<repo> <PR番号>            一言なしで merge してよいか
//   node tools/merge-check.mjs <owner>/<repo> <PR番号> --body     PR を作った直後: 名前と署名だけ見る（3節）
//   node tools/merge-check.mjs <owner>/<repo> <PR番号> --no-checks  Actions の無い repo で、check が1つも無いことを通す
//
// 終了コード: 0 = 見た範囲では止まる理由が無い / 1 = 止まって聞く（理由を出す）/ 2 = 読めなかった
//
// 限界（必ず読む）:
// - お金・サインイン・セキュリティは「ファイルの path の名前」で拾う。名前に出ない変更は拾えない。
//   0 が出ても diff を読んで判断する決まり（automation.md 1節 4）は残る。1 が出たら、名前だけの一致でも聞く。
// - 「適用済みの migration」かどうかは分からない。既にある migration ファイルの変更・削除は全部止める。
// - 「必須の check」は branch protection を読めないので分からない。head の check が全部 green であることを求める。
// - squash の message は merge のときに自分で渡すものなので、ここでは見られない。渡す前に同じ語で確かめる。
// - 語の一覧は hooks/signature-words.sh。列挙は必ず漏れる（README「AI 署名を止める」）。

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const WORDS_FILE = path.join(here, '..', 'hooks', 'signature-words.sh');

/** hooks/signature-words.sh の `名前='a|b'` を読む。読めなければ throw（黙って空の一覧で通さない）。 */
export function loadWords(file = WORDS_FILE) {
  const text = fs.readFileSync(file, 'utf8');
  const pick = (name) => {
    const m = text.match(new RegExp(`^${name}='([^'\\n]+)'\\s*$`, 'm'));
    if (!m) throw new Error(`${file} に ${name}='…' の行が無い`);
    return m[1];
  };
  return { vendors: pick('vendors'), trailers: pick('trailers') };
}

/** 署名の形を探す。見つけた理由の配列を返す（無ければ空）。hooks/pre-tool-guard.sh の find_signature と同じ形に、link と attribution を足したもの。 */
export function findSignatures(text, words) {
  const t = String(text ?? '');
  const { vendors, trailers } = words;
  const found = [];
  const add = (re, why) => {
    const m = t.match(re);
    if (m) found.push(`${why}: 「${m[0].trim().slice(0, 80)}」`);
  };
  add(new RegExp(`^[ \\t>*_-]*(${trailers})[ \\t]*:[^<\\n]*(${vendors})[^\\n]*`, 'im'), 'AI の署名トレーラー');
  add(/^[ \t>*_-]*(claude|ai)-session[ \t]*:[^\n]*/im, 'Session 行');
  add(new RegExp(`generated (with|by)[^\\n]*(${vendors})[^\\n]*`, 'i'), '「Generated with / by」行');
  add(new RegExp(`\\u{1F916}[^\\n]*(${vendors})[^\\n]*`, 'iu'), '🤖 の署名');
  add(/claude-projects-attribution[^\n]*/i, 'attribution のコメント');
  add(/https?:\/\/(www\.)?(claude\.ai|claude\.com\/claude-code|chatgpt\.com|chat\.openai\.com)[^\s)>\]]*/i, 'AI の道具への link');
  return found;
}

/** 署名の形ではないが、語そのものが出ている所（知らせるだけ。Claude API を直す PR は本文に claude と書く）。 */
export function mentionsVendor(text, words) {
  const m = String(text ?? '').match(new RegExp(`\\b(${words.vendors})\\b`, 'i'));
  return m ? m[0] : null;
}

/** branch 名が「ベンダー語/…」で始まるか。hooks/pre-tool-guard.sh の ai_branch と同じ。 */
export function aiBranch(name, words) {
  return new RegExp(`^(${words.vendors})/`, 'i').test(String(name ?? '').replace(/^refs\/heads\//, ''));
}

// path の名前で拾う区分。区切り（/ _ . -）に挟まれた語だけを見る（design-tokens や useSession を拾わないため）。
// 足す・外すときは tests/merge-check.Tests.mjs に「拾う例」と「拾わない例」を1つずつ足す。
const seg = (words) => new RegExp(`(^|[/_.-])(${words})([/_.-]|$)`, 'i');
export const SENSITIVE = [
  { kind: 'お金', re: seg('billing|payments?|prices?|pricing|invoices?|ledger|payroll|salary|qpay|socialpay|e-?barimt|tax|vat|bank|tdb|accounting') },
  { kind: 'サインイン', re: seg('auth|oauth|sessions?|invites?|sign-?in|log-?in|passwords?|passkeys?|webauthn|(access|api|auth|refresh)[-_]?tokens?') },
  {
    kind: 'セキュリティ',
    re: new RegExp(
      [
        '(^|/)\\.github/',
        '(^|/)\\.githooks/',
        '(^|/)git-hooks/',
        '(^|/)hooks/[^/]+\\.(sh|ps1)$',
        '(^|/)\\.claude/',
        '(^|/)settings[^/]*\\.json$',
        '(^|/)CODEOWNERS$',
        '(^|/)\\.env',
        '(^|[/_.-])(secrets?|permissions?|rls|row-?security|guards?)([/_.-]|$)',
        '(^|/)scripts/(check-|lint-)',
        '\\.dependency-cruiser',
        '(^|/)rules/automation\\.md$',
        '(^|/)(install|doctor)\\.ps1$',
        '(^|/)tools/merge-check\\.mjs$',
      ].join('|'),
      'i',
    ),
  },
];
const MIGRATION = /(^|\/)(migrations?|drizzle)\/.+\.sql$|(^|\/)schema\/[^/]+\.sql$/i;
const DANGEROUS_SQL = /\bDROP\b|\bDISABLE\s+TRIGGER\b/i;

/** 1ファイルを区分する。止める理由の配列を返す。 */
export function classifyFile(file) {
  const name = file.filename ?? '';
  const names = [name, file.previous_filename].filter(Boolean);
  const reasons = [];
  if (names.some((n) => MIGRATION.test(n))) {
    if (file.status !== 'added') {
      reasons.push(`既にある migration を${file.status === 'removed' ? '消して' : '変えて'}いる（${file.status}）`);
    } else if (typeof file.patch !== 'string') {
      reasons.push('新しい migration の中身を読めなかった（patch が無い）。DROP が無いことを自分で確かめる');
    } else {
      const added = file.patch.split('\n').filter((l) => l.startsWith('+') && !l.startsWith('+++'));
      const bad = added.find((l) => DANGEROUS_SQL.test(l.replace(/--.*$/, '')));
      if (bad) reasons.push(`新しい migration に DROP か DISABLE TRIGGER がある: ${bad.slice(1).trim().slice(0, 80)}`);
    }
  }
  for (const { kind, re } of SENSITIVE) {
    if (names.some((n) => re.test(n))) reasons.push(`${kind}に関わる名前`);
  }
  return reasons;
}

const GREEN = new Set(['success', 'skipped', 'neutral']);

/**
 * 集めたものから判定する（network なし）。
 * snapshot: { pr, commits, files, checkRuns, statuses, comments }
 * 返り値: { stops: string[], passes: string[], notes: string[] }
 */
export function evaluate(snapshot, { bodyOnly = false, noChecks = false, words = loadWords() } = {}) {
  const { pr, commits = [], files = [], checkRuns = [], statuses = [], comments = [] } = snapshot;
  const stops = [];
  const passes = [];
  const notes = [];

  // --- 名前と署名（automation.md 1節 3、3節）
  const before = stops.length;
  const branch = pr.head?.ref ?? '';
  if (aiBranch(branch, words)) stops.push(`branch 名が AI・ツールの名前で始まる: ${branch}`);
  for (const [where, text] of [['PR の title', pr.title], ['PR の本文', pr.body]]) {
    for (const why of findSignatures(text, words)) stops.push(`${where}に${why}`);
  }
  for (const c of commits) {
    const short = String(c.sha ?? '').slice(0, 7);
    for (const why of findSignatures(c.commit?.message, words)) stops.push(`commit ${short} の message に${why}`);
    for (const who of ['author', 'committer']) {
      const name = c.commit?.[who]?.name ?? '';
      const email = c.commit?.[who]?.email ?? '';
      if (mentionsVendor(name, words) || /noreply@anthropic\.com$/i.test(email)) {
        stops.push(`commit ${short} の ${who} が AI の名前: ${name} <${email}>`);
      }
    }
  }
  const mine = pr.user?.login;
  for (const c of comments) {
    if (mine && c.user?.login !== mine) continue; // 他人の comment は直せないし、直さない
    for (const why of findSignatures(c.body, words)) stops.push(`自分の comment（${c.html_url ?? c.id}）に${why}`);
  }
  if (stops.length === before) passes.push(`名前と署名: branch・title・本文・commit ${commits.length}件・自分の comment に署名の形が無い`);
  const word = mentionsVendor(pr.title, words) ?? mentionsVendor(pr.body, words);
  if (word) notes.push(`title か本文に語「${word}」がある。署名でなく中身の話なら問題ない。読んで確かめる`);

  if (bodyOnly) return { stops, passes, notes };

  // --- PR の状態
  if (pr.state !== 'open') stops.push(`PR が open でない: ${pr.state}${pr.merged ? '（merge 済み）' : ''}`);
  if (pr.draft) stops.push('PR が Draft');
  if (pr.mergeable === false) stops.push('main と conflict している');

  // --- checks（1節 1）
  const notGreen = checkRuns.filter((r) => r.status !== 'completed' || !GREEN.has(r.conclusion));
  const badStatus = statuses.filter((s) => s.state !== 'success');
  if (notGreen.length || badStatus.length) {
    for (const r of notGreen) stops.push(`check「${r.name}」が green でない: ${r.status === 'completed' ? r.conclusion : r.status}`);
    for (const s of badStatus) stops.push(`status「${s.context}」が green でない: ${s.state}`);
  } else if (checkRuns.length + statuses.length === 0) {
    if (noChecks) passes.push('checks: この repo には check が無い（--no-checks）');
    else stops.push('head に check が1つも無い。まだ始まっていないか、Actions の無い repo（その場合は --no-checks）');
  } else {
    passes.push(`checks: head ${String(pr.head?.sha ?? '').slice(0, 7)} の ${checkRuns.length + statuses.length}件がすべて green`);
  }

  // --- 触ったファイル（1節 4）
  const beforeFiles = stops.length;
  if (pr.changed_files != null && pr.changed_files !== files.length) {
    stops.push(`ファイルの一覧を全部読めなかった（PR は ${pr.changed_files}件、読めたのは ${files.length}件）`);
  }
  for (const f of files) {
    for (const why of classifyFile(f)) stops.push(`${f.filename}: ${why}`);
  }
  if (stops.length === beforeFiles) {
    passes.push(`ファイル ${files.length}件: お金・サインイン・セキュリティの名前と、migration の変更・削除・DROP が無い`);
    notes.push('名前に出ない変更は拾えない。diff を読んで、お金・サインイン・セキュリティに触れていないことを確かめる（automation.md 1節 4）');
  }
  return { stops, passes, notes };
}

/** `gh api` で GET する。配列の endpoint は page を最後まで読む。 */
export function ghGet(apiPath, { run = spawnSync } = {}) {
  const res = run('gh', ['api', '-H', 'Accept: application/vnd.github+json', apiPath], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (res.error) throw new Error(`gh を実行できない: ${res.error.message}`);
  if (res.status !== 0) throw new Error(`gh api ${apiPath} → ${String(res.stderr || res.stdout).trim().slice(0, 300)}`);
  return JSON.parse(res.stdout);
}

function getAll(api, apiPath, pick = (j) => j, maxPages = 30) {
  const out = [];
  const join = apiPath.includes('?') ? '&' : '?';
  for (let page = 1; page <= maxPages; page += 1) {
    const items = pick(api(`${apiPath}${join}per_page=100&page=${page}`)) ?? [];
    out.push(...items);
    if (items.length < 100) return out;
  }
  throw new Error(`${apiPath}: ${maxPages} ページで終わらなかった`);
}

/** PR の今を GitHub から読む。api は path を受けて JSON を返す関数（test で差し替える）。 */
export function collect(repo, number, { api = ghGet, bodyOnly = false } = {}) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error(`repo は owner/name の形で: ${repo}`);
  if (!/^\d+$/.test(String(number))) throw new Error(`PR 番号が数字でない: ${number}`);
  const base = `repos/${repo}`;
  const pr = api(`${base}/pulls/${number}`);
  const commits = getAll(api, `${base}/pulls/${number}/commits`);
  const comments = [
    ...getAll(api, `${base}/issues/${number}/comments`),
    ...getAll(api, `${base}/pulls/${number}/comments`),
    ...getAll(api, `${base}/pulls/${number}/reviews`),
  ];
  if (bodyOnly) return { pr, commits, comments };
  const files = getAll(api, `${base}/pulls/${number}/files`);
  const sha = pr.head.sha;
  const checkRuns = getAll(api, `${base}/commits/${sha}/check-runs`, (j) => j.check_runs);
  const statuses = api(`${base}/commits/${sha}/status`).statuses ?? [];
  return { pr, commits, files, checkRuns, statuses, comments };
}

export function report({ stops, passes, notes }, { bodyOnly = false } = {}) {
  const lines = [];
  for (const p of passes) lines.push(`[PASS] ${p}`);
  for (const s of stops) lines.push(`[STOP] ${s}`);
  for (const n of notes) lines.push(`[NOTE] ${n}`);
  const verdict = stops.length ? 'ask' : 'ok';
  lines.push(bodyOnly ? `RESULT body=${stops.length ? 'fix' : 'clean'} stops=${stops.length}` : `RESULT merge=${verdict} stops=${stops.length}`);
  return lines.join('\n');
}

function main(argv) {
  const flags = new Set(argv.filter((a) => a.startsWith('--')));
  const [repo, number] = argv.filter((a) => !a.startsWith('--'));
  const unknown = [...flags].filter((f) => !['--body', '--no-checks'].includes(f));
  if (!repo || !number || unknown.length) {
    console.error('使い方: node tools/merge-check.mjs <owner>/<repo> <PR番号> [--body] [--no-checks]');
    process.exit(2);
  }
  const bodyOnly = flags.has('--body');
  const snapshot = collect(repo, number, { bodyOnly });
  const result = evaluate(snapshot, { bodyOnly, noChecks: flags.has('--no-checks') });
  console.log(`${repo}#${number} head ${String(snapshot.pr.head?.sha ?? '').slice(0, 7)}（${snapshot.pr.head?.ref}）`);
  console.log(report(result, { bodyOnly }));
  process.exit(result.stops.length ? 1 : 0);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    main(process.argv.slice(2));
  } catch (e) {
    console.error(e.message);
    process.exit(2);
  }
}
