#!/usr/bin/env bash
# SessionStart フック：あるものだけを注入する。
# STATE.md は複数セッション作業のときだけ使うので、無くても警告しない（rules/global.md §4）。
# stdout がそのまま Claude のコンテキストになる。失敗しても止めない（常に exit 0）。
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ZAYA="${ZAYA_DIR:-$(cd "$SCRIPT_DIR/.." && pwd)}"
PROJ="${CLAUDE_PROJECT_DIR:-$PWD}"
NAME="$(basename "$PROJ")"

echo "## zaya: セッション開始コンテキスト（$NAME）"

# STATE.md は「あれば出す」。無い場合は何も言わない
if [ -f "$PROJ/STATE.md" ]; then
  echo "### STATE.md"
  cat "$PROJ/STATE.md"
fi

# 前回ノート：このプロジェクト名に一致する最新（部分一致だと time-attendance が time-attendance-app を拾う） → 無ければ全体の最新
last_note="$(ls -1 "$ZAYA"/notes/*-"$NAME".md 2>/dev/null | sort | tail -n 1)"
[ -z "$last_note" ] && last_note="$(ls -1 "$ZAYA"/notes/*.md 2>/dev/null | grep -v example | sort | tail -n 1)"
if [ -n "$last_note" ]; then
  echo "### 前回の Learning Note（$(basename "$last_note")）の「次回の最初の一手」"
  awk '/^## 次回の最初の一手/{f=1;next} f' "$last_note"
fi

echo "### 原則集（直近5件）"
grep -E '^- [0-9]{4}-' "$ZAYA/principles.md" 2>/dev/null | grep -v '~~' | tail -n 5

echo "### 未対策の問題（problems.md）"
grep -E '^\| [0-9]{4}-' "$ZAYA/problems.md" 2>/dev/null | grep -viE '\| *(済|done|完了) *\|$' | tail -n 3

exit 0
