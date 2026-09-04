# Claude Review handoff — second test fixes

## Scope

2026-09-04 の第2回動作検証で出た NG と、検証中に reviewer が見つけた指摘を修正した。
zaya の判断ルール自体の厳しさは変更していない。`/goal` は「参照を外す」方針をユーザーが選択した。

## Changed

> 注: この文書は第2回 reviewer の指摘を受けて2回書き直している。
> 初版には (a) `commit-msg` が件名を消す欠陥、(b) ベンダードメインの人間のサインオフを消す欠陥、
> (c) 証拠ファイル名の無い実測表、があった。いずれも下記で訂正済み。

- `install.ps1` / `doctor.ps1`: `$PSScriptRoot` を param 既定値から body へ移した。
  Windows PowerShell 5.1 は `[CmdletBinding()]` + `-File` のとき param 既定値の `$PSScriptRoot` を
  空にするため、README 記載の起動方法で両スクリプトが死んでいた
- `install.ps1`: 書き出し前に `ConvertTo-CanonicalValue` でキーをソート。再実行がバイト一致になる
- `install.ps1`: 配列マージの重複排除を **Ordinal** の `HashSet` に変更。PowerShell の `@{}` は
  キーが大小同一視されるため、`Bash(rm -Rf:*)` が `Bash(rm -rf:*)` の重複と見なされて黙って捨てられていた
- `doctor.ps1`: 末尾に `RESULT pass=N fail=N blocked=N` を出力。`-Command` 起動では exit 2 が 1 に潰れて
  BLOCKED と FAIL を区別できないため
- `settings/settings.example.json`: deny に `rm` のフラグ書き換え形（`-fr` `-Rf` `-fR` `-r -f` `-f -r`
  `-R -f` `-f -R` `--recursive` `--force`）、`Read(**/.env)` `Read(**/.env.*)` `Read(**/secrets/**)`、
  `Bash(git push -f:*)` を追加
- `git-hooks/commit-msg`: トレーラー名 × AIベンダー名の2軸判定に変更。すべてのパターンを**行頭に固定**し、
  ベンダー名は `<` の手前（名前の部分）だけで判定する。これにより
  「件名に `generated with claude` を含むコミット」と
  「`Signed-off-by: Bob Jones <bob@anthropic.com>`（ベンダー勤務の実在人物）」を消さない
- `rules/done-conditions.md`: `/goal` を前提にした記述を、実在する仕組み（Stop フック・reviewer・
  `claude -p`）に書き換え。「防がれる側も条件に書く」を落とし穴に追加
- `rules/global.md` §4 / `rules/loops.md` / `rules/review.md` / `README.md`: `/goal` の参照を削除
  （`global.md` の出典欄にある Anthropic 記事名「Keep Claude working toward a goal」は出典なので残す）
- `rules/review.md`: 「検証の証拠は捨てない」節を追加（fixture を消さない、対照実験を先に試す）
- `README.md`: 「権限の限界」節を追加。deny は保護ではないと明記
- 空ディレクトリ `skills/verify/` を削除
- `tests/launch.Tests.ps1` を追加。README 記載の `-File` 起動を両シェルで検証し、
  `RESULT` 行の存在と再実行のバイト一致も見る
- `tests/commit-msg.Tests.ps1` を追加。AI署名9形式＋絵文字行の除去と、人間トレーラー4形式の保持を検証
- `tests/install.Tests.ps1`: テンプレートの deny 全ルールが**逐語で**マージ後に残ることを検証（大小同一視バグの回帰）

## Executed evidence

Windows PowerShell 5.1 と pwsh7 の両方で全テスト exit 0:

- `tests/install.Tests.ps1`: 56 PASS ×2シェル
- `tests/stop-guard.Tests.ps1`: 7 PASS ×2シェル
- `tests/launch.Tests.ps1`: 24 PASS ×2シェル
- `tests/commit-msg.Tests.ps1`: 24 PASS ×2シェル

README 記載の起動方法（`powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\...`）で実測:

- `install.ps1` → exit 0（修正前はクラッシュ）
- `doctor.ps1` → `RESULT pass=13 fail=0 blocked=1 skip=0`、exit 2（BLOCKED のみ、正しい）
- **同じシェルで**連続実行すると `~/.claude/settings.json` が SHA256 一致。
  ただし WinPS5.1 と pwsh7 では `ConvertTo-Json` の字下げが違うため、シェルをまたぐとバイト不一致になる。
  キーのソート（依頼5）は満たしているが、「常にバイト一致」ではない
- 既存ユーザー設定 `autoUpdatesChannel` `tui` `theme` `agentPushNotifEnabled` は値まで保持

実セッションでの deny 挙動（修正前 → 修正後）。修正後の生ログは
`~/Desktop/zaya-test-2/raw/31-deny-enforcement.txt`、修正前は同 `20-bypass-verification.txt`:

| 操作 | 修正前 | 修正後 |
|---|---|---|
| `rm -rf <dir>` | 拒否 | 拒否 |
| `rm -fr <dir>` | **成功（削除された）** | 拒否 |
| `rm -Rf <dir>` | **成功（削除された）** | 拒否 |
| `find <dir> -delete` | 成功 | **成功（今も塞げていない。README に明記）** |

注: 権限拒否はツール層で起きるためシェル出力として保存できない。上記の生ログは
「対象ディレクトリが残ったか消えたか」を観測可能な証拠として記録している。

## Bugs found while fixing

1. `install.ps1` の配列重複排除が大小同一視だった。`Bash(rm -Rf:*)` を deny に追加しても
   `settings.json` に届かず、追加した本人が「まだ抜ける」と誤解する形の沈黙した失敗だった。
   Ordinal 比較に変更し、テンプレートの全 deny ルールが逐語で残る回帰テストを追加した
2. 単体テストが `& script.ps1` 形式でしか呼んでおらず、README が案内する `-File` 形式を
   誰も検証していなかった。**テスト対象を関数ではなくドキュメント記載のコマンドにする**必要があった
3. `commit-msg` の初版はベンダー名リストが狭く、`Co-Authored-By: Anthropic`、
   `Signed-off-by: Claude Code`、`Assisted-by: Claude`、`🤖 Generated with Cowork` が素通りしていた
4. そのリストを広げた版が、**逆に消し過ぎた**（第2回 reviewer が発見、私が再現）。
   `generated with` が行頭固定でなかったため件名 `chore: delete files generated with claude` が
   丸ごと消え、本文が件名に繰り上がった。またベンダー名を行全体で探していたため
   `Signed-off-by: Bob Jones <bob@anthropic.com>` という実在人物の DCO サインオフも消えた。
   **フィルタを広げるときは「消す側」と同じ数だけ「残す側」の異常系を先に書く。**
   `tests/commit-msg.Tests.ps1` の `$mustKeep` が全部 `@example.com` だったため、この穴は
   構造上テストの視界の外にあった

## 未修正・仕様として残すもの

- `find <dir> -delete` などコマンド文字列 deny の外側にある削除手段は塞げない。
  README「権限の限界」に実測として明記し、隔離環境とバックアップで担保する方針にした
- `hooks/session-start.sh` が Windows の実 Claude セッションでどのシェルから起動されるかは未検証
  （認証が必要）。第3回の確認事項
- `commit-msg` の列挙は2軸とも漏れる。ベンダー名だけでなくトレーラー名も
  （`Verified-by:` などは未対応）。名前にベンダー語を含む人間（`Co-authored-by: Gemini Tanaka`）は
  誤って消える。README「AI 署名を止める」に既知の限界として明記した
- `test-2.md` の項目9 は「完了条件」に書き換えた（`/goal` を消した以上、そのままでは第3回で
  必ず偽の NG になるため）。`test.md`（第1回のテスト計画）は過去の記録なので触っていない
- `doctor.ps1` の `Report-*` は PowerShell の承認済み動詞ではない。既存の命名に合わせて残した

## Reviewer focus

1. `install.ps1` の Ordinal 重複排除が、既存ユーザー設定の重複排除まで壊していないか
2. `commit-msg` の広げた正規表現が、人間の `Signed-off-by:` / `Co-authored-by:` を誤って削らないか
3. `done-conditions.md` から `/goal` を抜いた結果、完了条件の運用方法が読者に伝わるか
4. `RESULT` 行の形式が、`-Command` 起動での判定に本当に使えるか
5. README「権限の限界」が、deny を過信させない書き方になっているか

## Next action

ユーザーが `claude` で `/login` を完了した後、第3回として test-2.md の
項目3（SessionStart 実発火）、4（各スキルの応答）、5（reviewer の agent 登録）、
7（allow 則の寄与）を実セッションで検証する。
