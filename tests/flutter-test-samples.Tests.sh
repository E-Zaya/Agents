#!/usr/bin/env bash
# Runs templates/flutter-test in a throwaway Flutter project: every sample check must fail on the broken screen and pass on the fixed one.
# Where Flutter is missing the cases are reported as [SKIP] (not as a pass).
set -u
repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
if ! command -v flutter >/dev/null; then
  echo '[SKIP] flutter is not installed: the sample checks did not run (未検証)'
  exit 0
fi
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir "$work/test"
cp "$repo_root"/templates/flutter-test/*.dart "$work/test/"
cat > "$work/pubspec.yaml" <<'YAML'
name: sample_checks
publish_to: none
environment:
  sdk: ^3.10.0
dependencies:
  flutter:
    sdk: flutter
dev_dependencies:
  flutter_test:
    sdk: flutter
flutter:
  uses-material-design: true
YAML
# A leave that keeps pumping after its last tap must end with the stuck reason, not hang the run.
# It is a file of its own because the unfinished pump also fails every test after it in the same file.
mkdir "$work/stuck"
cat > "$work/stuck/pump_after_tap_test.dart" <<'DART'
// ignore_for_file: deprecated_member_use
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import '../test/app_checks.dart';
import '../test/app_checks_test.dart' show QuizScreen;

void main() => testWidgets('pump after the last tap', (tester) async {
  final nav = GlobalKey<NavigatorState>();
  Future<void> leave() async {
    await tester.tap(find.byIcon(Icons.close));
    await run(tester, 300);
  }
  await expectCloses(
    tester,
    open: () async {
      await tester.pumpWidget(MaterialApp(navigatorKey: nav, home: const Text('home')));
      nav.currentState!.push(MaterialPageRoute<void>(builder: (_) => const QuizScreen(stuck: true)));
      await run(tester, 600);
    },
    screen: find.byType(QuizScreen),
    ways: {'何もせずに×': leave, '途中で×': leave, '端末の戻る': () => systemBack(tester)},
  );
});
DART
cd "$work" && flutter analyze && flutter test -r expanded || exit 1
out="$(timeout 120 flutter test -r expanded stuck/pump_after_tap_test.dart 2>&1)"
code=$?
if [ "$code" -eq 1 ] && grep -q '「何もせずに×」で、閉じる所と止める所が回り続けて固まる' <<<"$out"; then
  echo '[PASS] pumping after the last tap on a stuck screen fails with the reason instead of hanging'
else
  echo "[FAIL] pumping after the last tap on a stuck screen (exit $code; 124 = hung)"
  tail -30 <<<"$out"
  exit 1
fi
