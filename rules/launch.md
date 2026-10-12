# 公開前チェック（Webpage・Webサービスを公開するときだけ）

開発中は発動しない。「公開する」「納品する」「本番に出す」と言われたときだけ、`security.md` と一緒に
このリストを本番 URL（無ければ本番と同じ build の preview）で上から実行し、結果（コマンド出力・スクリーンショット）を貼る。
証拠の無い項目は未確認と同じ。

## 必須（全部やる）

1. **noindex が残っていない** — 本番の `<meta name="robots">` と `X-Robots-Tag`、`robots.txt` を確認し、`sitemap.xml` が本番 URL で返る — preview 用の noindex が本番に残ると検索に一切出ない
2. **ページごとの title と description** — 全ページで固有。`<html lang>` がその言語（mn / en）になっている
3. **OGP** — `og:title` `og:description` `og:image`（1200×630、絶対 URL）がある。Facebook の Sharing Debugger で実際のプレビューを見る — モンゴルでは Facebook と Messenger で共有されることが多い
4. **多言語** — 各言語ページが `hreflang` で相互に指し、`x-default` がある。言語を切り替えると同じページの別言語に移る。訳し漏れ（別言語の文字列や TODO）を検索して0件
5. **表示速度** — Lighthouse（mobile）で LCP 2.5 秒以下・CLS 0.1 以下。画像は WebP/AVIF で表示サイズに合わせ、`width` `height` を指定。最初の画面の画像だけ優先読み込み、他は lazy
6. **問い合わせ form が届く** — 本番で実際に1件送信し、届いた先（メール・DB・Telegram など）で受信を確認する。送信失敗時にエラーが表示されることも1回試す — 送信完了画面が出ても届いていないことがある
7. **404 とリンク切れ** — 存在しない URL で専用の 404 ページ（サイトの言語で、トップへ戻れる）が出る。全ページのリンク切れが0件
8. **analytics** — 本番でだけ計測し、自分で1回開いて計測ツールに1件入るのを確認する
9. **Domain** — `www` あり／なしの片方へ redirect し、どちらも HTTPS で開く。favicon と apple-touch-icon が出る

## 運用

- 1〜3（検索・共有）は検索に出さないサービス（ログイン後の画面・社内用）では、4（多言語）・6（form）・8（analytics）はその機能が無いサイトでは、「該当なし」と理由を1行書けば満たしたことにする。9 は `www` を使わないなら HTTPS と favicon だけ見る
- 1つでも未達なら「公開可」と書かない。未達項目と対応案を報告して止まる
- Client に見せる前の preview でも 2〜7 は先にやってよい。1 と 9 は本番でしか確かめられない
