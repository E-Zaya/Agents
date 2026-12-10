# 完了条件の書き方

作業中の AI は自分で「できた」と判断して止まる。だから完了条件は先に、観測できる形で書く。

reviewer の条件は [review.md](review.md)、小さい変更の簡易検証は `global.md` §0-3 を参照する。

完了条件そのものは**プロンプトの先頭に書く**。無人で回すときは `claude -p "<完了条件つきの依頼>"`。
読むのは作業中のモデル自身なので、条件は「観測可能な出力」で書く。曖昧な条件は自分に甘く解釈される。

## 良い条件の3要素

1. **証明コマンド**を条件に含める：「`npm test` を実行し、出力に `0 failed` が表示されている」
2. **観測できる形**：「動いている」ではなく「`curl localhost:3000/health` が 200 を返した出力が貼られている」
3. **上限**：「または 15 ターン経過したら、残りと原因を報告して止まる」

## テンプレ

```
<対象>が<観測可能な状態>になり、<証明コマンド>の出力が会話に貼られている。
git diff --stat が依頼範囲のファイルだけを含む。
rules/global.md（あれば STATE.md）の仕様に反しない。
15ターン経過で未達なら、残りと原因を報告して止まる。
（高リスクな変更なら）最後に reviewer サブエージェントで判定する。
```

## 例

- ❌ `ログイン機能を完成させる`（何が完成か、後から検証できない）
- ✅ `tests/auth の全テストが通り、pytest の出力に "0 failed" が貼られ、lint が clean。12ターンで止まる`
- ❌ `パフォーマンスを改善する`
- ✅ `ベンチスクリプトの p95 が 200ms 未満と出力され、変更ファイルが api/ 以下のみ。10ターンで止まる`

### 性能の例（手元に Mac がない作業）

MacBook につながる作業（2026-12-01 から）は、Xcode の Instruments と Console で実機・Simulator を直接見る。下は cloud や Windows だけで進めるときの手順 — Mac が無い前提で書いた節なので、使える場面を先に言う

- **終了の分類** — 端末・OS・build・再現時刻を記録し、実機の Analytics Data からログを取得する。Jetsam は対象プロセスの `reason` と `rpages × pageSize`、watchdog は `.ips` の `0x8badf00d` と `Termination Description` を確認し、同じ build の dSYM を保管する — 固定の MB や秒数を仮定せず、終了理由と対象 build を特定するため。[ログ取得](https://developer.apple.com/documentation/xcode/acquiring-crash-reports-and-diagnostic-logs)・[Jetsam](https://developer.apple.com/documentation/xcode/identifying-high-memory-use-with-jetsam-event-reports)・[Watchdog](https://developer.apple.com/documentation/xcode/addressing-watchdog-terminations)
- **Hang** — main thread が実行中か待機中かを切り分け、実行中なら重い処理、待機中なら I/O・lock と待ち先を調べる — 同じフリーズでも直す場所が異なるため。[Apple の解説](https://developer.apple.com/documentation/xcode/understanding-hangs-in-your-app)
- **実機計測** — MetricKit の診断が得られる対象では build・OS・端末・hang duration・stack を確認する。打鍵処理・候補生成・反映は別々の signpost 区間にし、Mac なしで読む検証用には区間ごとの経過時間を集計して残し、打鍵文字は記録しない — アプリ全体の診断を拡張の測定と混同せず、どの処理が遅いかを比較するため。[MetricKit](https://developer.apple.com/documentation/metrickit)・[Signpost](https://developer.apple.com/documentation/os/recording-performance-data)
- **Linux で先に確認** — Apple SDK 非依存の入力ロジックは Linux で `swift test` と固定データの計測を通し、実機の起動・打鍵・メモリは別に測る — Linux の結果から iOS Extension の制約は判定できないため。[SwiftPM](https://docs.swift.org/main/documentation/packagemanagerdocs/swifttest/)

## iOS の build 前チェック

iOS の build は 2026-12-02 から MacBook で回す。詰まっても Codemagic を代案に出さず、MacBook の上で直す。build は毎回ユーザーに確かめてから（前の「Codemagic の手動 build 前チェック」を置き換え）。

- [ ] 前回の検証済み SHA との差分で iOS のコード・共用ロジック・翻訳・asset・依存・entitlements／署名設定を確認し、iOS の再検証が必要な変更があるときだけ build を頼む — build 1 回が MacBook と Simulator を占め、ユーザーの確認も 1 回使うため
- [ ] Flutter は Linux／Windows で依存解決、mn・ja・en の翻訳キーと placeholder の照合、変更対象の `flutter test` を実行し、Swift は上の Linux の確認を使う — build の前にロジックや翻訳の問題を見つけ、Apple SDK・署名・IAP・実機挙動の確認に build を使うため。[Flutter Testing](https://docs.flutter.dev/testing/overview)

## 落とし穴（必ず読む）

- **測るものだけが最適化される。** 決定性と不変条件だけを条件にしたゲームは、全項目を通過して「絵のないゲーム」になった。だから条件文に「仕様と原則集に反しない」を必ず1行入れる
- **条件は「通る側」だけでなく「防がれる側」も書く。** 「テストが通る」だけだと、禁止したはずの操作が素通りしても条件は満たされる。`git diff --stat が依頼範囲のファイルだけ` の1行がその穴を塞ぐ
- 自己申告は完了ではない。証明コマンドの実出力を条件に含める — 「通りました」の一文は証拠ではない
- 無人ループでは権限設定がそのまま効く。ゴールを設定して離れる前に `settings/settings.example.json` の permissions を確認する。ただし文字列 deny は回避できる（README「deny は軽いガードレール」）
- 条件は1つの目的に絞る。複数目的を1条件に詰めると判定が曖昧になる。目的が2つなら依頼も2回
