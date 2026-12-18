#!/usr/bin/env bash
# Regression test for tools/content-check.mjs.
# Most cases hand it content that breaks a rule and expect exit 1 with the matching [FAIL] line;
# the pass cases make sure correct content is not stopped. Needs node and bash (Linux, macOS, Git Bash).
set -u
repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
check="$repo_root/tools/content-check.mjs"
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

echo '--- cues (on-screen text and subtitles)'
run 0 'good ja cues pass' 'srt ja: 2 cues' "$(file ok.ja.srt $'1\n00:00:00,000 --> 00:00:02,500\nこれ、読める？\n\n2\n00:00:02,500 --> 00:00:07,500\nБаярлалаа\nバヤルララー\nありがとう')"
run 1 'ja text too fast to read is stopped' 'reads at' "$(file fast.ja.srt $'1\n00:00:00,000 --> 00:00:01,000\n日本語とそっくりな言葉')"
run 1 'overlapping cues are stopped' 'overlaps' "$(file overlap.ja.srt $'1\n00:00:00,000 --> 00:00:03,000\nひとつめ\n\n2\n00:00:02,000 --> 00:00:05,000\nふたつめ')"
run 1 'a line wider than the screen is stopped' 'is 15 > 13' "$(file wide.ja.srt $'1\n00:00:00,000 --> 00:00:06,000\nあいうえおかきくけこさしすせそ')"
run 1 'a cue shorter than a glance is stopped' 'on screen <' "$(file blink.en.srt $'1\n00:00:00,000 --> 00:00:00,300\nHi')"
run 1 'wrong numbering is stopped' 'expected 2' "$(file num.en.srt $'1\n00:00:00,000 --> 00:00:02,000\nOne\n\n3\n00:00:02,000 --> 00:00:04,000\nTwo')"
run 1 'broken timing is stopped' 'timing must look like' "$(file time.en.srt $'1\n0:00 --> 0:02\nOne')"
run 1 'srt without a language is stopped' 'unknown language' "$(file nolang.srt $'1\n00:00:00,000 --> 00:00:02,000\nOne')"
run 0 'half-width characters count as half in ja' 'srt ja: 1 cues' "$(file half.ja.srt $'1\n00:00:00,000 --> 00:00:03,000\nJLPT N1 N2 の漢字')"

echo '--- post text'
run 0 'short X post passes' 'x: ' --as x "$(file x-ok.txt 'モンゴル語の「ありがとう」は Баярлалаа。 #モンゴル語')"
run 1 'X post over the weighted limit is stopped' '> 280' --as x "$(file x-long.txt "$(printf 'あ%.0s' $(seq 1 141))")"
run 0 'X counts Cyrillic as 1 each' 'x: 200/280' --as x "$(file x-mn.txt "$(printf 'а%.0s' $(seq 1 200))")"
run 1 'too many hashtags are stopped' 'hashtags >' --as reels "$(file tags.txt $'本文\n#a #b #c #d #e #f')"
run 1 'emoji in store text is stopped' 'store rejects' --as appstore "$(file store-emoji.txt 'Type in Latin 😀')"
run 1 'arrow in store text is stopped' 'store rejects' --as appstore-promo "$(file store-arrow.txt 'sain → Сайн')"
run 1 'star in store text is stopped' 'store rejects' --as appstore "$(file store-star.txt 'Best ★ keyboard')"
run 1 'black square in store text is stopped' 'store rejects' --as appstore "$(file store-square.txt '■ Features')"
run 0 'other shapes warn in store text' 'may reject: ▲' --as appstore "$(file store-shape.txt '▲ More')"
run 0 'bullet and guillemets pass in store text' 'appstore: ' --as appstore "$(file store-ok.txt $'• «Сайн байна уу»\n• Latin = Cyrillic')"
run 1 'empty post is stopped' 'empty' --as tiktok "$(file empty.txt '')"
run 0 'an announcement as the first line warns' 'first line opens with an announcement' --as x "$(file x-announce.txt $'新しいアプリをリリースしました！\nモンゴル語を学べます。')"
run 0 'an announcement further down does not warn' 'warn=0' --as threads "$(file th-later.txt $'キーボード、交換日記、モンゴル語、筋トレ。\n4 本とも App Store に公開しました。')"
run 0 'a link in the X post itself warns' 'link in the post itself' --as x "$(file x-link.txt $'unuudur と打つと өнөөдөр。\nhttps://example.com/a')"
run 0 'a link in your own reply passes' 'warn=0' --as x-reply "$(file x-reply.txt $'ここから入れられます。\nhttps://example.com/a')"
run 0 'a plea for support warns' 'phrase to rewrite: "応援して"' --as x "$(file x-plea.txt '寝る間を惜しんで作りました。応援してください')"
run 1 'unknown kind is stopped' 'unknown kind' --as myspace "$(file kind.txt 'x')"

echo '--- look-alike letters'
run 1 'Latin a inside a Cyrillic word is stopped' 'Latin letters inside Cyrillic words: Сaйн' --as tiktok "$(file mixed.txt 'Сaйн байна уу')"
run 0 'Cyrillic and Latin letters separated by Japanese pass' 'tiktok: ' --as tiktok "$(file kana.txt 'сはsの音、рはrの音')"
run 0 'a Latin brand with a hyphenated Cyrillic ending passes' 'tiktok: ' --as tiktok "$(file brand.txt 'TypeMon-оор бичээрэй')"

echo '--- markdown'
md="$(file week.md $'## 26W49-01\n\n```srt ja\n1\n00:00:00,000 --> 00:00:02,500\nこれ、読める？\n```\n\n```tiktok\nモンゴル語の「ありがとう」 #モンゴル語\n```\n\n```x\n'"$(printf 'あ%.0s' $(seq 1 150))"$'\n```\n')"
run 1 'markdown: every known block is measured, the long one fails' 'x: 300 > 280' "$md"
run 0 'markdown without known blocks only warns' 'nothing was measured' "$(file plain.md $'# notes\n\n```js\nlet a = 1\n```')"
run 0 'markdown: a phrase outside the measured blocks is left alone' 'warn=0' "$(file notes.md $'メモ: 徹底解説 とは書かない\n\n```tiktok\nモンゴル語の「ありがとう」\n```')"
run 0 'markdown: a phrase inside a measured block warns' 'phrase to rewrite' "$(file inblock.md $'```tiktok\nモンゴル語を徹底解説\n```')"
run 0 'a screen that outstays its text warns' 'the viewer waits' "$(file slow.ja.srt $'1\n00:00:00,000 --> 00:00:02,000\nこれ、読める？\n\n2\n00:00:02,000 --> 00:00:07,000\nたいよう')"
run 0 'a first screen longer than 2s warns' 'first screen stays' "$(file hook.ja.srt $'1\n00:00:00,000 --> 00:00:04,000\nこれ、読める？')"
run 0 'a first screen with too much to read warns' 'first screen has 14 characters to read > 12' "$(file hooklong.ja.srt $'1\n00:00:00,000 --> 00:00:03,000\nモンゴルに行く予定が\nある人へ')"
run 0 'the shown word on its own line is not counted as reading' 'warn=0' "$(file hookword.ja.srt $'1\n00:00:00,000 --> 00:00:02,000\nモンゴル語\nМАХ\n読める？')"
run 0 'markdown: a blog draft is read in full even with a title block' 'phrase to rewrite: "いかがでしたか"' "$(file blog.md $'```blog-title\nTypeMonを作った話\n```\n\n本文です。\n\nいかがでしたか。')"
run 0 'maker words in a post warn' 'phrase to rewrite: "教材から"' "$(file maker.md $'```reels\nもう1つ、同じ語が入っている文を教材から。\n```')"
run 0 'hype phrase only warns' 'phrase to rewrite: "徹底解説"' --as tiktok "$(file hype.txt 'モンゴル語を徹底解説')"

echo '--- usage'
run 2 'no arguments prints usage' 'usage:'
run 1 'missing file is reported' 'cannot read' "$work/nope.md"

if [ "$fail" = 0 ]; then echo 'RESULT content-check: all cases passed'; else echo 'RESULT content-check: FAILED'; fi
exit "$fail"
