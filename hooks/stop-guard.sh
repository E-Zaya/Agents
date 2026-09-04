#!/usr/bin/env bash
# Stop フック（決定的版）：最後の回答に Learning Note（"LN:" 行）が無ければ止めさせない。
# settings.example.json の prompt 型 Stop フックの代わりに使える（どちらか一方）。
# 不確実なときは必ず exit 0（誤って作業を止めないため）。
command -v jq >/dev/null 2>&1 || exit 0
INPUT="$(cat)"

# 連続ブロックの無限ループ防止（Claude Code が渡すフラグ）
[ "$(echo "$INPUT" | jq -r '.stop_hook_active // false')" = "true" ] && exit 0

TRANSCRIPT="$(echo "$INPUT" | jq -r '.transcript_path // empty')"
[ -f "$TRANSCRIPT" ] || exit 0

LAST="$(jq -r 'select(.type=="assistant") | .message.content[]? | select(.type=="text") | .text' "$TRANSCRIPT" 2>/dev/null | tail -n 40)"
[ -z "$LAST" ] && exit 0

# 質問だけで終わった回答（末尾が ? / ？）は対象外
if echo "$LAST" | tail -n 1 | grep -qE '[?？]$'; then exit 0; fi

if ! echo "$LAST" | grep -qE '^LN: \[(決定|原因|概念|予測)\]'; then
  jq -n '{decision:"block", reason:"回答の末尾に Learning Note が無い。LN: [決定|原因|概念|予測] 一言 — なぜ重要か を1〜3行付けてから終えること（rules/learning-note.md）。"}'
  exit 0
fi
exit 0
