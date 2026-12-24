---
name: zapp
description: 会話の依頼から iPhone アプリ（SwiftUI・Flutter）の新しいアプリ・画面・機能を、依頼書 → 受け入れの場面 → 試作 → 実装 → 画面で確かめる → Mac で build → 渡す の順で作る。「〇〇のアプリを作って」「この機能を足して」と頼まれたときに使う。1か所の直し・文言の直しには使わない。
---

# /zapp — アプリを、会話から

決まりの本体は `rules/app-flow.md`（段ごとの指摘の一覧）と `design.md`・`design-ios.md`・`design-flutter.md`。ここは順番と、止まる所と、渡す物だけを書く。順番は地図で、もっと良い道が見えたら理由を1行書いてそちらを行く。飛ばせないのは「ユーザーの手が要る所」と 6 の確認だけ。

## 使わないとき
- 直す所が名指しされた小さい変更（`global.md` 1章）、ストアの文だけ（`marketing.md` 4章）、提出の作業だけ（`app-store-review.md`）

## 順番
1. **依頼書**：`/zbrief`。その repo の `AGENTS.md` と `app-flow.md` 0章・1章を読む。新しいアプリは 1章「新しいアプリを始める日」の一覧を最初の版から入れる
2. **受け入れの場面**：作る前に 5〜15 行（`done-conditions.md`）。端の状況（0件・長い文字・日またぎ・通信なし・前の版のデータ。`app-flow.md` 9章）を入れる
3. **試作**：新しい画面・見た目が変わる物は、押せる試作か画像を PR で出す（`app-flow.md` 2章）。待つのは、ユーザーにしか決められない事（名前・値段・無料の範囲・新しい言葉）だけ。画面の言葉は 3章、モンゴル語は `mongolian.md`
4. **実装**：計算とデータは UI と分け、Mac が無くても test できる場所に置く（`done-conditions.md`「Linux で先に確認」）。実装の指摘は `app-flow.md` 5章。Swift を書く前に、触る所の `skills/vendor/` の skill を読む。主な道筋は、操作する test にする
5. **cloud で確かめる**：test と型の確認（その repo の `AGENTS.md` のコマンド）と、`node "$ZAYA_DIR/tools/app-check.mjs" <repo>` の `fail=0`。Flutter は画面を書き出して目で見る。cloud で compile できない物は「Xcode build 未確認」と書く
6. **Mac で確かめる**：Simulator で受け入れの場面を1行ずつ操作し、小さい端末・最大の文字・ダークで撮る（その repo の README「画面を撮る」、`app-flow.md` 6章）。実機で見ていなければ「実機未確認」と書く
7. **渡す**：PR、画面の画像、受け入れの場面ごとの ✅／❌／未検証、未確認の所。課金は `app-flow.md` 7章、ストアは 8章、提出の前は 9章と `security.md`・`node "$ZAYA_DIR/tools/release.mjs" preflight <app>`

## ユーザーの手が要る所（先に言う）
- build と TestFlight（毎回確かめる）、実機での確認、提出・申告・公開のボタン
- 値段・無料の範囲・課金の形、アプリの名前、モンゴル語の文の確認
- DB の migration の適用、App Store Connect の商品

## よくある失敗
- 受け入れの場面なしで作り、「出来た」の基準が無い
- cloud の test が通っただけで完了と言う（Simulator と実機の確認が別にある）
- 明るい見た目だけ・普通の文字の大きさだけで作る
- iPhone と Android の両方がある物を、片方だけ直す
- 機能を足す（8割の人が使いこなせない機能は、作る前に考え直す）
