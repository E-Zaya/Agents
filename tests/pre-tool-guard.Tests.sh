#!/usr/bin/env bash
# Regression test for hooks/pre-tool-guard.sh.
# Each case feeds the hook the JSON that Claude Code sends on PreToolUse and checks the exit code:
# 2 = blocked, 0 = allowed. Most cases try to break a rule and must be blocked; the allow cases make
# sure everyday work (reading, grepping, deleting a workflow, human trailers) is not stopped.
# Runs in plain bash (Linux, macOS, Git Bash on Windows). No jq.
set -u
repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
hook="$repo_root/hooks/pre-tool-guard.sh"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
fail=0

esc() { # JSON-escape stdin
  local s; s="$(cat)"
  s="${s//\\/\\\\}"; s="${s//\"/\\\"}"; s="${s//$'\n'/\\n}"; s="${s//$'\t'/\\t}"
  printf '%s' "$s"
}

run() { # run <expect 0|2> <label> <tool> <tool_input json> [cwd]
  local expect="$1" label="$2" tool="$3" ti="$4" dir="${5:-$work/repo}" got
  printf '{"session_id":"t","cwd":"%s","hook_event_name":"PreToolUse","tool_name":"%s","tool_input":%s}' \
    "$(printf '%s' "$dir" | esc)" "$tool" "$ti" | bash "$hook" >/dev/null 2>"$work/err"
  got=$?
  if [ "$got" = "$expect" ]; then
    echo "[PASS] $label (exit $got)"
  else
    echo "[FAIL] $label: expected exit $expect, got $got. stderr: $(cat "$work/err")"
    fail=1
  fi
}
bash_cmd() { printf '{"command":"%s"}' "$(printf '%s' "$1" | esc)"; }

# A repo with a remote, so "commits not on any remote" is meaningful.
git init -q --bare "$work/origin.git"
git init -q "$work/repo"
cd "$work/repo"
git config user.name 'Zaya'; git config user.email 'zaya@example.com'
git config core.hooksPath /dev/null
mkdir -p .github/workflows
echo 'on: workflow_dispatch' > .github/workflows/manual.yml
echo a > a.txt
git add . && git commit -qm 'Initial'
git remote add origin "$work/origin.git"
git push -q origin HEAD:main 2>/dev/null
git fetch -q origin

echo '--- (a) signatures in commands and GitHub MCP'
run 2 'git commit -m with Co-Authored-By: Claude' Bash "$(bash_cmd $'git commit -m "Fix bug\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"')"
run 2 'git commit heredoc with Claude-Session:' Bash "$(bash_cmd $'git commit -F- <<EOF\nFix\n\nClaude-Session: https://claude.ai/code/session_x\nEOF')"
run 2 'git merge -m with Generated with Claude Code' Bash "$(bash_cmd 'git merge --no-ff topic -m "Merge topic. Generated with Claude Code"')"
run 2 'gh pr create --body with robot line' Bash "$(bash_cmd $'gh pr create --title T --body "Body\n\n\xf0\x9f\xa4\x96 Generated with [Claude Code](https://claude.com/claude-code)"')"
run 2 'git -C dir commit with Assisted-by: Claude' Bash "$(bash_cmd $'git -C . commit -m "x\n\nAssisted-by: Claude"')"
run 2 'MCP create_pull_request body with robot line' mcp__github__create_pull_request "{\"owner\":\"E-Zaya\",\"repo\":\"Agents\",\"title\":\"T\",\"body\":\"$(printf 'Summary\n\n\xf0\x9f\xa4\x96 Generated with [Claude Code](https://claude.com/claude-code)' | esc)\"}"
run 2 'MCP create_pull_request body with escaped robot (\ud83e\udd16)' mcp__github__create_pull_request '{"title":"T","body":"Summary\n\n\ud83e\udd16 Generated with Claude Code"}'
run 2 'MCP push_files message with Co-Authored-By' mcp__github__push_files '{"branch":"b","files":[{"path":"a.txt","content":"x"}],"message":"Add a\n\nCo-Authored-By: Claude <noreply@anthropic.com>"}'
run 2 'MCP merge_pull_request commit_message with Claude-Session' mcp__github__merge_pull_request '{"pullNumber":1,"commit_message":"Claude-Session: https://claude.ai/code/x"}'

echo '--- (a) AI author / committer name'
git config user.name 'Claude'; git config user.email 'noreply@anthropic.com'
run 2 'git commit while user.name=Claude' Bash "$(bash_cmd 'git commit -m "Fix bug"')"
run 2 'git merge while user.name=Claude' Bash "$(bash_cmd 'git merge --no-ff topic')"
run 0 'git commit with -c user.name=Zaya override' Bash "$(bash_cmd 'git -c user.name=Zaya -c user.email=z@example.com commit -m "Fix bug"')"
echo b > b.txt; git add b.txt; git commit -qm 'Add b'   # an AI-authored commit that has not been pushed
git config user.name 'Zaya'; git config user.email 'zaya@example.com'
run 2 'git commit --author=Claude' Bash "$(bash_cmd 'git commit --author="Claude <noreply@anthropic.com>" -m x')"
run 2 'git push of an unpushed commit authored by Claude' Bash "$(bash_cmd 'git push -u origin HEAD')"
git commit -q --amend --reset-author --no-edit
run 0 'git push after --reset-author' Bash "$(bash_cmd 'git push -u origin HEAD')"
printf 'Add c\n\nCo-Authored-By: Claude <noreply@anthropic.com>\n' > "$work/msg"
echo c > c.txt; git add c.txt; git commit -q -F "$work/msg"   # commit-msg hook is off here on purpose
run 2 'git push of an unpushed commit whose message has Co-Authored-By: Claude' Bash "$(bash_cmd 'git push')"
git commit -q --amend -m 'Add c'

echo '--- (b) .github/workflows/'
run 2 'Write .github/workflows/ci.yml' Write "{\"file_path\":\"$(printf '%s' "$work/repo/.github/workflows/ci.yml" | esc)\",\"content\":\"on: push\"}"
run 2 'Edit .github/workflows/manual.yml' Edit "{\"file_path\":\"$(printf '%s' "$work/repo/.github/workflows/manual.yml" | esc)\",\"old_string\":\"workflow_dispatch\",\"new_string\":\"push\"}"
run 2 'Write with a Windows path' Write '{"file_path":"D:\\Zaya\\Futari\\.github\\workflows\\ci.yml","content":"on: push"}'
run 2 'MCP push_files to .github/workflows/' mcp__github__push_files '{"branch":"b","files":[{"path":".github/workflows/ci.yml","content":"on: push"}],"message":"Add CI"}'
run 2 'MCP create_or_update_file in .github/workflows/' mcp__github__create_or_update_file '{"path":".github/workflows/ci.yml","content":"on: push","message":"Add CI","branch":"b"}'
echo 'on: push' > .github/workflows/ci.yml
git add .github/workflows/ci.yml
run 2 'git commit that adds a workflow written through Bash' Bash "$(bash_cmd 'git commit -m "Add CI"')"
git reset -q .github/workflows/ci.yml
echo 'on: push' > .github/workflows/manual.yml
run 2 'git commit -am that modifies a workflow' Bash "$(bash_cmd 'git commit -am "Change CI"')"
git commit -qam 'Change CI'
run 2 'git push of an unpushed commit that changes a workflow' Bash "$(bash_cmd 'git push')"
git reset -q --hard HEAD~1; rm -f .github/workflows/ci.yml

echo '--- allowed: everyday work must not be stopped'
run 0 'plain git commit' Bash "$(bash_cmd 'git commit -m "Fix login redirect so users land on the page they asked for"')"
run 0 'commit with a human Co-authored-by' Bash "$(bash_cmd $'git commit -m "x\n\nCo-authored-by: Alice Smith <alice@example.com>"')"
run 0 'commit with a human sign-off at a vendor domain' Bash "$(bash_cmd $'git commit -m "x\n\nSigned-off-by: Bob Jones <bob@anthropic.com>"')"
run 0 'grep for the signature text (not a git write)' Bash "$(bash_cmd 'grep -rn "Co-Authored-By: Claude" .')"
run 0 'git log' Bash "$(bash_cmd 'git log --format=%B -3')"
run 0 'read a workflow' Read "{\"file_path\":\"$(printf '%s' "$work/repo/.github/workflows/manual.yml" | esc)\"}"
git rm -q .github/workflows/manual.yml
run 0 'git commit that deletes a workflow' Bash "$(bash_cmd 'git commit -m "Remove automatic workflow"')"
git commit -qm 'Remove automatic workflow'
run 0 'git push of a commit that deletes a workflow' Bash "$(bash_cmd 'git push')"
run 0 'MCP delete_file of a workflow' mcp__github__delete_file '{"path":".github/workflows/ci.yml","message":"Remove CI","branch":"b"}'
run 0 'MCP create_pull_request with a clean body' mcp__github__create_pull_request '{"title":"Fix","body":"Summary\n\nWhy: users hit 404."}'
run 0 'Write an ordinary file' Write "{\"file_path\":\"$(printf '%s' "$work/repo/src/app.ts" | esc)\",\"content\":\"x\"}"
run 0 'git commit outside a repo' Bash "$(bash_cmd 'git commit -m x')" "$work"
run 0 'empty input' Bash '{}'

echo '--- (a) branch names that start with an AI or tool name'
# The repo has nothing unpushed here, so only the branch name can stop these.
run 2 'git push -u origin claude/fix-x' Bash "$(bash_cmd 'git push -u origin claude/fix-x')"
run 2 'git push origin HEAD:claude/fix-x' Bash "$(bash_cmd 'git push origin HEAD:claude/fix-x')"
run 2 'git push origin HEAD:refs/heads/codex/fix-x' Bash "$(bash_cmd 'git push origin HEAD:refs/heads/codex/fix-x')"
run 2 'git push origin +Claude/fix-x (case, forced refspec)' Bash "$(bash_cmd 'git push origin +Claude/fix-x')"
run 2 'push inside a longer command' Bash "$(bash_cmd $'cd . && git push -u origin "claude/fix-x" 2>&1 | tail -3')"
git checkout -q -b claude/on-this-branch
run 2 'git push while on a claude/ branch' Bash "$(bash_cmd 'git push')"
run 2 'git push -u origin HEAD while on a claude/ branch' Bash "$(bash_cmd 'git push -u origin HEAD')"
run 0 'git push origin HEAD:fix-login from a claude/ branch (clean name on GitHub)' Bash "$(bash_cmd 'git push origin HEAD:fix-login')"
git checkout -q -
git branch -q -D claude/on-this-branch
run 2 'MCP create_branch claude/fix-x' mcp__github__create_branch '{"owner":"E-Zaya","repo":"Agents","branch":"claude/fix-x"}'
run 2 'MCP create_pull_request head claude/fix-x' mcp__github__create_pull_request '{"title":"Fix","body":"Why: 404.","head":"claude/fix-x","base":"main"}'
run 0 'git push origin --delete claude/old (cleanup)' Bash "$(bash_cmd 'git push origin --delete claude/old')"
run 0 'git push origin :claude/old (cleanup)' Bash "$(bash_cmd 'git push origin :claude/old')"
run 0 'git push origin claude/x:fix-login' Bash "$(bash_cmd 'git push origin claude/x:fix-login')"
run 0 'git push origin fix-claude-timeout' Bash "$(bash_cmd 'git push -u origin fix-claude-timeout')"
run 0 'git push origin feat/claude-api' Bash "$(bash_cmd 'git push -u origin feat/claude-api')"
run 0 'MCP create_pull_request head fix-login' mcp__github__create_pull_request '{"title":"Fix","body":"Why: 404.","head":"fix-login","base":"main"}'

echo '--- (a) branch names: every push in the command, and only pushes that run'
run 2 'first of two pushes (&&)' Bash "$(bash_cmd 'git push origin claude/x && git push origin main')"
run 2 'first of two pushes (;)' Bash "$(bash_cmd 'git push origin claude/x; git push origin main')"
run 2 'push on the third line' Bash "$(bash_cmd $'git add -A\ngit status\ngit push -u origin claude/x')"
run 2 'git --no-pager push' Bash "$(bash_cmd 'git --no-pager push origin claude/x')"
run 2 'tab between remote and branch' Bash "$(bash_cmd $'git push origin\tclaude/x')"
run 2 'git push --repo=origin claude/x' Bash "$(bash_cmd 'git push --repo=origin claude/x')"
run 0 'echo "git push origin claude/x"' Bash "$(bash_cmd 'echo "git push origin claude/x"')"
run 0 'grep for the text' Bash "$(bash_cmd 'grep -r "git push origin claude/" docs')"
run 0 'heredoc that mentions the push' Bash "$(bash_cmd $'cat > notes.md <<EOF\nDo not run:\ngit push origin claude/x\nEOF')"
run 0 'commit message that mentions the push' Bash "$(bash_cmd 'git commit --allow-empty -m "Block git push to claude/ branches"')"
git checkout -q -b claude/on-this-branch
run 2 'push "$(git branch --show-current)" on a claude/ branch' Bash "$(bash_cmd 'git push -u origin "$(git branch --show-current)"')"
run 2 'push $(git rev-parse --abbrev-ref HEAD) on a claude/ branch' Bash "$(bash_cmd 'git push -u origin $(git rev-parse --abbrev-ref HEAD)')"
run 2 'git push origin @ on a claude/ branch' Bash "$(bash_cmd 'git push origin @')"
run 0 'git push origin --tags on a claude/ branch (no branch is pushed)' Bash "$(bash_cmd 'git push origin --tags')"
git checkout -q -
git branch -q -D claude/on-this-branch
# HEAD is read in the repo the command names (-C or a leading cd), not in the session's folder.
git worktree add -q -b claude/other-wt "$work/other" 2>/dev/null
run 2 'git -C <worktree on a claude/ branch> push' Bash "$(bash_cmd "git -C $work/other push")"
run 2 'git -C <worktree on a claude/ branch> push origin HEAD' Bash "$(bash_cmd "git -C $work/other push origin HEAD")"
run 2 'cd <worktree on a claude/ branch> && git push' Bash "$(bash_cmd "cd $work/other && git push")"
run 0 'git -C <clean worktree> push, session folder on a claude/ branch' Bash "$(bash_cmd "git -C $work/repo push origin HEAD")" "$work/other"
git worktree remove --force "$work/other"; git branch -q -D claude/other-wt
run 2 'MCP create_pull_request head owner:claude/x' mcp__github__create_pull_request '{"title":"Fix","body":"Why: 404.","head":"E-Zaya:claude/x","base":"main"}'
run 0 'MCP get_file_contents on a claude/ branch (read only)' mcp__github__get_file_contents '{"owner":"E-Zaya","repo":"Agents","path":"a.txt","branch":"claude/x"}'
run 0 'MCP list_pull_requests head claude/x (read only)' mcp__github__list_pull_requests '{"owner":"E-Zaya","repo":"Agents","head":"claude/x"}'

echo '--- the word list lives in one file'
for f in "$repo_root/hooks/pre-tool-guard.sh" "$repo_root/git-hooks/commit-msg"; do
  if grep -qE "^(vendors|trailers)=" "$f"; then
    echo "[FAIL] $(basename "$f") defines its own word list; it must read hooks/signature-words.sh"; fail=1
  else
    echo "[PASS] $(basename "$f") has no word list of its own"
  fi
done
# shellcheck disable=SC1091
( . "$repo_root/hooks/signature-words.sh"; [ -n "$vendors" ] && [ -n "$trailers" ] ) \
  && echo '[PASS] signature-words.sh sets vendors and trailers' \
  || { echo '[FAIL] signature-words.sh does not set vendors and trailers'; fail=1; }
# Without the word file the guard opens (exit 0). This is the documented failure mode, checked so it stays a choice.
mkdir -p "$work/alone" && cp "$hook" "$work/alone/pre-tool-guard.sh"
real_hook="$hook"; hook="$work/alone/pre-tool-guard.sh"
run 0 'guard without signature-words.sh opens' Bash "$(bash_cmd $'git commit -m "x\n\nCo-Authored-By: Claude <noreply@anthropic.com>"')"
run 2 'guard without signature-words.sh still stops a workflow write' Write "{\"file_path\":\"$(printf '%s' "$work/repo/.github/workflows/ci.yml" | esc)\",\"content\":\"on: push\"}"
hook="$real_hook"
# commit-msg strips with the shared list, and leaves the message alone when the list is missing.
printf 'Fix\n\nCo-Authored-By: Claude <noreply@anthropic.com>\nSigned-off-by: Bob Jones <bob@anthropic.com>\n' > "$work/m1"
bash "$repo_root/git-hooks/commit-msg" "$work/m1"
if grep -q 'Co-Authored-By' "$work/m1" || ! grep -q 'Bob Jones' "$work/m1"; then
  echo '[FAIL] commit-msg with the shared list: AI trailer kept or human sign-off removed'; fail=1
else
  echo '[PASS] commit-msg strips the AI trailer and keeps the human sign-off'
fi
# An empty list must not strip everything that looks like a trailer.
mkdir -p "$work/cm2/git-hooks" "$work/cm2/hooks" && cp "$repo_root/git-hooks/commit-msg" "$work/cm2/git-hooks/commit-msg"
printf "vendors=''\ntrailers=''\n" > "$work/cm2/hooks/signature-words.sh"
printf 'Fix\n\nGenerated with care\nSigned-off-by: Bob Jones <bob@example.com>\n' > "$work/m3"; cp "$work/m3" "$work/m3.before"
if bash "$work/cm2/git-hooks/commit-msg" "$work/m3" 2>/dev/null && cmp -s "$work/m3" "$work/m3.before"; then
  echo '[PASS] commit-msg with an empty list leaves the message as it was'
else
  echo '[FAIL] commit-msg with an empty list changed the message'; fail=1
fi
mkdir -p "$work/cm/git-hooks" && cp "$repo_root/git-hooks/commit-msg" "$work/cm/git-hooks/commit-msg"
printf 'Fix\n\nCo-Authored-By: Claude <noreply@anthropic.com>\n' > "$work/m2"; cp "$work/m2" "$work/m2.before"
if bash "$work/cm/git-hooks/commit-msg" "$work/m2" 2>"$work/err" && cmp -s "$work/m2" "$work/m2.before" && grep -q 'signature-words.sh' "$work/err"; then
  echo '[PASS] commit-msg without the list exits 0, leaves the message as it was and says why'
else
  echo '[FAIL] commit-msg without the list changed the message, failed, or stayed silent'; fail=1
fi

if [ "$fail" -ne 0 ]; then echo 'RESULT fail'; exit 1; fi
echo 'RESULT pass'
