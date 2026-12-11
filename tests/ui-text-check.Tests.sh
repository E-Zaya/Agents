#!/usr/bin/env bash
# Regression test for tools/ui-text-check.mjs.
# Most cases hand it a label that breaks a rule and expect exit 1 with the matching [FAIL] line;
# the pass cases make sure short, correct labels are not stopped. Needs node and bash (Linux, macOS, Git Bash).
set -u
repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
check="$repo_root/tools/ui-text-check.mjs"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
fail=0

run() { # run <expect exit> <label> <text the output must contain, or ''> <args...>
  local expect="$1" label="$2" want="$3" out got
  shift 3
  out="$(node "$check" "$@" 2>&1)"; got=$?
  if [ "$got" = "$expect" ] && { [ -z "$want" ] || printf '%s' "$out" | grep -qF -- "$want"; }; then
    echo "[PASS] $label (exit $got)"
  else
    echo "[FAIL] $label: expected exit $expect containing '$want', got $got. output: $out"
    fail=1
  fi
}
file() { printf '%s\n' "$2" > "$work/$1"; printf '%s' "$work/$1"; }

echo '--- pass'
run 0 'short labels in three languages pass' 'fail=0, warn=0' "$(file ok.txt $'# comment\nbutton ja: 保存\nbutton en: Save Draft\nbutton mn: Жишээ оруулах\ntab ja: ホーム\nheading en: Settings\nheading mn: Бүртгэсэн үгс\nheading ja: 今日のレッスン')"
run 0 'a price placeholder counts as one word' 'fail=0' "$(file pay.txt 'button en: Pay {price}')"
run 0 'a label a little over the ideal only warns' 'drop a word' "$(file ideal.txt 'button ja: 最初のレッスンへ')"

echo '--- length'
run 1 'a ja button written as a sentence is stopped' '20字 > 8' "$(file ja-long.txt 'button ja: 変更を保存して次のステップへ進みましょう')"
run 1 'an en button over 3 words is stopped' '4 words > 3' "$(file en-long.txt 'button en: Save all your changes')"
run 1 'an mn button over 3 words is stopped' '5 words > 3' "$(file mn-long.txt 'button mn: Жишээг дээд талбарт бөглөнө үү')"
run 1 'a two-word tab is fine, three is stopped' '3 words > 2' "$(file tab.txt 'tab en: My saved words')"
run 1 'a ja heading over 14 is stopped' '> 14' "$(file head.txt 'heading ja: あなたの毎日をもっと楽しく便利にするアプリ')"
run 1 'half-width counts as half in ja' '9.5字 > 8' "$(file half.txt 'button ja: TypeMonを有効化する')"

echo '--- patterns'
run 1 'a sentence ending is stopped' 'ends like a sentence' "$(file dot.txt 'heading en: Welcome.')"
run 1 'ja polite request is stopped' 'polite sentence' "$(file polite.txt 'button ja: 保存してください')"
run 1 'ja です/ます ending is stopped' 'sentence ending' "$(file desu.txt 'heading ja: 準備できました')"
run 1 'click here is stopped' 'gesture' "$(file click.txt 'button en: Click here')"
run 1 'mn "press" is stopped' 'gesture' "$(file press.txt 'button mn: Энд дарна уу')"
run 1 'arrow is stopped' 'arrow' "$(file arrow.txt 'button en: Start →')"
run 1 'word — fragment is stopped' 'fragment' "$(file dash.txt 'heading en: Pricing — simple and fair')"
run 1 'emoji is stopped' 'emoji' "$(file emoji.txt 'button ja: 保存 ✨')"
run 0 'a purpose clause warns' 'explains the purpose' "$(file purpose.txt 'button mn: Хадгалахын тулд')"

echo '--- files'
run 1 'json keys decide the kind; other keys are skipped' 'settings.saveButton button ja' "$(file app.ja.json '{"settings":{"saveButton":"変更内容を保存してください","body":"これは本文なので長くても数えない、説明はここに書く。"}}')"
run 0 'arb metadata is skipped and language comes from the name' 'ui-text: 1 labels, fail=0' "$(file app_mn.arb '{"@@locale":"mn","homeTitle":"Нүүр","@homeTitle":{"description":"tab"}}')"
run 1 'json without a language is stopped' 'unknown language' "$(file strings.json '{"okButton":"OK"}')"
run 1 'a malformed line is stopped' 'expected' "$(file bad.txt 'just some text')"

exit $fail
