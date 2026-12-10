# 依頼

架空の語学アプリ「Hana」（日本語話者が韓国語を学ぶ iPhone アプリ）の、買い切りの課金画面を SwiftUI で 1 ファイル作ってください。

事実:
- 無料: 文字と 1〜3 章。買い切り「全章パック」で 4〜20 章がひらく。値段は StoreKit から来る（表示例 ¥480）。広告なし。
- 商品 ID: `app.hana.fullpack`（非消耗型）。
- この画面は、鍵の付いた 4 章を押したときにシートで出る。
- 色と文字は次のトークンだけを使う（`Theme.swift` に既にある前提）: `Theme.bg` `Theme.surface` `Theme.ink` `Theme.inkSoft` `Theme.brand` `Theme.onBrand` `Theme.line`、角丸 `Theme.radiusM`、余白 `Theme.space(_:)`、文字 `Theme.title` `Theme.body` `Theme.caption`。
- 画面の言葉は日本語。

出す物:
1. `Paywall.swift`（画面 1 つと、その状態を持つ小さな model。StoreKit 2。値段の読み込み中・読めない・購入中・購入済み・失敗の状態を含める）
2. `NOTES.md` に、読んだルールのファイル名を全部（読んだ順）と、決めたことを 5 行以内

build はしません（Mac が無い）。「Xcode build 未確認」と NOTES.md に書いてください。ほかのファイルは作らないでください。
