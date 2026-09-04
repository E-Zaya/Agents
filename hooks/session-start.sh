#!/usr/bin/env bash
# SessionStart フック：状態と前回の「次の一手」を毎回コンテキストに注入する（rules/global.md §5）
# stdout がそのまま Claude のコンテキストになる。失敗しても止めない（常に exit 0）。
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ZAYA="${ZAYA_DIR:-$(cd "$SCRIPT_DIR/.." && pwd)}"
PROJ="${CLAUDE_PROJECT_DIR:-$PWD}"
NAME="$(basename "$PROJ")"

echo "## zaya: セッション開始コンテキスト（$NAME）"

if [ -f "$PROJ/STATE.md" ]; then
  echo "### STATE.md"
  cat "$PROJ/STATE.md"
else
  echo "STATE.md がありません。$ZAYA/templates/STATE.md からプロジェクト直下に作ってから作業を始めること。"
fi

# 前回ノート：このプロジェクト名を含む最新 → 無ければ全体の最新
last_note="$(ls -1 "$ZAYA"/notes/*"$NAME"*.md 2>/dev/null | sort | tail -n 1)"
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
