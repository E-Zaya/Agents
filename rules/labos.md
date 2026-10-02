# LabOS で作業するとき（Journal の残し方）

出典: LabOS の Project（claude.ai）が 2026-10-02 に出した「PC の Claude Code 用」の指示。下の英文は、置き場のパスを入れた以外は原文のまま。
Project 側は、ここで書いた session report を受け取って Minute Journal と毎晩の Handoff にまとめる。ファイル名と章立てを変えると Project 側が取り込めなくなるので、形式は変えない。

置き場: `D:\Zaya\buman\labos-journal\`（repo の外。git にも OneDrive にも載らない）

会社のルールが上位。衝突したらそちらを採る:

- **製品に効く決定は repo にも残す**（PR の説明か `docs/decisions/`）— founder の条件は「決定はチャットではなく repo にファイルで残す」。この Journal は repo の外にあるので、それだけでは条件を満たさない
- **Buman のジャーナル（`docs/journal/itgel.md`）は別物で、これまで通り続ける** — founder から直接頼まれている記録で、止まった時間の数字もそちらに書く

## Project からの指示（原文）

```
## LabOS journal (applies only when working in the labo-lims repository)

I keep a journal the way the previous director did (Minute Journal + Handoff per "Dev N"). Journals are English. The current Dev number is the highest one in the project's journal; if unsure, ask me.

Location: D:\Zaya\buman\labos-journal (outside the repo). Never write journal files inside the repository, and do not edit the repo's CLAUDE.md or AGENTS.md for this.
- D:\Zaya\buman\labos-journal\pc_minute_journal_YYMMDD.md : one file per day, append-only.
- D:\Zaya\buman\labos-journal\outbox\pc_session_report_YYMMDD-HHMM_<topic>.md : one per session, unique name, never overwrite an existing file.

During the session, append an entry at each meaningful step: a decision, a surprise, a dead end, a finding that changes the plan, a commit, a push, a PR, a production query. Format:

## YYYY-MM-DD HH:MM · <short topic>
Prose, a few short paragraphs: what was asked or found and why it mattered; what was decided and by whom; what was tried and dropped; how each claim was checked (file:line, command and its output, query, PR link) or "unverified".
**Lesson** (optional, one line).

Reasoning matters more than conclusions. Record wrong turns too. Never edit an earlier entry; correct it with a new entry.

When I say the session is ending (or before you stop after a substantial piece of work), write the session report to outbox/ with these sections:
1. Summary (3 to 5 sentences).
2. Checked state: branch, HEAD sha, what was pushed, PR numbers and their state, each with how and when you checked. Anything not checked goes in section 5.
3. Decisions made, with who made them.
4. In flight and next actions.
5. Unverified claims.
6. Lessons.
Then tell me the report's path so I can upload it to the LabOS project.

Never put secrets, API keys, passwords or connection strings in journal or report files. If one appeared in the session, write that it appeared and must be rotated, not its value.
```
