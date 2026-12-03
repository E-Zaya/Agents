# shellcheck shell=bash
# AI 署名の判定に使う語。ここだけを直す。
# 読むのは hooks/pre-tool-guard.sh・git-hooks/commit-msg（source する）と tools/merge-check.mjs（文字列として読む）。
# 2つのフックに同じ列挙を書くと、片方だけ直したときに判定がずれるので、1つにした。
#
# 書き方の決まり（tools/merge-check.mjs が正規表現で読むので崩さない）:
# - 1行に `名前='a|b|c'`。単引用符、改行なし、値の中に単引用符を入れない。
# - 値は grep -E の選択肢。小文字で書く（照合は大文字小文字を区別しない）。
#
# 列挙は必ず漏れる（README「AI 署名を止める」）。足すのは実際に出た語だけ。
vendors='claude|anthropic|gpt|chatgpt|openai|codex|copilot|gemini|cursor|cowork|windsurf|devin|aider|cline|tabnine|sourcegraph|cody'
trailers='co-authored-by|co-authored by|signed-off-by|assisted-by|authored-by|generated-by|created-by|written-by|reviewed-by|tested-by|helped-by|suggested-by|on-behalf-of'
