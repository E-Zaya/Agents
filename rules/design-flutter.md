# デザイン：Flutter・Android（Material 3）

[design.md](design.md) の続き。Flutter の画面を作る・直す・レビューするときに、design.md の 0〜8章・10.1・10.5・11章と合わせて読む（設定・最初の案内・学習・課金の画面は `design-screens.md` のその節も） — 環境ごとの節だけを分けて、関係ない環境の決まりを毎回読まずに済むようにした（2026-12-03）。
節の番号は design.md と同じ（9章＝確認手順、10章＝環境別の型）。他のファイルが「design.md 9章」「10.3」と書いていたら、ここを指す。

## 9. 確認手順

F1. **計測**：`flutter analyze` が No issues
F2. **検索**：トークンのファイル（`lib/core/constants/` など）を除いて、次の件数を数える。前半4つは直書きの値（0章）、後ろ3つは文字サイズ設定の固定・タップ領域の縮小・キーボード時の非リサイズ（7章）。`fontSize: *(1[0-2]|[0-9])\b` が 13px 未満
   ```sh
   grep -rnE 'Color\(0x|fontSize: *[0-9]|EdgeInsets\.(all|symmetric|only)\([^)]*[0-9]|SizedBox\((height|width): *[0-9]|TextScaler\.noScaling|textScaleFactor:|MaterialTapTargetSize\.shrinkWrap|resizeToAvoidBottomInset: *false' lib --include='*.dart' | grep -v 'core/constants/'
   ```
   続けて `node "$ZAYA_DIR/tools/app-check.mjs" <repo>` を `fail=0` にし、`[WARN]` に出た画面には閉じる test を足す（やめられない画面・読み上げに混ざる見えない字を、書き方で見つける）
F3. **目視**：幅 360 / 600 / 840 logical px のスクショを撮る。文字サイズは 1.3 倍と端末の最大で確認し、いちばん小さい iPhone（SE、375×667）と最大の文字を重ねて全画面を見る（見る点は `design-ios.md` 9章）。入力欄はキーボード表示時、ダーク対応ならライト／ダーク両方で見る。グレースケール・縮小・補足の確認は `design-web.md` 9章の 3 と同じ。F1・F2 の出力、スクショ、操作結果を残す

- 大きな文字（design.md 7章「大きな文字で崩さない」）は、横並びを `Wrap` か `LayoutBuilder` で縦に替え、ボタンは `ConstrainedBox` の最小高さにして高さを固定せず、長い文は `Flexible` で折り返す — 横1行の `Row` のままだと、文字を大きくしたとき値段と名前がぶつかる
- Flutter の主要導線は VoiceOver／TalkBack で完走し、最大文字サイズでも操作でき、入力中に意図せず画面を切り替えない — 見た目だけでは読み上げや入力の中断を検出できないため。
- 画面の test（golden・スクショの書き出し）では、アプリが使う書体を全部 `FontLoader` で読み込み、OS の書体（Hiragino Sans など）を名前で指している所には同じ字の入った書体を同じ名前で読ませる。読み込まないと文字が「■」の四角になる。「■」を見たら、不具合と書く前に書体を疑う — Zaza の読解の文が四角になり、レビューがアプリの伏せ字と読んだ（Zaza #96、2026-12-13）
- 主な画面の widget test に `meetsGuideline` を 4 つ入れる：`androidTapTargetGuideline`・`iOSTapTargetGuideline`・`labeledTapTargetGuideline`・`textContrastGuideline`（`tester.ensureSemantics()` のあとで `expectLater(tester, meetsGuideline(...))`）。わざと外すときは理由を test に書く — 押せる大きさ・読み上げの名前・文字のコントラストは、画面を見ても抜けに気づきにくいため。[Accessibility testing](https://docs.flutter.dev/ui/accessibility/accessibility-testing)
- `templates/flutter-test/app_checks.dart` をアプリの `test/support/` に写し、次の 4 つを test にする。どれも書いた決まりだけでは防げなかったか、スクショでは見えない（2026-12-24 の 4 アプリの直し）
    - `expectNoBrokenWords`：主な画面・知らせ・確認の文を、幅 320〜402 と文字 1〜2 倍で組み、語の途中の折れで落とす。文を足したら、その画面も通す — 折れの決まり（design.md 1章）があっても、サインバイノーと Zaza で直しが 11 本要った
    - `expectCloses`：`PopScope` で閉じるのを止める画面。何もせずに ×・途中で ×・端末の戻るの 3 つで閉じる — サインバイノー #463
    - `expectTypable`：入力欄のある画面。枠の端を押す・前の値がある欄に 1 字ずつ打つ・打つ間も返事をする文が見える・完了を押しても値が残る — 「5,000」に打つと「5,000,128」、「できた」で値が消えた（サインバイノー #453・#462）、返事をする文が隠れた（Futari #345）
    - `expectEveryLongUser`：最初の画面と、日ごとに数が増える画面（`app-flow.md` 5章「長く続けた人」）
- Flutter の部品は `flutter-add-widget-preview` で通常・空・読み込み中・エラーと長いモンゴル語を、サイズ・文字倍率・ライト／ダーク別に並べて確認し、Native の動作は実機でも検証する — 状態や翻訳の退行を比較しやすくし、Web の preview で OS の挙動を確認済みにしないため。

## 10.3 Android（Flutter・Material 3）

- Flutter は Material 3 の部品を使う。iPhone でも出すアプリは、iPhone で OS の作法（safe area、端からのスワイプで戻る、視差効果を減らす）を守り、`Switch.adaptive` `showAdaptiveDialog` `CircularProgressIndicator.adaptive` などの adaptive 版を使う
- 文字の段（Material 3、sp）：Display L 57 / M 45 / S 36、Headline L 32 / M 28 / S 24、Title L 22 / M 16 / S 14、Body L 16 / M 14 / S 12、Label L 14 / M 12 / S 11。`TextTheme` の役割で指定し、画面ごとに大きさを選ばない。本文は Body L、和文の最小 13（Body S・Label S は欧文と数字だけ）。端末の文字サイズ設定を固定しない
- 画面の幅で配置を変える（端末の種類や向きで分けない。`MediaQuery.sizeOf` / `LayoutBuilder`）：compact 〜599（`NavigationBar` 3〜5個、余白 16）／ medium 600〜839（`NavigationRail`、余白 24）／ expanded 840〜1199（rail か drawer、一覧と詳細の2枚）／ large 1200〜。本文は最大 640〜800 で中央に置き、伸ばさない。向きを固定しない
- 形（Material 3 の段）：0 / 4 / 8 / 12 / 16 / 28 / 全丸。素材の角丸があればそれを3段に当てる
- 色：`ColorScheme` の役割（primary / onPrimary / surface / surfaceContainer* / outline / error）に素材のトークンを入れる。`fromSeed` を使うなら seed は素材の主色。壁紙の色（Dynamic Color）は依頼が無ければ使わない — ブランドの色が端末ごとに変わる
- 起動画面の地の色（iOS は `LaunchBackground`、Android は `launch_background` と Android 12 以降の splash の `windowSplashScreenBackground`）は、最初に開く画面の地の色と同じにし、ライトとダークの対で持つ。Flutter の初期の白のまま残さない — サインバイノーはアプリの色に変えてある（Futari の iOS でも #266 で直した、2026-12-18）
- 奥行きは surface の色の段（tonal elevation）で付け、任意の影を足さない
- 動き（Material 3 の spring、damping / stiffness）：小さい部品 0.9 / 1400、画面の一部（シート・drawer）0.9 / 700、全画面 0.9 / 300。色・透明度は damping 1.0（3800 / 1600 / 800）。時間で書くなら `Durations.short4`（200ms）〜`medium2`（300ms）と `Easing.emphasizedDecelerate`（出る）/ `emphasizedAccelerate`（消える、出るより短く）。`MediaQuery.disableAnimations` で切る
- 戻る：predictive back を有効にし（`android:enableOnBackInvokedCallback="true"`）、`PopScope` で未保存のときだけ止める。閉じると決めた後は `pop` で閉じる（`maybePop` は同じ `PopScope` にもう一度止められ、画面が固まる）。止める画面には、何もせずに ×・途中で ×・端末の戻るの 3 つで閉じられる test を必ず付ける（`templates/flutter-test/app_checks.dart` の `expectCloses`）— サインバイノーの力試しは、1 問も答えずに × を押すと固まった。公開した版に入った（#463、2026-12-24）。edge-to-edge にして `SafeArea` / inset で system bar とキーボードを避ける
- 主操作が1つの画面は FAB を1つ。一時的な知らせは `SnackBar`（取り消し付き）、割り込むのは判断が要るときの dialog だけ
- 確かめる：上の 9章。
