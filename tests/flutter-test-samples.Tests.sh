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
cd "$work" && flutter analyze && flutter test -r expanded
