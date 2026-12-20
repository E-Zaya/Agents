#!/usr/bin/env bash
# Regression test for tools/web-check.mjs.
# Each bad case takes a page that passes, breaks exactly one rule, and expects exit 1 with the matching
# [FAIL] line; the pass case makes sure the correct page is not stopped. Needs node and bash.
# The page cases need the `playwright` package with Chromium. Where it is missing they are reported as
# [SKIP] (not as a pass) and only the "no browser" behaviour and the source scan are tested.
set -u
repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
check="$repo_root/tools/web-check.mjs"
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

# page <name> <html lang attr> <extra css> <body html>
page() {
  cat > "$work/$1.html" <<EOF
<!doctype html>
<html $2>
<head>
<meta charset="utf-8">
<title>ためしのページ</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="description" content="検査の見本">
<meta property="og:title" content="ためし"><meta property="og:description" content="見本"><meta property="og:image" content="https://example.com/og.png">
<style>
:root { color-scheme: light dark; --bg: #faf8f4; --fg: #22262e; --accent: #1f4fbf; }
@media (prefers-color-scheme: dark) { :root { --bg: #111318; --fg: #f3f4f6; --accent: #9db7ff; } }
body { margin: 0; padding: 16px; background: var(--bg); color: var(--fg); font: 1rem/1.8 system-ui, sans-serif; }
main { max-width: 40em; margin: 0 auto; }
a { color: var(--accent); }
.btn { display: inline-block; min-height: 44px; min-width: 44px; padding: 10px 16px; border: 1px solid var(--fg); border-radius: 8px; background: transparent; color: var(--fg); font-size: 1rem; }
:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
label { display: block; }
input { font-size: 1rem; min-height: 44px; }
$3
</style>
</head>
<body>
<main>
<h1 id="top">見出し</h1>
<p>これは検査の見本の文です。</p>
<h2>つぎ</h2>
<p><a class="btn" href="#top">上へ</a> <button class="btn" type="button">保存</button></p>
<label>名前 <input type="text" name="n" autocomplete="name"></label>
$4
</main>
</body>
</html>
EOF
  printf '%s' "$work/$1.html"
}

echo '--- source scan (no browser needed)'
mkdir -p "$work/src-bad" "$work/src-ok" "$work/src-bad/node_modules/x"
printf '.a { transition: all .2s; }\n.b { transform: scale(0); }\n.c { transition: opacity .2s ease-in; }\n.d { outline: none; }\n' > "$work/src-bad/a.css"
printf '.a { transition: all 1s; }\n' > "$work/src-bad/node_modules/x/skip.css"
printf '.a { transition: opacity .2s ease-out, transform .2s ease-in-out; }\n.b { transform: scale(0.96); }\n' > "$work/src-ok/a.css"
run 1 'transition: all is stopped' 'source: transition: all × 1' --src "$work/src-bad"
run 1 'scale(0) is stopped' 'source: scale(0) × 1' --src "$work/src-bad"
run 1 'ease-in is stopped, ease-in-out is not counted' 'source: ease-in × 1' --src "$work/src-bad"
run 1 'outline: none only warns' '[WARN] source: outline: none × 1' --src "$work/src-bad"
run 0 'listed properties, ease-out and scale(0.96) pass' 'source: no banned pattern' --src "$work/src-ok"
run 2 'no target and no --src prints usage' 'usage:'

if ! node -e "require('playwright')" >/dev/null 2>&1; then
  echo '[SKIP] playwright is not installed: the page cases did not run (未検証)'
  run 2 'without a browser the tool says 未検証 and does not pass' '未検証' "$(page good 'lang="ja"' '' '')"
  exit "$fail"
fi

one=(--widths 375 --no-dark --out "$work/out")

echo '--- pass'
run 0 'a correct page passes at three widths, light and dark' 'RESULT fail=0 warn=0' "$(page good 'lang="ja"' '' '')" --out "$work/out"
[ -f "$work/out/$(ls "$work/out" | grep -- '-1440-dark.png' | head -1)" ] && echo '[PASS] screenshots are written' || { echo '[FAIL] no 1440 dark screenshot'; fail=1; }

echo '--- layout and text'
run 1 'a fixed-width block overflows at 375' 'horizontal overflow' "$(page wide 'lang="ja"' '.wide { width: 600px; }' '<div class="wide">広い</div>')" "${one[@]}"
run 1 'text under 12px is stopped' 'text under 12px × 1' "$(page small 'lang="ja"' '.s { font-size: 10px; }' '<p class="s">小さい注記</p>')" "${one[@]}"
run 1 'Japanese text at 12px is stopped' 'Japanese text under 13px' "$(page smallja 'lang="ja"' '.s { font-size: 12px; }' '<p class="s">小さい注記</p>')" "${one[@]}"
run 1 'more than 8 font sizes is stopped' 'font sizes, the scale is 6〜8' "$(page sizes 'lang="ja"' '' '<p style="font-size:13px">a</p><p style="font-size:14px">b</p><p style="font-size:15px">c</p><p style="font-size:17px">d</p><p style="font-size:18px">e</p><p style="font-size:20px">f</p><p style="font-size:22px">g</p>')" "${one[@]}"
run 1 'grey text on the page colour is stopped' 'contrast below 4.5:1' "$(page grey 'lang="ja"' '.g { color: #b8b8b8; }' '<p class="g">薄い補足の文</p>')" "${one[@]}"
run 1 'a colour that only fails in dark is caught in dark' '375 dark: contrast below' "$(page darkonly 'lang="ja"' '.n { color: #1f2f6f; }' '<p class="n">紺の文字</p>')" --widths 375 --out "$work/out"
run 1 'a 16px tap target is stopped' 'tap target under 24px × 1' "$(page tap 'lang="ja"' '.x { width: 16px; height: 16px; padding: 0; border: 0; }' '<button class="x" type="button" aria-label="閉じる">×</button>')" "${one[@]}"

echo '--- keyboard, names, links'
run 1 'outline: none with no replacement is stopped' 'focus is not visible on × 1' "$(page focus 'lang="ja"' '.nf:focus-visible { outline: none; }' '<button class="btn nf" type="button">送信</button>')" "${one[@]}"
run 0 'outline: none with a box-shadow replacement passes' 'keyboard focus visible on 4' "$(page focusok 'lang="ja"' '.nf:focus-visible { outline: none; box-shadow: 0 0 0 3px var(--accent); }' '<button class="btn nf" type="button">送信</button>')" "${one[@]}"
run 1 'an icon button with no name is stopped' 'link or button with no name × 1' "$(page noname 'lang="ja"' '' '<button class="btn" type="button"><svg width="20" height="20"></svg></button>')" "${one[@]}"
run 1 'an input with only a placeholder is stopped' 'form field with no label × 1' "$(page nolabel 'lang="ja"' '' '<input type="email" placeholder="メール">')" "${one[@]}"
run 1 'a link to a missing id is stopped' 'broken links × 1' "$(page anchor 'lang="ja"' '' '<a class="btn" href="#nowhere">料金</a>')" "${one[@]}"
run 1 'a link to a missing file is stopped' 'no such file' "$(page nofile 'lang="ja"' '' '<a class="btn" href="missing.html">次へ</a>')" "${one[@]}"

echo '--- document'
run 1 'no lang is stopped' 'no <html lang>' "$(page nolang '' '' '')" "${one[@]}"
run 1 'an image without alt is stopped' '<img> without alt × 1' "$(page noalt 'lang="ja"' '' '<img src="data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==" width="10" height="10">')" "${one[@]}"
run 1 'a script error is stopped' 'console errors or failed requests' "$(page jserr 'lang="ja"' '' '<script>nope()</script>')" "${one[@]}"
run 0 'a skipped heading level only warns' 'heading levels skipped: h2→h4' "$(page skip 'lang="ja"' '' '<h4>とばした</h4>')" "${one[@]}"
run 0 'an endless animation under reduce motion only warns' 'still animating forever' "$(page spin 'lang="ja"' '@keyframes r { to { transform: rotate(360deg); } } .sp { width: 20px; height: 20px; animation: r 1s linear infinite; }' '<div class="sp"></div>')" "${one[@]}"

exit "$fail"
