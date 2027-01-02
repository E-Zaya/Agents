@rules/global.md

# この repo の読み方

- 上のルールが名前だけで指すファイル（`design.md`・`review.md` など）は、このファイルと同じ場所の `rules/` にある。`problems.md`・`templates/`・`tools/` は repo の直下 — ほかの repo で作業するスレッドも、ここから読む
- `$ZAYA_DIR` はこのファイルがある folder を指す。環境変数が空のときは、この folder の path に読み替える — ルールの中のコマンドをそのまま使えるようにするため
- skill（`/zbrief`・`/zvideo`・`/zweb`・`/zapp`・`/zcopy`・`/zreply`・`/zplan`・`/zverify`・`/digest`・`/ln`）は `.claude/skills/`、担当（reviewer・marketer・analyst・content）は `.claude/agents/` にある。外部 skill は `skills/vendor/*/skills/<名前>/SKILL.md` を直接読む — cloud のスレッドは repo の `.claude/` だけを読み込み、PC の install が入れた物は届かない
- `hooks/` と `settings/` は cloud では動かない。AI の署名・作者名・`claude/` で始まる branch 名は、作るときに自分で見る（`global.md` §0-5）— 止めてくれるのは、cloud の環境が `core.hooksPath` を向けた commit-msg フックだけ
