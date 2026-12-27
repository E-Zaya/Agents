# Contributing

This is one person's working rule set, published so others can reuse it. Issues and pull requests are welcome in English, Japanese or Mongolian.

## Good first contributions

- **A case a hook gets wrong.** A command that `hooks/pre-tool-guard.sh` stops but should allow, or one it lets through but should stop. Add it as a case in `tests/pre-tool-guard.Tests.sh`.
- **A trailer the commit hook misses or removes by mistake.** Add the case to `tests/commit-msg.Tests.ps1`.
- **The installer on a setup it does not handle** (another PowerShell version, an unusual `~/.claude/settings.json`). Include the output of `doctor.ps1`.
- **Mongolian words.** A correction for the word list in `rules/mongolian.md`, with the form to write, the form not to write and a short note.

## How a rule gets in

- **Every rule line is "rule — reason".** A rule without a reason cannot be judged by the next reader, so it will not be merged.
- **Rules come from real failures.** Describe what went wrong without the rule. A rule added "just in case" makes every small request slower.
- **Look for a line to remove, merge or fix first.** Search the existing rules for the same subject: merge what overlaps, and fix what conflicts before adding (`rules/global.md` §4). `rules/global.md` stays under 100 lines. Ask of each line: would removing it cause a mistake? If not, remove it.
- **What must always happen belongs in a hook, not a rule.** Decide up front whether the hook fails open or closed when it breaks. The hooks here fail open.

## Pull requests

- One purpose per pull request, small enough to review.
- Tests try to break the rule and check that it is stopped, and check that everyday work is not stopped. A test that only passes proves nothing.
- Run the tests before opening the pull request:

```powershell
bash tests/pre-tool-guard.Tests.sh
bash tests/content-check.Tests.sh
node tests/merge-check.Tests.mjs
bash tests/flutter-test-samples.Tests.sh
node tests/app-check.Tests.mjs
pwsh -File tests/install.Tests.ps1
pwsh -File tests/commit-msg.Tests.ps1
```

- Commit messages start with a verb and say why.
- Do not add AI attribution trailers or footers to commits or pull requests. The hooks in this repo remove or stop them, and the author of a change is the person who submits it.
- Never commit secrets, real customer data or raw logs (`raw/` is ignored by git).

## Third-party skills

`skills/vendor/` holds other people's skills exactly as they were imported. Do not edit them here. To update one, re-import it whole from its source and update the source, commit and date in `README.ja.md`. A new skill needs a license that allows redistribution.
