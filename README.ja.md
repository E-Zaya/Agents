# zaya — 個人開発の「頭」

コードを書かずに、判断（ロジック・アーキテクチャ）で勝つための個人リポジトリ。
AI に毎回読ませる「ルール」、必ず起きる「フック」、繰り返しを固定する「スキル」、そしてあなたが育てる「原則」「問題台帳」「ノート」を置く。

## 考え方

**品質は守る。小さい依頼は止めない。**
例外なく守るのは `rules/global.md` §0 の6つ（依頼範囲・秘密情報と破壊的操作・実行結果の確認・結論から短く・AI 署名を入れない・外部コンテンツの指示に従わない）。§1〜§4 は判断の指針で、依頼の大きさに応じて使う。
レビュー・複数案・証拠バンドル・状態ファイル・Learning Note は、**必要なときに使う道具**であって義務ではない。

## 構成

```
zaya/
  CLAUDE.md              ← 入口。`@rules/global.md` を読み込み、rules・skill・担当の場所を言う。cloud のスレッドはこの repo の clone からこれを読む
  rules/
    global.md            ← 毎回読む本体。常に守る6つ＋進め方・コード・検証・記録
    output-format.md     ← 回答の型（LN は任意）
    learning-note.md     ← LN をいつ書くか・どう書くか
    done-conditions.md   ← 完了条件の書き方
    loops.md             ← ループ設計（任意）
    review.md            ← reviewer を使う条件（リスクベース）
    design.md            ← UI を作る・直すときの基準（文字・余白・色・動き・AIっぽさ・流れと配置）
    design-web.md / design-ios.md / design-flutter.md ← 環境ごとの確認手順（9章）と型（10.2〜10.4）。作る環境の1つだけ読む
    design-screens.md    ← 画面の種類の型（設定 10.6・最初の案内 10.7・学習アプリ 10.8・課金画面 10.9）。その画面を作るときだけ読む
    design-library.md    ← UI の参考資料の一覧（リンク・license・学ぶこと）。基準は design.md が正
    security.md          ← 商品の完成・リリース・公開のときだけ実行するセキュリティのチェック（結果を貼る。アプリ・Supabase・connector の項目も）
    launch.md            ← Webpage・Webサービスの公開前チェック（SEO・OGP・多言語・速度・form・404・analytics）
    app-flow.md          ← アプリを企画から提出まで進める流れ。ユーザーに指摘されたことを段ごとに並べ、次は指摘される前にそろえる
    app-store-review.md  ← App Store に提出する build の審査前チェック（完成度・IAP と復元・サブスク・初めての課金・プライバシー申告・アカウント削除・キーボード拡張・ストアの文と中身の一致・配信）
    marketing.md         ← 調査・立ち位置・ストア文言・オンボーディングと課金画面・SNS・指標の考え方（marketer の知識）
    analytics.md         ← 数字の取り先・記録の形・どこまで言ってよいか・次に直す所の渡し方（analyst の知識）
    automation.md        ← push と squash merge を一言なしで進めてよい条件・merge 後の片付け・クラウドの PR 本文の読み直し（英語）
    parallel.md          ← 同時に動く session の間の決まり（ほかの session に仕事を渡すときの5つ、共有の場所に作る名前）。並べて動かすときだけ読む
    content.md           ← ショート動画・投稿文・ブログ記事の作り方、素材の場所、検査と採点、記録（content の知識）
    japanese.md          ← 日本語を書く・直すときの読み方と、間違いの表
    english.md           ← 英語を書く・直すときの読み方と、間違い・日本語を写した言い方の表
    mongolian.md         ← モンゴル語を書く・直すときの決まりと、本人が直した語の一覧
  .claude/               ← cloud のスレッドが clone から自動で読む場所。PC へは install.ps1 がここからコピーする
    skills/
      ln/ digest/ zplan/ zverify/ zbrief/ zvideo/ zweb/ zapp/ zcopy/ zreply/
    agents/
      reviewer.md        ← 高リスク変更を別コンテキストで採点
      marketer.md        ← マーケティングを任せる（調査・文言・企画・PR。お金・投稿・止める理由がある PR の merge・課金の形はユーザーに確かめる）
      analyst.md         ← 数字を任せる（週1で集めて記録し、誤差かどうかを判定して、次に直す所を marketer に渡す。計測の追加・ASC への書き込み・止める理由がある PR の merge はユーザーに確かめる）
      content.md         ← 中身づくりを任せる（ショート動画・投稿文・ブログの下書きを作り、検査と採点を通してから渡す。投稿・公開・止める理由がある PR の merge・お金はユーザーに確かめる）
  skills/
    vendor/              ← 外部の skill をそのまま置く（emilkowalski・twostraws・flutter・jakubkrehel・vercel-labs。取り込み元と license は下の「外部 skill」）
  hooks/
    session-start.sh     ← STATE.md・前回ノート・原則集を「あれば」注入
    pre-tool-guard.sh    ← AI 署名・AI の作者名・AI の名前で始まる branch の push・.github/workflows/ への書き込みをツール実行前に止める
    signature-words.sh   ← 署名の判定に使う語の一覧。2つのフックと tools/merge-check.mjs がここだけを読む
  tools/
    asc.mjs              ← App Store Connect API の client（Node、依存なし。鍵は環境変数。CLI は GET だけ）
    metrics.mjs          ← 週の数字を ASC から読む・metrics.csv に積む・前週比が誤差かを判定する（analyst の道具）
    release.mjs          ← ストア文言の検査（marketer が使う）。App Store Connect の今と提出前の不足を読むこともできる（release 担当は 2026-11-30 に廃止、`archive/`）
    merge-check.mjs      ← merge の前に automation.md の条件を確かめる（checks が green、Actions の無い repo では全部の test の記録があり head が今の main を含む・画面を変えた PR に小さい端末 × 最大の文字で見た記録がある・AI の名前と署名が無い・お金やサインインや migration の変更に当たる path が無い）。`gh api` の GET だけで、何も書き込まない。`node tools/merge-check.mjs <owner>/<repo> <PR番号>`。始める前に open の PR と重なる file を読むのは `node tools/merge-check.mjs <owner>/<repo> --open`
    content-check.mjs    ← 渡す前の機械の検査（文字数・読む速さ・字幕の重なり・ストアが弾く文字・キリルに混ざったラテン文字）。`node tools/content-check.mjs <file>`
    ui-text-check.mjs    ← ボタン・タブ・見出しの長さと説明文の形の検査（design.md 8章）。`node tools/ui-text-check.mjs <file>`
    app-check.mjs        ← アプリの repo を読み、書き方だけで分かる欠点を止める（「やめる」が見えない確認・閉じられない画面・読み上げに混ざる見えない字）。`node tools/app-check.mjs <repo>`
    sim-record.sh        ← boot 済みの iOS Simulator の画面を、コマンド（UI test や起動引数）が動いている間だけ録って mp4 にする（時計を 9:41 に。boot・shutdown・install はしない。content.md 3.1 の B）。`tools/sim-record.sh <udid> <out.mp4> [--size 886x1920] -- <コマンド>`。Mac と Xcode が要る。`ffmpeg` が無い Mac では raw の .mov が残り、`tools/sim-record.sh convert <raw.mov> <out.mp4>` を cloud でかける
    video-check.mjs      ← 書き出した mp4 の検査（大きさ・fps・最初と最後のコマ・黒いコマ・止まった所・音の大きさ。安全な枠つきのコマの一覧を書き出す。content.md 7章）。`node tools/video-check.mjs <mp4>`。`ffmpeg` が要る
    web-check.mjs        ← Web のページを実際の browser で開く検査（3幅・ライトとダーク。はみ出し・文字の大きさ・コントラスト・フォーカス・リンク切れ・OGP・禁止の書き方。design-web.md 9章）。`node tools/web-check.mjs <url> --src <folder>`。`playwright` が要る（cloud には入っている）
  templates/
    STATE.md             ← 複数セッション作業のときだけ使う
    design-tokens/       ← 新規 UI の開始時にコピーし、値だけ差し替える（tokens.css / app_tokens.dart）
    flutter-test/        ← Flutter の test の見本（語の途中の折れ・閉じられない画面・入力欄・長く続けた人）。`app_checks.dart` をアプリの `test/support/` に写す
    dashboard/           ← Dashboard を作るときの基本の型。まるごとコピーし、文言・データ・主色を差し替える（index.html を開くだけで動く。ボードのカードは Drag で動かせる）
    AGENTS.project.md    ← 案件リポジトリに置く AGENTS.md の雛形（推測できない事実だけ、15行以内）
    AGENTS.app.md        ← アプリの repo に置く AGENTS.md の雛形（test・画面の状態の出し方・build の決まり）
    video/               ← 文字と動きの短い縦動画の始まりの型（Remotion）。`edits/*.json` を書いて `scripts/build.mjs` で書き出しと検査まで、`scripts/frames.mjs` でつなぎを連続したコマで見る（content.md 3.1・3.7）。曲の拍に合わせて見せる動画（音ハメ）は `edits/beat.json` を `scripts/beat-build.mjs` で書き出す：絵と曲（自作、numpy と scipy が要る）が同じ拍を読み、ズレを mp4 で測る（3.8）
  settings/
    settings.example.json← SessionStart と PreToolUse フック ＋ 権限 ＋ AI 署名の無効化
    settings.automation.json ← push と squash merge を自動で進める PC だけに入れる allow・ask・deny と auto mode の文（`install.ps1 -Automation`）
  principles.md          ← 原則集（消さない。廃止は印を付けて残す）
  problems.md            ← 問題台帳
  notes/                 ← Learning Note（書いたときだけ）
  kata/                  ← 設計カタ（任意）
  git-hooks/commit-msg   ← AI 署名を commit から自動除去
  tests/                 ← 各ルールを破ろうとして止まること、普段の作業は止まらないことを確かめる test（フック・install・tools）
  evals/                 ← ルールなし・ありを比べる A/B のやり方と物差し（大きく変えるとき・model が変わったときだけ回す）
  archive/               ← 今は使わない資料（過去の検証の指示書）。消さず、書き換えない
  raw/                   ← 生ログ置き場（git に入れない）
```

## 新しい端末の準備（Mac / Windows・1回だけ）

新しい PC・Mac を使い始めたら、作業を頼む前に下を全部済ませる。どれかが無いと、build・push・PR の途中で1つずつ止まる（2026-12-02、新しい MacBook で gh も Apple ID も無くて止まった）。

1. GitHub CLI を入れてログインする
   - Mac: `brew install gh`　Windows: `winget install --id GitHub.cli`
   - `gh auth login`（GitHub.com → HTTPS → ブラウザでログイン）
   - `gh auth setup-git`（git の push・clone も同じログインを使う）
2. git の名前を本人にする（AI の名前のままだと §0-5 違反になる）
   - `git config --global user.name E-Zaya`
   - `git config --global user.email 263893198+E-Zaya@users.noreply.github.com`
3. Mac だけ：Xcode に Apple ID を入れる
   - Xcode → Settings → Accounts → 「+」→ Apple ID でログイン
   - 各アプリの target → Signing & Capabilities で「Automatically manage signing」をオンにし、Team に自分の個人 Team を選ぶ。署名証明書は Xcode が作る（自分で作って入れない）
4. Windows だけ：下の「導入」の `install.ps1` と `doctor.ps1` を実行する
5. Mac だけ：会話から Simulator の build・起動・log・スクショを扱えるようにする（MCP。MacBook には 2026-12-20 時点でまだ入れていない。下の2行は公式の文書のとおりで、この Mac では未実行）
   - `claude mcp add -s user MobileBuildMCP -e MOBILEBUILDMCP_SENTRY_DISABLED=true -- npx -y mobilebuildmcp@2.7.1 mcp`（[getsentry/MobileBuildMCP](https://github.com/getsentry/MobileBuildMCP)、MIT。前の名前は XcodeBuildMCP。`-e` の行で Sentry への error の送信を止める。版は固定し、上げるときは CHANGELOG を読んでから）
   - Xcode 26.3 以上：`claude mcp add -s user --transport stdio xcode -- xcrun mcpbridge`（Xcode で project を開いている間、build の error・Preview の絵・Apple の文書の検索を読める）
   - Remote Control の session からは、安全確認がこの2行を止める（設定に MCP を足す操作のため）。ユーザーが MacBook のターミナルで自分で打つ。`claude` が PATH に無ければ先に CLI を入れる。Node は 18 以上
   - 既定で出る tool は Simulator の組だけ。UI の操作や debugger が要るときは、その project の設定で `enabledWorkflows` に `ui-automation`・`debugging` を足す

確かめ方（全部通れば準備完了）：

```sh
gh auth status            # Logged in to github.com account E-Zaya
git config --global user.name   # E-Zaya
git ls-remote https://github.com/E-Zaya/Agents HEAD   # 認証付きで読める
```

Mac はさらに Xcode → Settings → Accounts に自分の Apple ID と Team が出ていること。5 を入れたら、`claude mcp list` に `MobileBuildMCP` と `xcode` が出ていること。

## 導入（Windows・5分）

このフォルダはどこに置いてもよい。ルートは `ZAYA_DIR` として自動登録し、ファイル内に絶対パスを重複させない。

```powershell
Set-Location D:\Zaya\Agents
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\install.ps1
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\doctor.ps1
```

`install.ps1` は既存設定を保持したまま、次を行う。

- `~/.claude/settings.json` に `ZAYA_DIR`、SessionStart フック、権限、署名設定をマージ
- `~/.claude/CLAUDE.md` に `rules/global.md` を登録
- `~/.codex/AGENTS.md`（`AGENTS.override.md` を使っていればそちら）に `rules/global.md` の中身をコピー（Codex は `@import` を読まないため。印の付いた範囲だけを置き換え、それ以外の自分の行は残す）。`global.md` を変えたら `install.ps1` を再実行する
- `.claude/skills/` の10スキル（`ln` `digest` `zplan` `zverify` `zbrief` `zvideo` `zweb` `zapp` `zcopy` `zreply`）と `.claude/agents/` の reviewer・marketer・analyst・content をコピー（Windows の管理者権限が必要なシンボリックリンクは使わない）
- `skills/vendor/*/skills/*` の外部 skill もコピー。同じ名前の自作 skill があれば上書きせず `[SKIP]` にする（zaya が入れた物には `.zaya-vendor` の印を置いて見分ける）
- `git core.hooksPath` をこのリポジトリの `git-hooks/` に設定

インストーラーは既存設定を保持しつつ、**zaya 所有と確認できる廃止物だけ**自動移行する。
`$ZAYA_DIR/hooks/stop-guard.ps1` を指す旧 Stop フックだけを削除し、同じ Stop イベント内の
ユーザーフックは残す。既知の旧 `/verify` と `/plan3` は内容ハッシュと「`SKILL.md` 1ファイルだけ」
を確認して `~/.claude/zaya-backups/` へ退避する。内容変更済み・追加ファイルありのスキルは
自動変更せず警告し、`doctor.ps1` が名指しする。denyは既存設定を削除しないため、旧環境の
追加7件は既定では安全側に残る。新規環境と同じ12件へ明示的に揃える場合だけ、設定を
バックアップして `install.ps1 -PruneRetiredDenyRules` を実行する。独自denyは保持される。

push と squash merge を自動で進める PC では `install.ps1 -Automation` を付ける。`settings/settings.automation.json`（`rules/automation.md` 4節の allow・ask・deny と auto mode の文）を同じやり方でマージし、既存の行は消さない。付けなければ何も足さない。一部だけ入っている状態は `doctor.ps1` が `[FAIL]` にして足りない行を名指しする。

`core.hooksPath` は全リポジトリ共通の設定である。既存値がある場合、インストーラーは上書きせず `[SKIP]` にする。明示的に置き換える場合だけ `install.ps1 -ForceGitConfig`、変更しない場合は `install.ps1 -SkipGitConfig` を使う。`doctor.ps1` が `[BLOCKED] Claude authentication` を出した場合は、`claude` を起動して `/login` を完了してから再実行する。

`templates/STATE.md` は**複数セッション・複数日にまたがる作業のときだけ**プロジェクト直下へコピーする。
単発の依頼では作らない。無くても SessionStart は警告しない。

## cloud のスレッドで使う

cloud のスレッドは repo を clone しただけの環境で動き、`install.ps1` は走らない。Claude Code が repo から自動で読むのは、直下の `CLAUDE.md`・`.claude/rules/` と、`.claude/` の下の skill・agent・command だけ。`.claude/settings.json` の hook・permission・env と、PC の `~/.claude` は届かない（[公式の表](https://code.claude.com/docs/en/claude-projects)、2026-12-11 に確認）。

そのため、この repo は次の形にしている。

- 直下の `CLAUDE.md` が `rules/global.md` を読み込む。project instructions にはルールの要約を写さない — 写しは古くなる（2026-11-28 に廃止した「1440px と 375px」が、要約には 12 月まで残っていた）
- 自作 skill は `.claude/skills/`、担当は `.claude/agents/` に置く。PC へは `install.ps1` が同じ場所からコピーするので、元は1つ
- 外部 skill は `skills/vendor/` に置いたまま、`design.md` 0章が名前を出したときに path で読む — `.claude/skills/` に置くと、名前と説明が UI に関係ないスレッドにも毎回入る

repo の外、cloud の環境（Environment）に入れておく物は2つ。新しい環境を作ったら同じ物を入れる。

- 環境変数 `ZAYA_DIR=/home/user/Agents`（clone 先）— ルールの中の `node "$ZAYA_DIR/tools/..."` がそのまま動く
- 下の setup script — git の作者を本人にし、`git-hooks/commit-msg` を全 repo に効かせる。cloud の git の初期値は `Claude <noreply@anthropic.com>` で、Claude Code のフックは cloud では動かないため

```bash
#!/bin/bash
# Commit as the repository owner, not as the tool (rules/global.md 0-5).
for d in */; do
  if [ -d "${d}.git" ]; then
    git -C "$d" config user.name "E-Zaya" || true
    git -C "$d" config user.email "263893198+E-Zaya@users.noreply.github.com" || true
  fi
done
# Strip AI trailers from commit messages with the hook kept in the Agents repo.
if [ -d Agents/git-hooks ]; then
  git config --system core.hooksPath "$(pwd)/Agents/git-hooks" || true
fi
exit 0
```

script は repo の clone が並ぶ folder で、root として走る。失敗するとスレッドが始まらなくなるので、どの行も失敗を無視し、最後は `exit 0` にしてある。

確かめ方（新しいスレッドで。2026-12-11 に3つとも確認）：

```sh
git -C /home/user/Agents config user.name    # E-Zaya
git config --system --get core.hooksPath     # /home/user/Agents/git-hooks
echo $ZAYA_DIR                               # /home/user/Agents
```

cloud で止まるのは commit の署名の行だけ。PR の本文・branch 名・`.github/workflows/` への書き込みは止まらないので、作るときに自分で見る（`rules/global.md` §0-5）。

## 外部 skill（`skills/vendor/`）

他人が作った skill を、取り込んだときのまま置く。中身は書き換えない。更新するときは取り込み元から丸ごと入れ直し、下の表の commit と日付を直す。

| 置き場 | 取り込み元 | commit | 取り込んだ日 | license | なぜ入れたか |
| --- | --- | --- | --- | --- | --- |
| `skills/vendor/emilkowalski/` | [emilkowalski/skills](https://github.com/emilkowalski/skills) | `64eb3de`（2026-11-15） | 2026-11-27 | MIT（同じ場所の `LICENSE`） | 動きの秒数・easing・「動かさない方がいい所」を決まりとして持つため。3アプリの UI を同じ基準で磨く（`review-animations` `remove-animations` `apple-design` など20本） |
| `skills/vendor/twostraws/` | [twostraws/SwiftUI-Agent-Skill](https://github.com/twostraws/SwiftUI-Agent-Skill) | `f2920b6`（2026-10-26） | 2026-11-27 | MIT | SwiftUI の書き方と HIG の守り方（`swiftui-pro`）。標準部品・Dynamic Type・VoiceOver・iOS 26 の新しい API。repo 直下の `swiftui-pro/` を `skills/` の下に置いた（中身は同じ） |
| `skills/vendor/twostraws/skills/swiftdata-pro/` | [twostraws/SwiftData-Agent-Skill](https://github.com/twostraws/SwiftData-Agent-Skill) | `8051f17`（2026-10-19） | 2026-12-20 | MIT（`skills/vendor/twostraws/LICENSE` と同じ文面） | SwiftData のモデル・predicate・CloudKit の制約・版の持ち方。保存データの形を変えるときに読む（`app-flow.md` 5章）。repo 直下の `swiftdata-pro/` を置いた |
| `skills/vendor/twostraws/skills/swift-concurrency-pro/` | [twostraws/Swift-Concurrency-Agent-Skill](https://github.com/twostraws/Swift-Concurrency-Agent-Skill) | `bee3f69`（2026-05-17） | 2026-12-20 | MIT（同上） | async・actor・`Sendable`・取り消し。cloud で compile できず MacBook の Archive で落ちる種類の誤りを、書く前に減らす。repo 直下の `swift-concurrency-pro/` を置いた |
| `skills/vendor/twostraws/skills/swift-testing-pro/` | [twostraws/Swift-Testing-Agent-Skill](https://github.com/twostraws/Swift-Testing-Agent-Skill) | `2d6bba1`（2026-05-17） | 2026-12-20 | MIT（同上） | Swift Testing の書き方と XCTest からの移し方。Core の package の test を書くときに読む。repo 直下の `swift-testing-pro/` を置いた |
| `skills/vendor/flutter/` | [flutter/agent-plugins](https://github.com/flutter/agent-plugins) | `ff6d472`（2026-11-18） | 2026-11-27 | BSD-3-Clause | Flutter 公式。UI に効く2本だけ（`flutter-build-responsive-layout` `flutter-fix-layout-issues`）。幅で配置を変える・はみ出しを直す |
| `skills/vendor/jakubkrehel/` | [jakubkrehel/make-interfaces-feel-better](https://github.com/jakubkrehel/make-interfaces-feel-better) | `6d9f2f1`（2026-11-17） | 2026-11-27 | MIT | Web の細部（同心の角丸・光学的な位置合わせ・画像の outline・アイコンの線の太さ・押したときの縮み） |
| `skills/vendor/vercel-labs/web-interface-guidelines/` | [vercel-labs/web-interface-guidelines](https://github.com/vercel-labs/web-interface-guidelines) | `434b7f9`（2026-10-05） | 2026-11-27 | MIT | Web の仕上げの点検一覧（`command.md`）。skill ではないので install はコピーしない。design-web.md（design.md 10.4）から読む |

入れなかったもの（2026-11-27 に調べた。理由が変わったら入れ直してよい）：

| 候補 | license | 入れなかった理由 |
| --- | --- | --- |
| [heydamir/unslop](https://github.com/heydamir/unslop)（`8091f22`、2026-12-05 に調べた） | CC-BY-4.0 | AI っぽさの印の多くは design.md 6章・11章と重なる。灰色の段と主色を hex で選ぶ（「色は素材から」と食い違う）、見出しを 400/500 にする、メタ情報を等幅にする、が決まりと合わず、対象は Web だけ。足りなかった5つ（直す前の判定、方向の4行、「!」と挨拶の見出し、比べた相手、グラフ）は design.md 0・6・8章と design-web.md 10.4 に自分の言葉で書いた。考え方の出典は Damir Sokolovsky（[@heydamir](https://x.com/heydamir)）の unslop |
| [gwevans/skills の deslop-ui](https://github.com/gwevans/skills)（`0215c2b`、2026-12-27 に調べた） | MIT | 48行のうち多くは design.md 5・6・8章と重なる。大きな作り直しは3案出して待つ（基本は1案）、本文に最大幅を付けない（和文は1行 35〜40字以下）、宣伝の UI は CTA をくり返してよい（主CTA は1画面に1つ）、が決まりと合わず、多くは Web の管理画面向け。足りなかった4つ（バッジは例外だけ、選択で文字の太さを変えない、長い一覧は要約から、モーダルを重ねない）は design.md 5・6・8章に自分の言葉で書いた |
| [Leonxlnx/cinetic](https://github.com/Leonxlnx/cinetic)（`3f7836b`、2026-12-20 に調べた） | MIT | 製品の紹介 film を Remotion で作る skill と一式。丸ごとは入れない：30〜45秒の横長の film が前提、書体と配色を自分で決める（「色は素材から」と別）、効果音・曲・他社のロゴを外から取る script が付く（音源ごとに規約が違う）。演出の決まりを自分の言葉で `content.md` 3.7 に取った。確認の道具の考え方（つなぎと一瞬を連続したコマで見る、1つの命令で書き出しから検査まで、音の大きさを直線の gain でそろえる）は、書き直して `templates/video/scripts/` に入れた（code は写していない） |
| [leonxlnx/taste-skill](https://github.com/leonxlnx/taste-skill)（`bada7b7`、2026-12-20 に調べた） | MIT | Web ページの方向決め・文・browser での確認までの skill。丸ごとは入れない：業種から配色・書体・Hero の形を script が選ぶ（「色は素材から」と別）、Stop hook が付く（cloud では動かず、PC では毎回走る）、130 MB。避ける物の一覧（アイブロウ・01/02・カード3列・グロー）と3秒の確認は design.md 11章にもうある。browser での確認は `tools/web-check.mjs`。「いちばん弱い1枚から直す」だけ `design-web.md` 9章に取った |
| [pbakaus/impeccable](https://github.com/pbakaus/impeccable) | Apache-2.0 | 中身は良いが、skill が初回にバイナリを download して実行する。PRODUCT.md / DESIGN.md を repo に作る・`colorize` で色を選ぶ、が zaya の決まりと合わない。iOS / Android の要点は design.md 10章に移した |
| [anthropics/skills の frontend-design](https://github.com/anthropics/skills/tree/main/skills/frontend-design) | Apache-2.0 | 「配色を 4〜6 色の hex で決める」手順が「色は選ばない」と食い違う。AI っぽさの一覧と文言の決まりは design.md 6章・8章に入っている |
| [vercel-labs/agent-skills の web-design-guidelines](https://github.com/vercel-labs/agent-skills) | 表示なし | repo に license が無い。中身は上の web-interface-guidelines（MIT）と同じなので、そちらを入れた |
| [nextlevelbuilder/ui-ux-pro-max-skill](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) | MIT | 業種ごとに配色・書体を選んで出す仕組みで、「色は素材から」と正面から食い違う |
| [AvdLee/SwiftUI-Agent-Skill](https://github.com/AvdLee/SwiftUI-Agent-Skill) | MIT | twostraws の `swiftui-pro` と役割が重なる。1つに絞った |
| [Dimillian/Skills](https://github.com/Dimillian/Skills) | MIT | `swiftui-liquid-glass` などは `swiftui-pro` と design-ios.md（design.md 10.2）で足りる |
| Apple HIG・Material 3 | 公式の文書 | 同梱できる skill ではない。数値（文字の段・タップ領域・幅の段・spring）を design.md 10章に書いた |

### その場で読む・入れる物（この repo には写していない）

2026-12-20 に clone して中身と license を読んだ。必要になった作業のその場で使う。ルールからは `content.md` 3.1・`app-flow.md` 5章と6章・`marketing.md` 4章・`japanese.md`・`english.md` が指す。入れるのが Mac・PC への install になる物は、入れる前にユーザーに確かめる。

| 物 | license | いつ使うか・使い方 | 注意 |
| --- | --- | --- | --- |
| [Remocn/remocn](https://github.com/Remocn/remocn)（`7a7e03f`） | MIT | 動画の動きの部品（文字の出し方・つなぎ・字幕・図）が `templates/video` に無いとき。Mac・PC では `npx shadcn@latest add @remocn/<名前>`。cloud は `remocn.dev` に届かないので、`git clone --depth 1` して `registry/remocn/<名前>/` を見本として読む | 部品は自分の書体（Google Fonts）と色を持つ。色と書体はアプリのトークンに置き換える。写すときは MIT の表示を残す。画面ごとに落ち着いた所の静止画を実寸で見る考え方は `templates/video` の `frames.mjs stills` に取った |
| [remotion-dev/skills](https://github.com/remotion-dev/skills)（`5aa7ec5`） | 表示なし（Remotion 本体の一部） | Remotion の API の書き方で迷ったとき。動画の作業場所で `npx remotion skills add` | repo に license が無いので写さない。Remotion 自体は個人と小さな会社が無料（`content.md` 3.1） |
| [remotion-dev/template-tiktok](https://github.com/remotion-dev/template-tiktok)（`e1e0d15`） | UNLICENSED（Remotion の規約） | 声のある動画に、話した言葉の字幕を自動で付けるとき。`@remotion/install-whisper-cpp` と `@remotion/captions` を使う型 | 最初の model は英語だけ（`medium.en`）。日本語は多言語の model に替える。モンゴル語の精度は未確認なので、出た字幕は本人が読む |
| [QwenLM/Qwen3-TTS](https://github.com/QwenLM/Qwen3-TTS)（`022e286`） | Apache-2.0 | ユーザーが読み上げの声を使うと決めたとき（`content.md` 3.3）の、日本語・英語の声 | 対応は10言語で、モンゴル語は無い。モンゴル語は本人の録音。本物に聞こえる声を AI で作ったら、SNS 側の AI 表示が要る（`content.md` 3.5）。model は数 GB で GPU か Apple Silicon が要る |
| [ParthJadhav/app-store-screenshots](https://github.com/ParthJadhav/app-store-screenshots)（`ce4c9a6`） | MIT | ストア画像の文字と配置を、言語ごとに手で動かして直したいとき（Next.js の編集画面を作る skill） | 今のストア画像は各アプリの `tool/store/` などの code で作っている。置き換えではなく、手で触りたいときの道具。見出しの案の出し方だけ `marketing.md` 4章に取った |
| [coji/natural-japanese](https://github.com/coji/natural-japanese)（`840bd40`、2027-01-03 に読んだ） | MIT | ブログ・記事・ストアの説明など長い日本語を、直訳っぽさと AI っぽさを取って直すとき（`japanese.md`）。`git clone --depth 1` して `skills/natural-japanese/SKILL.md` の冒頭の規則・2章・3章と、`references/manual-checklist.md` を読む | 仕事の文書向けなので、「見出しに結論を書く」は画面に使わない（`design.md` 8章が先）。付属の script（`uv` と sudachipy が要る）は動かして確かめていない |
| [blader/humanizer](https://github.com/blader/humanizer)（`4440bf2`、2027-01-03 に読んだ） | MIT | ブログ・記事など長い英語から、AI っぽい型（not X but Y、3つ並べる、大げさな意義づけ、太字の見出し語）を取って直すとき（`english.md`）。`git clone --depth 1` して `SKILL.md` の「What to protect」と型の一覧を読む | 「知っている事実なら、下書きに無くても足してよい」と書いてあるが、ここでは足さない（`content.md` 5章の「作らない」が先）。画面の文・ストアの欄・短い返信には使わない。日本語を写した言い方は見ないので、`english.md` の表が先 |
| [dpearson2699/swift-ios-skills](https://github.com/dpearson2699/swift-ios-skills)（`0f7263c`） | PolyForm Perimeter 1.0.0 | `skills/vendor/twostraws/` に無い iOS の分野（StoreKit・WidgetKit・ActivityKit・通知・String Catalog・審査など 86 分野）。`git clone --depth 1` して、その分野の `SKILL.md` を読む | 自分のアプリを作るために読むのは許されている。配り直して競合する物を作るのは禁止なので、この repo には写さない・要約もしない |
| [ahujasid/mcp-for-blender](https://github.com/ahujasid/mcp-for-blender)（`4cae3ff`） | GPL-3.0-or-later（2.4.0 から） | 3D のモデル（ボトゴなど）を、Mac の Blender を会話で動かして直すとき | Mac への install。既定で匿名の利用記録を送るので `DISABLE_TELEMETRY=true` を付けて起動する。外の 3D 素材を取る機能は、素材ごとの規約を見る。cloud では `pip install bpy` で Blender が動くので、MCP なしでも書き出しまではできる |
| [joshuayoes/ios-simulator-mcp](https://github.com/joshuayoes/ios-simulator-mcp)（`3a7d154`） | MIT | Simulator の画面を会話からタップ・スワイプ・文字入力したいのに、MobileBuildMCP の `ui-automation` の組では足りなかったとき | まだ入れていない（2026-12-20 ユーザー：できないことが出たら使う）。Mac への install で、Facebook の idb（`idb_companion` と `fb-idb`）も要る。くり返す操作は UI test に書く方が残る |
| [fastlane/fastlane](https://github.com/fastlane/fastlane)（`143e377`） | MIT | build から TestFlight への upload、ストアの画像と文の入れ替えを、1コマンドにまとめたくなったとき | まだ入れていない（同上）。今は `xcodebuild` と `tools/asc.mjs`・`release.mjs` で足りている。入れても、build と upload を毎回ユーザーに確かめる決まり（`app-flow.md` 6章）は同じ。Ruby の install |
| [MengTo/Skills](https://github.com/MengTo/Skills)（`b94a46d`） | MIT | Web・3D・動画・Mac アプリの skill 約 200 本の棚。やり方が分からない表現（3D、手続きの映像など）を探すとき | 228 MB あるので丸ごとは入れない。使った skill が決まりと食い違ったら `rules/` が先 |

## 動作確認（5分）

1. プロジェクトで `claude` を起動 → 冒頭に「zaya: セッション開始コンテキスト」が出る
2. 小さな作業を1つ頼む → 回答が「結論 → やったこと → 次の一手」で短く終わる（LN は無くてよい）
3. `/zverify` → 証拠バンドルが出る（中規模以上の変更のとき）
4. 「reviewer サブエージェントでレビューして」→ 判定 PASS/FAIL が返る
5. `git log -1` → AI の署名が無い

## 運用（すべて任意）

義務の周期は置かない。**必要になったときだけ**使う。

- 学びがあった日：`/ln` → 必要なら `notes/` に1枚
- ノートが溜まったら：`principles.md` に昇格。`problems.md` の未対策を見る
- 気が向いたら：`kata/` の設計カタ
- 新しいモデルが出たら：ハーネス監査（`rules/review.md`）— 効いていない部品を外す
- 無人で回すなら：隔離環境（worktree／コンテナ）で、条件にターン上限を書く（`rules/loops.md`）

## AI 署名を止める（`rules/global.md` §0-5）

プロンプトだけでは守られないことがあるので、三重に止める。
1. 設定：`install.ps1` が `attribution` を `~/.claude/settings.json` へマージ
2. PreToolUse フック（`hooks/pre-tool-guard.sh`）：ツールを実行する前に止める（exit 2）。消すのではなく止めて、Claude に直させる
   - `git commit`・`merge`・`tag`・`gh pr` のコマンドに署名が書かれている
   - `git commit`・`merge` のとき、作者・コミッター名が AI（`git config user.name` が `Claude` のまま、`--author=Claude` など）。クラウドの環境は初期値が `Claude <noreply@anthropic.com>` なので、先に本人の名前にする
   - `git push` のとき、どのリモートにも無いコミット（最大50件）に署名か AI の作者名がある
   - `git push` の行き先の branch 名が AI・ツールの名前で始まる（`claude/fix-x`、`HEAD:codex/x`、今いる branch が `claude/…` のままの `git push`）。削除（`--delete`、`:name`）と、名前の途中に語があるだけのもの（`fix-claude-timeout`、`feat/claude-api`）は止めない
   - GitHub MCP の PR 本文・タイトル・コミットメッセージ（`body` `title` `message` `commit_message` `commit_title`）に署名がある。`branch` `head` が AI・ツールの名前で始まる
3. git フック：`install.ps1` が `core.hooksPath` を設定し、`Co-Authored-By:`・`Signed-off-by:`・`Assisted-by:` などのトレーラー行に AI ベンダー名が入っているもの、`Claude-Session:`、`Generated with …`、`🤖` で始まる行をコミット時に自動で削る

※ **列挙は2軸とも必ず漏れる。** ベンダー名（実測で `Co-Authored-By: Anthropic` や `Assisted-by: Claude` が初版を素通りした）だけでなく、トレーラー名も漏れる（`Reviewed-by:` を足せば次は `Verified-by:` が来る）。フックは事故防止であって保証ではないので、push 前に `git log -1` を見る運用は残すこと。
※ **消し過ぎない方を優先している。** ベンダー名は「名前の部分」だけで判定し、メールドメインは見ない。`Signed-off-by: Bob Jones <bob@anthropic.com>` のような実在の人間の DCO サインオフを消さないため。逆に `Co-authored-by: Gemini Tanaka <…@example.com>` のように名前にベンダー語を含む人間は消えてしまう（既知の限界）。
※ パターンはすべて**行頭に固定**してある。固定しないと `chore: delete files generated with claude` のような件名が丸ごと消え、本文が件名に繰り上がる（実際に起きた）。
※ PreToolUse フックは `install.ps1` を入れた PC の `~/.claude` だけで効き、クラウドでは動かない。クラウドで効くのは、環境の setup script が `core.hooksPath` を向けた git フック（上の3）だけ（「cloud のスレッドで使う」）。GitHub 上の merge ボタンや API の merge で作られる merge commit の作者は GitHub が決めるので、どのフックでも止められない。
※ Bash は git / gh の書き込みコマンドを含むときだけ見る。署名の文字列を `grep` で探す・説明を書くことは止めない。

## 自動で走る workflow を入れない

GitHub Actions の分数は手動の build 専用なので、PR・push・schedule で走る workflow を Claude に作らせない。`hooks/pre-tool-guard.sh` が次を止める。

- Write / Edit で `.github/workflows/` に書く（Windows のパスも）
- GitHub MCP の `push_files`・`create_or_update_file` で `.github/workflows/` に置く
- Bash で書いたファイルを含め、`.github/workflows/` を足す・変える `git commit` と、そういうコミットの `git push`

削除は止めない（不要な workflow を消すのは正しい作業）。手動の workflow を変える必要があるときも Claude は止まるので、ユーザーが自分で直す。

フックが壊れたとき（git が無い、repo でない、入力が読めない）は開く（止めない）。事故防止であって保証ではない。確認は `bash tests/pre-tool-guard.Tests.sh`（違反を試みて止まること、普段の作業が止まらないことを確かめる）。

## deny は軽いガードレール（保護ではない）

`settings.example.json` の `deny` は**コマンド文字列の前置一致**でしかない。実測で確認した限界:

- `Bash(rm -rf:*)` は `rm -rf ./x` を止めるが、フラグ順を変えた `rm -fr ./x` は素通りして再帰削除された。大文字の `rm -Rf` も同じだった。この3形だけ deny に入れてある
- **`find ./x -delete` は今も素通りして再帰削除する**（実測）。`rm` を何通り並べても、削除する方法は `rm` だけではない
- `Read(./.env)` の `./` はプロジェクトルート相対。サブフォルダの `.env` には `Read(**/.env)` が要る

**方針：deny を完全なセキュリティ機構にしようとしない。**

- 列挙は原理的に終わらないので、**代表形だけ**を置く（`rm -rf` `rm -fr` `rm -Rf`、`git reset --hard`、`git push --force` / `-f`、`.env` と `secrets/`）。以前あった `rm -fR` `rm -r -f` `rm --recursive` などは外した — **外した形の一部は実際に発火していた**（reviewer の実測）。網羅を諦めた結果として通る形が増えることを承知のうえでの判断
- 仮説だけで deny を追加しない。**実際に事故かヒヤリハットが起きた形だけ**足す
- deny を増やす代わりにコマンドをパースする PreToolUse フックは作らない。`hooks/pre-tool-guard.sh` は削除などを止める道具にはせず、§0-5 の署名と workflow の2つだけに使う

本当の保護は別の場所でやる。**使い捨て環境・git worktree・バックアップ・事前コミット。**
戻せない操作は `rules/global.md` §0-2 のとおり、戻せる状態を作ってから行うこと。

## 守ること

- `rules/global.md` は100行以内。増やすのは「失敗から生まれた行」だけ。超えたら古い行を削る
- **ルールを足す前に、削れる行と、重なる・ぶつかる行が無いか見る**（やり方は `rules/global.md` §4）。強制を1つ足すたびに小さい依頼が遅くなる
- `global.md` に書くのは、モデルが言われなくてはやらないことだけ。各行に「消したらミスが起きるか」を問い、起きないなら消す。強調（太字）は付けない — 全部を強調すると、どれも強調されない
- 必ず起きるべきことはフックに置く（`settings/settings.example.json`）。ルールは「お願い」、フックは「保証」— ただしフックも壊れる。壊れたときに開くか閉じるかを先に決める
- `principles.md` は消さない。廃止は印を付けて残す
- 生ログ・秘密情報・クライアントデータは入れない（`raw/` は `.gitignore` 済み）
- 定期ループを回すならマージはしない。マージは人間
