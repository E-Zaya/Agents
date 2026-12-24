# デザイン：iOS（SwiftUI／UIKit）

[design.md](design.md) の続き。iOS の画面を作る・直す・レビューするときに、design.md の 0〜8章・10.1・10.5・11章と合わせて読む（設定・最初の案内・学習・課金の画面は `design-screens.md` のその節も） — 環境ごとの節だけを分けて、関係ない環境の決まりを毎回読まずに済むようにした（2026-12-03）。
節の番号は design.md と同じ（9章＝確認手順、10章＝環境別の型）。他のファイルが「design.md 9章」「10.2」と書いていたら、ここを指す。

## 9. 確認手順

- **Simulator が使える場合** — 対応する最小・最大の iPhone（iPad 対応なら iPad も）でスクショを撮り、Dark Mode と最大文字サイズ（AX5）、変更した操作を確認する。端末・OS・build と操作結果を残す
- **いちばん小さい iPhone × 最大の文字** — 別々でなく重ねて、全画面を下まで送って見る（1画面だけの変更なら、その画面と、そこから開く画面）。見るのは、語の途中や句点だけの折れ・「…」での切れ・ボタンが画面の外や固定の部品の下に隠れること・キーボードが出たときの入力欄。標準の文字でも同じ端末で1回見る — 筋トレは「自己ベスト」が折れて日付に重なり「Shoulders」が切れ（#110・#111）、TypeMon は案内の絵がボタンを画面の下に押し出した（#240・#241、2026-12-22）
- **MacBook の session に MCP があるとき** — build・起動・log・スクショは MobileBuildMCP、build の error と Preview の絵は Xcode の MCP で扱ってよい（入れ方は `README.ja.md`「新しい端末の準備」）。無いとき・合わないときは `xcodebuild` と `simctl`。どちらの道でも、残す証拠（端末・OS・build・操作結果）と Simulator は2台までの決まりは同じ — 道具は手数を減らすためで、確かめる中身は変わらない
- **Simulator が使えない場合** — Linux でプロジェクトの type-check（例：`scripts/typecheck-ui/run.sh`）を実行し、コマンドと出力を残す。実機では同じ変更を含む build で見た目と操作を確認し、端末・OS・build、スクショまたは録画と操作結果を残す。実行できなかった型検査や端末・表示条件は個別に未検証と書く。shim が通っても Apple SDK での build や見た目の確認にはならない
- **読み上げ・大きな文字の自動監査** — XCUITest で主な画面を開くたびに `try app.performAccessibilityAudit()` を呼ぶ（iOS 17 以上）。読み上げの名前が無い・文字が切れる・コントラスト不足・小さい tap 領域を落とす。わざと外すときは種類と理由を test に書く。監査は自動で見つかる物だけなので、VoiceOver で 1 本の道筋を通すのは別に要る — 目で見る確認は、読み上げの名前の抜けと大きな文字での切れを見落とす。[Performing accessibility audits](https://developer.apple.com/documentation/xcuiautomation/xcuiapplication/performaccessibilityaudit(for:_:))
- **XCUITest で操作する 3 つ**（スクショでは見えない。Flutter の `app_checks.dart` に当たる SwiftUI の見本はまだ無い）— 入力欄：枠の端を押す・前の値がある欄に打つ・打つ間も返事をする文が見える・完了を押しても値が残る（Futari #345、2026-12-24）／閉じるのを止める sheet（`interactiveDismissDisabled`）：何もせずに ×・途中で × で閉じる／長く続けた人：起動引数で日数を進めて開く（`app-flow.md` 5章）。語の途中の折れは、小さい iPhone × 最大の文字の画面で見る

## 10.2 iOS（SwiftUI）

- 同時に成立しない遷移先は enum で表し、sheet・alert・詳細画面の競合を防ぐ（library の追加は必須にしない）— 独立した Bool や optional は無効な同時表示を表せてしまうため。
- Keyboard Extension は Full Access なしの local 辞書で候補を作り、文字挿入を候補計算で待たせず、入力世代ごとに更新して古い結果を捨て、連打時の遅延を実機で測る — 候補の逆戻りと打鍵の待ち時間を防ぐため。
- 対応 OS では StoreKit Views を先に検討し、権利は検証済み transaction から判定して pending・cancel・failure を区別し、`AppStore.sync()` は明示的な復元操作時だけ呼ぶ — 購入待ちやキャンセルを失敗扱いせず、不要な認証要求を避けるため。
- Widget は一目で分かる情報と限定した操作に絞り、対応 family・accented 表示・古いデータ・操作先を確認し、即時更新を前提にしない — OS が表示と更新を管理し、アプリ内画面と同じ条件では動かないため。
- 部品は OS 標準から：画面の行き来は `NavigationStack`、上位の区分は `TabView`（2〜5個、操作でなく区分）、設定の形は `Form` / `List`（`.insetGrouped`）、自分で完結する作業は `.sheet`（`presentationDetents`）、空・検索なしは `ContentUnavailableView`、切り替えは `Toggle`、選択肢は `Picker`、時刻は `DatePicker`、取り消せない操作・離れる前の確認は `.alert`。見た目のために作り直さない — 作り直した部品は「Web から移植した」に見える。`.confirmationDialog` は使わない：iOS 26 では押した所から出る吹き出しになり、「やめる」が画面に出ない（外を押してやめる形）。`node "$ZAYA_DIR/tools/app-check.mjs" <repo>` が見つける — 前はこの行が `.confirmationDialog` を勧め、下の落とし穴の行と食い違っていた。筋トレ・TypeMon（2026-12-10）のあと、Futari でも消す確認の「やめる」が隠れていた（#336、2026-12-24）
- 文字は Dynamic Type の text style で指定し、pt を直書きしない。既定の大きさ：Large Title 34 / Title 28 / Title 2 22 / Title 3 20 / Headline 17（semibold）/ Body 17 / Callout 16 / Subheadline 15 / Footnote 13 / Caption 12 / Caption 2 11。本文は Body、和文の最小は Footnote（13）。Caption 2 は使わない。自前の書体も `.custom(_:size:relativeTo:)` で text style に結び付ける
- 太字は `.bold()`。`.fontWeight(.medium)` などを散らさない
- 余白・stack の間隔は既定値を先に使い、変えるときは 10.1 の値をトークン（`enum Theme`）から取る。数字を各 view に直書きしない
- 色：主色は素材から1つを `tint` に。文字・地・区切りは素材のトークンをアセットカタログのライト／ダーク対で持つ（無い所は `.primary` `.secondary` などの階層色）。透明度を手で下げて補助色を作らない
- 起動画面（Launch Screen）の地の色は、最初に開く画面の地の色（`Background`）と同じにし、ライトとダークの対で持つ。白や Xcode の既定のまま残さない — 起動の一瞬だけ違う色が光る（Futari #266、2026-12-18）
- Liquid Glass（iOS 26〜）は OS が bar・tab・sheet・toolbar に付ける。自分で付けるのは、内容の上に浮く操作（追従ボタンなど）だけ。内容（カード・一覧・本文）には付けない、ガラスの上にガラスを重ねない、自前の blur で真似しない
- 自分で付けるガラスは、後ろに写真・色のにじみなど曲げて見せる物があるときだけ。平らな地の上の操作は主色で塗る（iOS 26〜 `.buttonStyle(.glassProminent).tint(主色)`、それより前は `.borderedProminent`）— 平らな地の透明なガラスは灰色のにごった札に見えるだけで、TypeMon とサインバイノーではタブバーの透けとぼかしを外すことになった
- `.glassEffect` には形を必ず渡し（`in: .capsule` など）、ガラスのボタンを並べるときは `GlassEffectContainer` で1つにまとめるか 8pt 以上離し、1つずつ押せるか確かめる — 近いガラスは溶け合って1つの面になり、後ろのボタンのタップが前のボタンに取られることがある
- 画面や sheet の縁に接する形は `ConcentricRectangle()`（iOS 26〜）、他は `.rect(cornerRadius:)`（既定で連続曲線）
- Large Title は上位の画面だけ。深い詳細画面は inline。左端からのスワイプで戻るを殺さない
- 動き：値は design.md 4章の Token（`enum Motion` などに1か所）から使う。既定の spring は `.spring(duration: 0.35, bounce: 0)`、押した反応は `.easeOut(duration: 0.12)`（`.snappy` は既定で 0.5秒あり、4章の 100〜160ms より長い）。動きを減らす設定は `@Environment(\.accessibilityReduceMotion)`、`withAnimation` の中では `UIAccessibility.isReduceMotionEnabled` を読む。状態の変化を見せるアイコンは SF Symbols の `.symbolEffect` / `.contentTransition(.symbolEffect(.replace))`。haptic は `.sensoryFeedback(.success / .error / .selection)` を意味のある瞬間だけ（4章）
- アクセシビリティ：アイコンだけのボタンも文字を持たせる（`Button("追加", systemImage: "plus")` ＋ 必要なら `.labelStyle(.iconOnly)`）、押せるものは `Button`（`onTapGesture` にしない）、`accessibilityReduceMotion` で移動をクロスフェードに、`dynamicTypeSize.isAccessibilitySize` では横並びを縦に（`ViewThatFits`）。ボタンは `frame(minHeight:)` で高さを最低値にし、下に固定する操作は `safeAreaInset` で置いて本文を隠さない（design.md 7章「大きな文字で崩さない」）
- 踏んだ落とし穴（どれも Simulator か実機で見つかり、`swiftc -parse` では分からない）：`LocalizedStringKey("font.\(id)")` は補間で `"font.%@"` を探し、翻訳キーがそのまま画面に出るので、キーは `String` で組んでから引く（Futari #194）／`borderedProminent`・`glassProminent` はダークで文字を黒にするので、tint を濃い色に固定せず明暗で変わる色にする（Futari #203）／`.principal` に置いた切り替えは右のボタンの幅で位置が動くので、`.topBarLeading` ＋ `fixedSize` にする（Futari #211）
- 確かめる：上の 9章。
