# 公開前チェック（Webpage・Webサービスを公開するときだけ）

App Store に出す場合は [審査前チェック](app-store-review.md) も使う — Web の公開確認では課金・復元や審査用の導線を確認できないため。

開発中は発動しない。「公開する」「納品する」「本番に出す」と言われたときだけ、`security.md` と一緒に
このリストを上から実行し、結果（コマンド出力・スクリーンショット）を貼る。証拠の無い項目は未確認と同じ。

各項目は、その機能やページがあるときだけ対象になる。対象外の項目は「該当なし」と理由を1行書く
（例: 1言語だけ、form が無い、ログイン後の画面で検索に出さない）。理由の無い「該当なし」は未達と同じ。

## A. 公開前（本番と同じ build の preview で）

preview の URL に `node "$ZAYA_DIR/tools/web-check.mjs" <url> --lighthouse` をページごとにかけると、1・2 の有無、3 の `x-default`、4 の LCP と CLS、5 のページ内のリンク切れが出る。固有かどうか・訳し漏れ・404 ページ・INP は道具では見られないので、下のとおり確かめる。

1. title と description — 検索に出すページごとに固有。`<html lang>` がその言語（mn / en）になっている
2. OGP — `og:title` `og:description` `og:image`（1200×630、絶対 URL）がある（HTML を見て確かめる。Sharing Debugger は外から見えない preview には使えないので B で本番 URL にかける）
3. 多言語 — 各言語ページが `hreflang` で相互に指し、`x-default` がある。言語を切り替えると同じページの別言語に移る。訳し漏れ（別言語の文字列や TODO）を検索して0件
4. 表示速度 — Lighthouse（mobile）で LCP 2.5 秒以下・CLS 0.1 以下。押してから画面が変わるまでの INP は 200 ms 以下（Lighthouse では測れないので、Chrome DevTools の Performance で主なボタンを押して見るか、公開後の実測で見る）。写真などのラスター画像は WebP/AVIF で表示サイズに合わせ、`width` `height` を指定（SVG はそのまま）。最初の画面の画像だけ優先読み込み、他は lazy
5. 404 とリンク切れ — 存在しない URL で専用の 404 ページ（サイトの言語で、トップへ戻れる）が出て、`curl -I` で status が 404 になる（200 なら soft 404）。全ページのリンク切れが0件

## B. 公開直後（本番 URL で）

6. 共有 — 本番 URL を Facebook の Sharing Debugger にかけ、実際のプレビューを見る（モンゴルでは Facebook と Messenger で共有されることが多い）
7. 速度 — Lighthouse（mobile）を本番 URL でもう1回測り、4 の基準を満たす
8. 検索に出す — 検索に出すページに `noindex`（meta と `X-Robots-Tag`）が無く、`robots.txt` が止めておらず、`sitemap.xml` がそれらのページを本番 URL で返す。ログイン後や管理画面の `noindex` は残す — preview 用の noindex が本番に残ると検索に一切出ない
9. 問い合わせ form が届く — 本番で実際に1件送信し、届いた先（メール・DB・Telegram など）で受信を確認する。送信失敗時にエラーが表示されることも1回試す — 送信完了画面が出ても届いていないことがある
10. analytics — 本番でだけ計測し、自分で1回開いて計測ツールに1件入り、preview を開いても入らないことを確認する
11. Domain — HTTPS で開き、`www` を使うなら `www` あり／なしの片方へ redirect する。favicon と apple-touch-icon が出る。存在しない URL に `curl -I` して 404 が返る

## 運用

- A に未達があれば「公開してよい」と書かず、未達項目と対応案を報告して止まる
- B は公開した直後に実行する。未達があれば未達項目と対応案を報告し、本番を直すのはユーザーの返事を待ってから
