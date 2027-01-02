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

## 画面・機能の受け入れの場面（作る前に書く）

上のテンプレは「動くか」をコマンドで見る。画面や機能では、それと並べて「使う人がやりたいことを終えられるか」を場面の一覧で先に書く — Web 版からアプリへ移したとき、場面の一覧が無く 19 件抜けた（Futari 2026-12-11）。作る側と評価役が作る前に「完成の形と確かめ方」で合意すると、評価が浅くならない。[Harness design](https://www.anthropic.com/engineering/harness-design-long-running-apps)・[Claude Code best practices](https://code.claude.com/docs/en/best-practices)

- 形は「〇〇の状態で △ を押すと □ が見える」を 5〜15 行。状態は具体的に書く（はじめて・記録 0 件・1 件だけ・写真なし・読み込みに失敗・2 回目・30 日続けた・全部終えた・買っていない・無料を使い切った・通信なし・文字最大）
- 「画面に出した言葉・数・日付を押すと、その中身が開く」「一度だけ出る説明を、あとで開き直せる」の場面を 1 行ずつ入れる（`design.md` 8章）
- 次の3つは、当てはまる画面なら必ず1行ずつ入れる。提出の前（`app-flow.md` 9章）まで待たない — 公開した後に見つかった（2027-01-03 ユーザーが採った案）
    - **続けて2回押す**：2回目が、同じ所に出てきた別の物を押さない。「削除する」「購入」のように戻せない物は、出てから少しの間は効かせない。記録や送信は1件だけになる — 続けて触れると確認を読まないまま学習の記録が全部消えた（サインバイノー #511、Zaza #237）、やっていないセットが入った（筋トレ #150）
    - **開いたまま日が替わる**：前に出したままでも、別のアプリから戻っても、「今日」・数・無料の回数が新しい日になる — 筋トレ #149、サインバイノー #510、Futari #363
    - **途中で切れる**：通信・電話・アプリを閉じるで途中で止まっても、入力した物が残り、やり直しても2件にならず、待つ画面のまま止まらない — 弱い電波で書いた文が消えるか2つになった（Futari #362）、録音が電話で止まると動かなくなった（サインバイノー #502）
- 作る前に、結論も code も渡さない別 context に一覧だけを見せ、足りない場面を足させる。足した一覧で作る
- 作り終えたら各行に ✅／❌／未検証 を付けて PR に貼る。主な道筋に当たる行は `app-flow.md` 5章の test にする
- 例（記録の画面）:「記録 0 件の種目を開くと、数字に前回の値でなく自重 × 10 が入っている」「キーボードが出ても記録ボタンが見える」「価格が読めないとき、設定のパックの行は消えず『価格を確認できません』と出る」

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
