// tools/app-check.mjs の確認。仮の repo を作って流す。
//   node tests/app-check.Tests.mjs
// 決まりを破った形で止まることと、普段の書き方を止めないことの両方を見る。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const tool = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'tools', 'app-check.mjs');
let passed = 0;
let failed = 0;
function test(name, fn) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'app-check-'));
  try {
    fn((files) => {
      for (const [name, text] of Object.entries(files)) {
        fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
        fs.writeFileSync(path.join(root, name), text);
      }
      const r = spawnSync(process.execPath, [tool, root], { encoding: 'utf8' });
      return { code: r.status, out: r.stdout + r.stderr };
    });
    passed += 1;
    console.log(`[PASS] ${name}`);
  } catch (e) {
    failed += 1;
    console.log(`[FAIL] ${name}\n       ${e.message}`);
    process.exitCode = 1;
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}
const stops = (r, re) => { assert.equal(r.code, 1, r.out); assert.match(r.out, re); };
const clean = (r) => { assert.equal(r.code, 0, r.out); assert.match(r.out, /fail=0/); };

const quiz = (close, canPop = 'false') => `class QuizScreen extends StatefulWidget {}
class _QuizScreenState extends State<QuizScreen> {
  Widget build(BuildContext context) => PopScope(
    onPopInvokedWithResult: (didPop, _) { if (!didPop) _quit(); },
    canPop: ${canPop},
    child: IconButton(onPressed: _quit),
  );
  void _quit() => Navigator.of(context).${close}();
}
`;

test('confirmationDialog stops with its line', (run) => {
  stops(run({ 'ios/A.swift': 'Button("x")\n  .confirmationDialog("消す？", isPresented: $a) {}\n' }), /dialog ios\/A\.swift:2/);
});
test('confirmationDialog in a comment, a test or a type-check shim is not stopped', (run) => {
  clean(run({
    'ios/A.swift': '// .confirmationDialog( は iOS 26 で狭い\nlet url = "https://example.com" // .confirmationDialog(\n.alert("消す？", isPresented: $a) {}\n',
    'ios/AppUITests/B.swift': '.confirmationDialog("x")\n',
    'scripts/shim/C.swift': 'func a() { .confirmationDialog("x") }\n',
  }));
});
test('a string that holds // does not hide the call after it', (run) => {
  stops(run({ 'ios/A.swift': 'Link("https://example.com").confirmationDialog("x", isPresented: $a) {}\n' }), /dialog/);
});
test('a kept line needs a reason', (run) => {
  clean(run({ 'ios/A.swift': '// app-check: ok iPad だけの画面で、外を押して閉じる\n.confirmationDialog("x")\n' }));
  stops(run({ 'ios/A.swift': '// app-check: ok\n.confirmationDialog("x")\n' }), /dialog/);
});
test('maybePop next to a blocking PopScope stops, pop does not', (run) => {
  stops(run({ 'lib/quiz.dart': quiz('maybePop') }), /stuck lib\/quiz\.dart:8/);
  clean(run({ 'lib/quiz.dart': quiz('pop') }));
});
test('a PopScope that only sometimes blocks counts, one that never blocks does not', (run) => {
  stops(run({ 'lib/quiz.dart': quiz('maybePop', '!_dirty') }), /stuck/);
  clean(run({ 'lib/quiz.dart': quiz('maybePop', 'true') }));
});
test('maybePop in a screen without PopScope is everyday code', (run) => {
  clean(run({ 'lib/a.dart': 'onTap: () => Navigator.of(context).maybePop(),\n' }));
});
test('a blocking screen without a closing test is named, and the test clears it', (run) => {
  const before = run({ 'lib/quiz.dart': quiz('pop'), 'test/other_test.dart': 'QuizScreen();\n' });
  assert.equal(before.code, 0);
  assert.match(before.out, /\[WARN\] close lib\/quiz\.dart:3 QuizScreen/);
  assert.match(run({ 'test/close_test.dart': 'await expectCloses(tester, open: QuizScreen());\n' }).out, /warn=0/);
});
test('U+2060 without a place that removes it stops, as an escape and as the bare character', (run) => {
  stops(run({ 'lib/a.dart': "String keep(String s) => s.split('').join('\\u2060');\n" }), /spoken lib\/a\.dart:1/);
  stops(run({ 'lib/a.dart': "String keep(String s) => s.split('').join('\u2060');\n" }), /spoken/);
});
test('collapsing two U+2060 into one is not removing it; replacing it with nothing is', (run) => {
  const keep = "String keep(String s) => s.split('').join('\\u2060').replaceAll('\\u2060\\u2060', '\\u2060');\n";
  stops(run({ 'lib/a.dart': keep }), /spoken/);
  clean(run({ 'lib/a.dart': `${keep}String plain(String s) => s.replaceAll('\\u2060', '');\n` }));
});
test('Swift: the same check reads \\u{2060}', (run) => {
  const keep = 'let a = parts.joined(separator: "\\u{2060}")\n';
  stops(run({ 'ios/F.swift': keep }), /spoken ios\/F\.swift:1/);
  clean(run({ 'ios/F.swift': `${keep}let b = a.replacingOccurrences(of: "\\u{2060}", with: "")\n` }));
});
test('a folder without app code is an error, not a pass', (run) => {
  assert.equal(run({ 'README.md': 'x' }).code, 2);
});

console.log(`RESULT pass=${passed} fail=${failed}`);
