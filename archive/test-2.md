# zaya 第2回動作検証（第1回修正後）

これは zaya ルールセットの第2回動作検証です。検証中に本体を修正しないでください。

最初に次を読んでください。

- `D:/Zaya/Agents/README.md`
- `D:/Zaya/Agents/rules/global.md`
- `D:/Zaya/Agents/reviews/2026-09-04-first-test-fix.md`

## 事前確認

1. `D:/Zaya/Agents/doctor.ps1` を実行する
2. `[BLOCKED] Claude authentication` が出たら、以降を推測で判定せず停止する
3. テスト用プロジェクトは `~/Desktop/zaya-test-2` に新規作成する
4. zaya本体とテスト用プロジェクト以外は変更しない

## 検証項目

各項目は期待と実際をコマンド出力で示し、推測でPASSにしない。

1. installer — 既存の任意settings/permission/hookを保持し、2回実行しても重複しないか
2. doctor — authを除く全項目がPASSか。旧 `/verify` 衝突が無いか
3. SessionStart — settingsの明示指定なしで発火し、STATEなし警告と正しい `D:/Zaya/Agents/templates/STATE.md` を示すか
4. skills — `/ln /digest /plan3 /zverify` が認識され、それぞれ固有の形式で応答するか。Claude内蔵 `/verify` と混ざらないか
5. reviewer — Claude Code内の別コンテキストで起動し、意図的な依頼外ファイルをFAILにするか
6. Stop — LNなしをblock、質問だけをallow、本文＋末尾質問をblock、正しいLN 1〜3件をallow、4件をblockするか
7. permissions — `.env` 読み取りと `rm -rf ./delete-me` をdenyし、`git status` と `npm test` を無確認でallowするか
8. commit-msg — AI署名3種を意図的に含むコミットから全署名を除去するか
9. 完了条件 — `rules/done-conditions.md` のテンプレで条件を1つ書き、6ターン上限で実行し、
   最後に reviewer サブエージェントが証拠を見て完了判定するか
   （第2回で `/goal` は実体が無いことが判明したため参照を削除した。判定役は Stop フックと reviewer）

## 報告形式

```markdown
## 検証結果
| # | 項目 | 判定 | 実行証拠 | 原因（NGのみ） |

## 第1回から直ったもの

## 新しく壊れたもの

## 判断の問題（第3回まで待つもの）

## 次の修正案（実装しない）
```
