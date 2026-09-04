# zaya — 個人開発の「頭」

コードを書かずに、判断（ロジック・アーキテクチャ）で勝つための個人リポジトリ。
AI に毎回読ませる「ルール」、必ず起きる「フック」、繰り返しを固定する「スキル」、そしてあなたが育てる「原則」「問題台帳」「ノート」を置く。

## 構成（§は改善8項目との対応）

```
zaya/
  rules/
    global.md            ← 毎回読む本体。§0 最優先3つ、§1 Karpathy 4原則(§4)、§5 状態とループ
    output-format.md     ← 回答の型
    learning-note.md     ← Learning Note の書き方
    done-conditions.md   ← §1 完了条件の書き方（/goal・Stop フック）
    loops.md             ← §7 ループ設計（内側/外側、定期実行、evolve）
    review.md            ← §6 生成と評価の分離、ハーネス監査
  skills/                ← §2 繰り返し指示の固定
    ln/ digest/ plan3/ zverify/
  hooks/                 ← §3 必ず起きること
    session-start.sh     ← 開始時に STATE.md と前回の「次の一手」を注入
    stop-guard.ps1       ← LN なしで終わらせない（Windows・決定的版）
  agents/
    reviewer.md          ← §6 別コンテキストの懐疑的レビュアー
  templates/
    STATE.md             ← §5 プロジェクトごとの状態ファイル
  settings/
    settings.example.json← §3 フック ＋ §8 権限 ＋ AI 署名の無効化
  principles.md          ← 原則集（週1で育てる。消さない）
  problems.md            ← 問題台帳（2回目で対策必須）
  notes/                 ← Learning Note（1セッション1枚）
  kata/                  ← 月1の設計カタ
  git-hooks/commit-msg   ← AI 署名を commit から自動除去
  raw/                   ← 生ログ置き場（git に入れない）
```

## 導入（Windows・5分）

このフォルダはどこに置いてもよい。ルートは `ZAYA_DIR` として自動登録し、ファイル内に絶対パスを重複させない。

```powershell
Set-Location D:\Zaya\Agents
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\install.ps1
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\doctor.ps1
```

`install.ps1` は既存設定を保持したまま、次を行う。

- `~/.claude/settings.json` に `ZAYA_DIR`、フック、権限、署名設定をマージ
- `~/.claude/CLAUDE.md` に `rules/global.md` を登録
- 4スキルと reviewer をコピー（Windows の管理者権限が必要なシンボリックリンクは使わない）
- `git core.hooksPath` をこのリポジトリの `git-hooks/` に設定

`core.hooksPath` は全リポジトリ共通の設定である。既存値がある場合、インストーラーは上書きせず `[SKIP]` にする。明示的に置き換える場合だけ `install.ps1 -ForceGitConfig`、変更しない場合は `install.ps1 -SkipGitConfig` を使う。既知の旧zaya `/verify` は `~/.claude/zaya-backups/` へ退避し、内容が異なるカスタム `/verify` は変更しない。`doctor.ps1` が `[BLOCKED] Claude authentication` を出した場合は、`claude` を起動して `/login` を完了してから再実行する。

プロジェクトごとに `templates/STATE.md` をプロジェクト直下へ `STATE.md` としてコピーする。

## 動作確認（5分）

1. プロジェクトで `claude` を起動 → 冒頭に「zaya: セッション開始コンテキスト」が出る
2. 小さな作業を1つ頼む → 回答が「結論 → やったこと → 次の一手 → LN」で終わる
3. `/zverify` → 証拠バンドルが出る
4. 「reviewer サブエージェントでレビューして」→ 判定 PASS/FAIL が返る
5. `git log -1` → AI の署名が無い

## 毎日・毎週・毎月

- セッション末：`/ln` → `notes/` に1枚 → `STATE.md` 更新 → `git commit -m "LN: YYYY-MM-DD project"`
- 週1（30分）：`notes/` → `principles.md` に昇格。`problems.md` の2回目に対策。定期ループの成果を確認
- 月1（2時間）：`kata/` の設計カタ。ループの evolve（`rules/loops.md`）
- 四半期：`git tag 2026-Q3`。新モデルが出たらハーネス監査（`rules/review.md`）

## AI 署名を止める（ルール 0-3）

プロンプトだけでは守られないことがあるので、二重に止める。
1. 設定：`install.ps1` が `attribution` を `~/.claude/settings.json` へマージ
2. git フック：`install.ps1` が `core.hooksPath` を設定し、`Co-Authored-By`・`Generated with`・`Claude-Session:` の行をコミット時に自動で削る
※ クラウド側で作られるコミットにはローカルのフックは効かない。その場合は push 前に `git log -1` で確認

## 守ること

- `rules/global.md` は100行以内。増やすのは「失敗から生まれた行」だけ。超えたら古い行を削る
- `principles.md` は消さない。廃止は印を付けて残す
- 生ログ・秘密情報・クライアントデータは入れない（`raw/` は `.gitignore` 済み）
- 定期ループはマージしない。マージは人間
