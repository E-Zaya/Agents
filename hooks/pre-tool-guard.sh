#!/usr/bin/env bash
# PreToolUse フック：rules/global.md §0-5 と「自動で走る workflow を入れない」を、お願いでなく機械で止める。
# 止めたら exit 2。stderr の理由が Claude に返り、ツールは実行されない。
#
# 止めるもの:
#  (a) AI 署名（Co-Authored-By: Claude / Claude-Session: / Generated with Claude Code / 🤖 …）が入った
#      git commit・merge・tag、push 前のコミット、GitHub MCP の PR 本文・コミットメッセージ。
#      作者・コミッター名が AI（git config user.name=Claude など）のままの commit・merge・push も止める。
#      push 先の branch 名が AI・ツールの名前で始まるもの（claude/… など）も止める。branch の削除は止めない。
#  (b) .github/workflows/ への書き込み（Write/Edit、GitHub MCP の push_files・create_or_update_file、
#      workflow を足す・変える git commit・push）。削除は止めない。
#
# 設計上の制約（必ず読む）:
# 1) 依存ゼロの bash + grep。Windows の Git Bash に jq は無い。入力 JSON は文字列のまま照合する。
# 2) 壊れたら開く（exit 0）。git が無い・repo でない・入力が読めないときは止めない。
#    これは事故防止であって保証ではない（README「AI 署名を止める」と同じ立場）。
# 3) 署名・ベンダー語の列挙は hooks/signature-words.sh に1つだけ置く（git-hooks/commit-msg も同じファイルを読む）。
#    そのファイルが読めないときは、語を使う検査 (a) だけが 2) と同じく開く。(b) は語を使わないので動き続ける。
# 4) Bash は「git commit/merge/tag/push、gh pr/api」を含むコマンドだけ見る。それ以外の
#    コマンドに署名の文字列が出てきても止めない（grep で探す・説明を書く、などを邪魔しない）。

input="$(cat)" || exit 0
[ -n "$input" ] || exit 0

words="$(cd "$(dirname "${BASH_SOURCE[0]}")" 2>/dev/null && pwd)/signature-words.sh"
[ -r "$words" ] && . "$words"
words_ok=1
if [ -z "${vendors:-}" ] || [ -z "${trailers:-}" ]; then
  words_ok=0
  echo "zaya pre-tool-guard: hooks/signature-words.sh が読めないので、署名と branch 名の検査をしていない。" >&2
fi
export LC_ALL=C   # locale に関係なく byte 単位で照合する（Windows の Shift_JIS 系では grep が 🤖 を binary 扱いして署名を見逃した）
robot=$'\xf0\x9f\xa4\x96'   # 🤖 を UTF-8 で。JSON 側の 🤖 も別に見る

block() {
  echo "zaya pre-tool-guard: $1" >&2
  exit 2
}

# JSON の文字列値を1つ取り出す（エスケープはそのまま）。見つからなければ空。
json_str() {
  printf '%s' "$input" | grep -oE "\"$1\"[[:space:]]*:[[:space:]]*\"([^\"\\\\]|\\\\.)*\"" | head -n 1 \
    | sed -E "s/^\"$1\"[[:space:]]*:[[:space:]]*\"//; s/\"$//"
}

# 署名があれば理由を返す。JSON 文字列でも生テキストでも使えるように、行の切れ目は
# 実際の改行と JSON の \n（バックスラッシュ）の両方で切る。
find_signature() {
  [ "$words_ok" = 1 ] || return 0
  printf '%s' "$1" | grep -qiE "(${trailers})[[:space:]]*:[^<\\\\]*(${vendors})" && { echo 'AI の署名トレーラー（Co-Authored-By: Claude など）'; return; }
  printf '%s' "$1" | grep -qiE '(claude|ai)-session[[:space:]]*:' && { echo 'Claude-Session: 行'; return; }
  printf '%s' "$1" | grep -qiE "generated with[^\\\\]*(${vendors})" && { echo '「Generated with Claude Code」行'; return; }
  printf '%s' "$1" | grep -qiE "(${robot}|\\\\ud83e\\\\udd16)[^\\\\]*(${vendors})" && { echo '🤖 の署名'; return; }
}

# git の ident（"Name <mail> 時刻"）の名前部分に AI ベンダー語があれば真。メールは見ない（commit-msg と同じ）。
ai_ident() {
  [ "$words_ok" = 1 ] || return 1
  printf '%s' "${1%%<*}" | grep -qiE "(${vendors})"
}

# branch 名（refs/heads/ は外して見る）が「ベンダー語/…」で始まれば真。claude/fix-x は真、fix-claude-timeout や feat/claude-api は偽。
ai_branch() {
  local name="${1#refs/heads/}"
  [ "$words_ok" = 1 ] || return 1
  [ -n "$name" ] && printf '%s' "$name" | grep -qiE "^(${vendors})/"
}

tool="$(json_str tool_name)"
cwd="$(json_str cwd | sed 's/\\\\/\\/g')"
[ -n "$cwd" ] && cd "$cwd" 2>/dev/null

workflow_path='\.github[/\\]+workflows[/\\]'

case "$tool" in
  Write|Edit|MultiEdit|NotebookEdit)
    path="$(json_str file_path)"; [ -z "$path" ] && path="$(json_str notebook_path)"
    if printf '%s' "$path" | grep -qE "$workflow_path"; then
      block ".github/workflows/ には書かない（GitHub Actions に自動で走る workflow を入れない決まり。Actions の分数は手動の build 専用）。必要ならユーザーに頼むこと: $path"
    fi
    exit 0
    ;;

  mcp__github__*)
    case "$tool" in
      *push_files|*create_or_update_file)
        if printf '%s' "$input" | grep -qE "\"path\"[[:space:]]*:[[:space:]]*\"[^\"]*${workflow_path}"; then
          block ".github/workflows/ にファイルを置かない（自動で走る workflow を入れない決まり）。"
        fi
        ;;
    esac
    # branch を作る・そこへ書く呼び出しだけ見る（読むだけの呼び出しは止めない）。head は owner:branch の形もある。
    case "$tool" in
      *create_branch|*create_pull_request|*push_files|*create_or_update_file)
        for field in branch head; do
          value="$(json_str "$field")"
          ai_branch "${value##*:}" && block "$tool の $field が AI・ツールの名前で始まる branch（$value）。変更内容だけの名前にすること（§0-5）。"
        done
        ;;
    esac
    for field in body message commit_message commit_title title; do
      value="$(json_str "$field")"
      [ -z "$value" ] && continue
      why="$(find_signature "$value")"
      [ -n "$why" ] && block "$tool の $field に $why が入っている。消してから送り直すこと（作者はユーザー本人。§0-5）。"
    done
    exit 0
    ;;

  Bash) ;;
  *) exit 0 ;;
esac

cmd="$(json_str command)"
# JSON の escape を戻したもの（\n は改行、\t は空白、\" は "）。2行目以降の git を見るためと、push 先を読むために使う。
dcmd="$(printf '%s' "$cmd" | sed -E 's/\\\\/\x01/g; s/\\n/\n/g; s/\\[tr]/ /g; s/\\"/"/g; s/\x01/\\/g' 2>/dev/null)"
[ -n "$dcmd" ] || dcmd="$cmd"
printf '%s' "$dcmd" | grep -qE '(^|[^[:alnum:]_-])(git([[:space:]]+(-[cC][[:space:]]+[^[:space:]]+|--no-pager))*[[:space:]]+(commit|merge|tag|push|cherry-pick|revert|rebase|am)|gh[[:space:]]+(pr|api))([^[:alnum:]_-]|$)' || exit 0

# --- (a) コマンドに直接書かれた署名（-m の本文、heredoc、gh pr create --body など）
why="$(find_signature "$cmd")"
[ -n "$why" ] && block "コマンドに $why が入っている。消してから実行し直すこと（作者はユーザー本人。§0-5）。"

git rev-parse --git-dir >/dev/null 2>&1 || exit 0

has() { printf '%s' "$cmd" | grep -qE "$1"; }
committing='git([[:space:]]+(-[cC][[:space:]]+[^[:space:]]+|--no-pager))*[[:space:]]+(commit|merge|cherry-pick|revert|rebase|am)([^[:alnum:]_-]|$)'
pushing='git([[:space:]]+(-[cC][[:space:]]+[^[:space:]]+|--no-pager))*[[:space:]]+push([^[:alnum:]_-]|$)'

# --- (a) 新しく作るコミットの作者・コミッター名
if has "$committing"; then
  override="$(printf '%s' "$cmd" | grep -oE '(--author[= ][^[:space:]]+|user\.name=[^[:space:]]+|GIT_(AUTHOR|COMMITTER)_NAME=[^[:space:]]+)' | head -n 3)"
  if [ -n "$override" ]; then
    printf '%s' "$override" | grep -qiE "(${vendors})" && block "作者名に AI の名前を指定している: $override"
  else
    for who in GIT_AUTHOR_IDENT GIT_COMMITTER_IDENT; do
      ident="$(git var "$who" 2>/dev/null)" || continue
      ai_ident "$ident" && block "git の作者名が AI のまま（${ident%%<*}）。先に git config user.name / user.email をユーザー本人にすること（作者はユーザー本人。§0-5）。"
    done
  fi
fi

# --- (b) 自動で走る workflow を足す・変えるコミット
if has 'git([[:space:]]+(-[cC][[:space:]]+[^[:space:]]+|--no-pager))*[[:space:]]+commit([^[:alnum:]_-]|$)'; then
  changed="$(git diff --cached --name-only --diff-filter=AMRC -- .github/workflows 2>/dev/null)"
  if [ -z "$changed" ] && has 'commit[^|;&]*[[:space:]](-a|--all|-[[:alnum:]]*a[[:alnum:]]*)([[:space:]]|$)'; then
    changed="$(git diff --name-only --diff-filter=AMRC -- .github/workflows 2>/dev/null)"
  fi
  [ -n "$changed" ] && block ".github/workflows/ を足す・変えるコミットは作らない（自動で走る workflow を入れない決まり。削除はよい）: $(echo $changed)"
fi

# --- (a) push 先の branch 名。作るときでなく、GitHub に出る所で止める。
# `git push [options] <remote> [<src>:<dst> | <name>]…` の <dst>（無ければ今の branch）を見る。
# 削除（--delete / -d / `:name`）は止めない — AI の名前が付いた branch を片付けるのは正しい作業。
# 見るのは「git … push」で始まる文だけ（; & | と改行で文に分ける）。echo や grep の引数、-m の本文、
# heredoc の中に書かれた git push は実行されないので見ない（制約 4）。完全な shell の解釈はしない:
# 空白や区切りを含む引用は丸ごと落とし、`$(git branch --show-current)` の類は HEAD と読む。
if has "$pushing"; then
  text="$(printf '%s' "$dcmd" | sed -z -E \
    -e 's/\$\(git[[:space:]]+(branch[[:space:]]+--show-current|rev-parse[[:space:]]+--abbrev-ref[[:space:]]+HEAD|symbolic-ref[[:space:]]+(--short|-q|--quiet)([[:space:]]+(--short|-q|--quiet))?[[:space:]]+HEAD)\)/HEAD/g' \
    -e 's/"[^"]*[[:space:];&|][^"]*"/ /g' \
    -e "s/'[^']*[[:space:];&|][^']*'/ /g" 2>/dev/null)"
  heredoc=''; cdir=''
  set -f
  while IFS= read -r line || [ -n "$line" ]; do
    if [ -n "$heredoc" ]; then
      [ "$(printf '%s' "$line" | tr -d '[:space:]')" = "$heredoc" ] && heredoc=''
      continue
    fi
    case "$line" in
      *'<<'*) heredoc="$(printf '%s' "$line" | sed -nE "s/.*<<-?[[:space:]]*[\"']?([A-Za-z_][A-Za-z0-9_]*).*/\\1/p")" ;;
    esac
    old_ifs="$IFS"; IFS=';&|'; set -- $line; IFS="$old_ifs"
    for piece in "$@"; do
      piece="$(printf '%s' "$piece" | tr -d "\"'" | sed -E 's/^[[:space:](){}!]*((then|do|else|time)[[:space:]]+)?([A-Za-z_][A-Za-z0-9_]*=[^[:space:]]*[[:space:]]+)*//')"
      case "$piece" in
        cd\ *) set -- $piece; cdir="${2:-}"; continue ;;
      esac
      printf '%s' "$piece" | grep -qE '^git([[:space:]]+(-[cC][[:space:]]+[^[:space:]]+|--no-pager))*[[:space:]]+push([[:space:]]|$)' || continue
      dir="$(printf '%s' "$piece" | sed -nE 's/^git(.*[[:space:]])?-C[[:space:]]+([^[:space:]]+)[[:space:]]+(.*[[:space:]])?push([[:space:]].*|$)/\2/p')"
      [ -z "$dir" ] && dir="$cdir"
      seg="$(printf '%s' "$piece" | sed -E 's/^git([[:space:]]+(-[cC][[:space:]]+[^[:space:]]+|--no-pager))*[[:space:]]+push//')"
      dests=''; remote_seen=0; deleting=0; tags_only=0
      for w in $seg; do
        case "$w" in
          --delete|-d) deleting=1 ;;
          --tags) tags_only=1 ;;
          --repo=*) remote_seen=1 ;;
          -*) ;;
          *) if [ "$remote_seen" = 0 ]; then remote_seen=1; else dests="$dests ${w#+}"; fi ;;
        esac
      done
      [ "$deleting" = 1 ] && continue
      if [ -z "$dests" ]; then
        [ "$tags_only" = 1 ] && continue
        dests='HEAD'
      fi
      for d in $dests; do
        case "$d" in
          :*) continue ;;
          *:*) d="${d##*:}" ;;
        esac
        case "$d" in
          HEAD|@) d="$(git ${dir:+-C "$dir"} symbolic-ref --short -q HEAD 2>/dev/null)" ;;
        esac
        ai_branch "$d" && { set +f; block "push 先の branch 名が AI・ツールの名前で始まっている（${d#refs/heads/}）。変更内容だけの名前に付け直してから push すること（例: git branch -m cta-solid-color。§0-5）。"; }
      done
    done
  done <<EOF_TEXT
$text
EOF_TEXT
  set +f
fi

# --- (a)(b) push するコミット（どのリモートにも無いもの）を検査する
if has "$pushing"; then
  commits="$(git rev-list --max-count=50 HEAD --not --remotes 2>/dev/null)"
  for c in $commits; do
    short="$(git rev-parse --short "$c")"
    msg="$(git log -1 --format=%B "$c")"
    why="$(printf '%s\n' "$msg" | grep -iE \
      -e "^[[:space:]]*(${trailers})[[:space:]]*:[^<]*(${vendors})" \
      -e "^[[:space:]]*(claude|ai)-session[[:space:]]*:" \
      -e "^[[:space:]]*(${robot}[[:space:]]*)?generated with .*(${vendors})" \
      -e "^[[:space:]]*${robot}.*(${vendors})" | head -n 1)"
    [ -n "$why" ] && block "push するコミット $short に AI の署名がある（$why）。git commit --amend か rebase で消してから push すること。"
    for fmt in '%an' '%cn'; do
      name="$(git log -1 --format="$fmt" "$c")"
      ai_ident "$name" && block "push するコミット $short の作者・コミッター名が AI（$name）。git config user.name を直し、git commit --amend --reset-author などで作り直してから push すること。"
    done
    wf="$(git show --name-only --diff-filter=AMRC --format= "$c" -- .github/workflows 2>/dev/null)"
    [ -n "$wf" ] && block "push するコミット $short が .github/workflows/ を足す・変えている（自動で走る workflow を入れない決まり）: $(echo $wf)"
  done
fi

exit 0
