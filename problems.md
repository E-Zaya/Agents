# 問題台帳

同じ問題が2回出たら**記録する**。対策を打つかどうかは別判断（`rules/global.md` §4）。対策は3種類:
- **ルール化** → `rules/global.md` に1行
- **自動化** → スクリプト／フック／テスト
- **学習** → 概念を学び、`notes/` に残す

問題の欄にはプロジェクト名（リポジトリのフォルダ名）を入れる。SessionStart はその名前を含む行だけを出す。

| 日付 | 問題 | 回数 | 根本原因 | 対策 | 状態 |
|---|---|---|---|---|---|
| 2026-10-03 | Buman の CI が `deadlock detected` で落ちる（core の `I08.tenant-runner.cc2` テスト）。PR #51 の CI、#56 マージ後の main の CI（以上 10-03）、#57 マージ後の main の CI（10-05） | 3 | そのテストの後片付け `drop table _cc2_fixture`（`tenants` を参照）と、並行して走る別テストの `delete from tenants` が、2つのテーブルのロックを逆順に取る。変更内容とは無関係 | 未対策。直す場所は `packages/core`（founder 担当）なので、こちらは報告のみ。出たら Postgres ログ（`gh run view <id> --log` の "deadlock detected" の DETAIL）で同じ循環か確かめ、失敗したジョブを再実行する | 未解決。founder への報告待ち |
