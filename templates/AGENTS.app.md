# <アプリ名>

<!-- アプリの repo の直下に AGENTS.md として置き、CLAUDE.md には `@AGENTS.md` の1行だけ書く。
     書くのは code を読んでも分からない事実と、README のどこに何があるかだけ。15行を超えたら削る。失敗したら「地雷」に1行足す。
     README に書いてあることは写さず、場所を指す — 2 か所に書くと片方が古くなる。 -->

- 何のアプリか: <誰向け・何ができる・使う人にしてほしい1つの行動>
- 言語: <画面の言語。モンゴル語があるなら Cyrillic。訳の正はどれか>
- 作り: <SwiftUI / Flutter。計算やデータの package の場所。最低 OS>
- コマンド: test `<swift test / flutter test>` / 静的検査 `<flutter analyze など>` / Simulator 用 build `<xcodebuild … / flutter build ios --simulator>`
- 色・書体・寸法: <値の置き場所のファイル。画面に直書きしない>
- 画面の状態の出し方: <Debug の起動引数や、全画面を組む test。課金・空・エラーを Simulator で出す方法>
- 主な道筋の test: <XCUITest / integration_test の置き場所と流し方。道筋 3〜5 本の名前（`app-flow.md` 5章）>
- 完了の確かめ方: <test が通る ＋ Simulator の画面（小さい端末・最大の文字・dark）。Mac を使えないときは「Xcode build 未確認」と書く>
- build と TestFlight: MacBook で回し、毎回ユーザーに確かめる。build 番号は App Store Connect の最新より大きく
- 課金: <商品 ID と値段の置き場所。無ければ「なし」>
- ストアの文と画像: <置き場所。文を変えたら `node "$ZAYA_DIR/tools/release.mjs" check` を通す>
- ルール: `E-Zaya/Agents` の `rules/global.md`。進め方は `rules/app-flow.md`、UI は `rules/design.md` と <`design-ios.md` / `design-flutter.md`>

## 地雷
- <実際に起きた失敗を1行ずつ>
