# Claude Review handoff — first test fixes

## Scope

2026-09-04 の第1回動作検証で判明した、Windows上の導入・パス・Stopフック・`/verify` 衝突を修正した。zaya の判断ルール自体の厳しさは変更していない。

## Changed

- ルートを `settings.json` の `env.ZAYA_DIR` に一元化し、テンプレートでは `{{ZAYA_DIR}}` を使用
- `install.ps1` を追加。既存 settings、permissions、hooks を保持・重複排除してマージし、4スキルと reviewer をコピーする
- `doctor.ps1` を追加。認証、設定、フック、スキル、reviewer、git hooksPath を PASS / FAIL / BLOCKED で診断する
- SessionStart はスクリプト自身の位置からルートを解決できるようにした
- jq 依存の `stop-guard.sh` を廃止し、Windows PowerShell 5対応の決定的 `stop-guard.ps1` に置換
- zaya の `/verify` を `/zverify` に変更し、Claude Code 内蔵 `/verify` との衝突を解消
- reviewer、LN、loops、README の固定 `~/Desktop/zaya` 参照を `ZAYA_DIR` ベースへ変更

## Executed evidence

- `tests/stop-guard.Tests.ps1`: 7 PASS on PowerShell 7 and Windows PowerShell 5.1
  - LNなし回答をblock
  - 質問だけの回答をallow
  - `v1.2` を含む質問だけの回答をallow
  - 回答本文付きの末尾質問をblock
  - 末尾に1件のLNがあればallow
  - 末尾に3件のLNがあればallow
  - LNが4件ならblock
- `tests/install.Tests.ps1`: 全PASS
  - 既存 theme/tui、permission、hookを保持
  - JSONの単一要素配列を配列のまま保持
  - 2回実行してもhook/permissionを重複登録しない
  - `ln digest plan3 zverify` と reviewer をコピー
  - project-local doctorが全PASS（auth/gitはテスト上skip）
- `C:\Users\<user>\Desktop\zaya-test` へ project-local 導入後、Claude初期化で次を実出力
  - `SessionStart:startup` outcome `success`
  - `slash_commands`: `digest`, `ln`, `plan3`, `zverify`
  - `agents`: `reviewer`
  - zaya旧 `/verify` は不在、Claude内蔵 `/verify` のみ
  - 最終版を2回導入後も `SESSION_HOOKS=1`, `STOP_HOOKS=1`
- Windows PowerShell 5から install/doctorを実行できた
- doctorの認証結果: `[BLOCKED]`、`loggedIn: false`, `authMethod: none`

## Bugs found while fixing

1. BOMなしUTF-8の日本語入り `.ps1` は Windows PowerShell 5 が誤読した。Stopガード本体をASCIIのみとし、日本語カテゴリをUnicodeコードで照合した。
2. PowerShell関数の出力展開により、JSONの要素1つの配列がオブジェクトへ潰れ、Claude Codeがhooksを黙って無視した。配列を単一オブジェクトとして返す実装と型テストを追加した。
3. 初版マージは既存permissions/hooks配列を上書きする可能性があった。正規化JSONで重複排除しながら配列を併合するよう変更した。
4. 第1 reviewer はテストスクリプト自体の日本語をPowerShell 5.1が誤読することを検出した。`.ps1` テストもASCII化し、PowerShell 5.1で両テスト exit 0を確認した。
5. 第1 reviewer は `v1.2を選びますか？` を誤blockすることを検出した。`.` の直後が空白または行末の場合だけ回答文区切りとして扱い、バージョン番号を許可するテストを追加した。
6. 第1 reviewer は旧 `/verify` が更新導入で残ることを検出した。既知の旧ファイルhashだけを `~/.claude/zaya-backups/` へ退避し、未知のカスタム `/verify` は触らない移行にした。
7. 第1 reviewer は既存global `core.hooksPath` の無断上書きを検出した。既存値は既定で保持し、`-ForceGitConfig` 指定時だけ置換するよう変更した。隔離git configで保持・明示置換の両方をテストした。

PowerShell 5.1 の最終回帰では、旧zaya `/verify` の退避、未知custom `/verify` の保持、既存global hooksPathの保持、`-ForceGitConfig`での明示置換を含む全テストがexit 0だった。

第2 reviewer は、既知の旧 `SKILL.md` に補助ファイルだけ追加した利用者カスタマイズが退避される境界を検出した。移行条件を「既知hashかつディレクトリ内が `SKILL.md` 1ファイルだけ」に限定し、`custom-user-note.txt` 付きではactive skillを保持する回帰テストを追加した。

## Final reviewer result

`判定: PASS`。Windows PowerShell 5.1でStop 7件とinstall全件がexit 0。既知旧verifyだけを退避し、通常・隠し補助ファイル付きの利用者カスタマイズを保持すること、既存global hooksPathを既定で保持することを別コンテキストで確認した。未検証は実ユーザー `~/.claude`、実global git設定、Claude認証後の統合動作。

## Not completed

- 実ユーザーの `~/.claude` へのインストールとグローバル `core.hooksPath` 設定は、安全審査が恒久的・全体的変更として拒否したため未実施
- Claude Codeが未ログインのため、4スキルのモデル応答、Claude内reviewer、prompt経由の権限、`/goal` 評価器は未再検証

## Reviewer focus

1. `install.ps1` が既存settingsを壊さず、3回以上実行しても冪等か
2. hook配列のJSON形状がClaude Code仕様どおりか
3. `stop-guard.ps1` が回答本文付きの質問を誤って「質問だけ」と判定しないか
4. コピー同期で削除済み・改名済みスキルが利用者側に残留しないか
5. グローバル導入後に deny/allow と `/goal` を実動作で検証すること

## Next action

ユーザーが `~/.claude` とグローバルgit設定への変更を明示承認した後、`install.ps1` を既定引数で実行し、`doctor.ps1` と `test-2.md` を実行する。
