# 同時に動く session の間

読むのは、同じ repo・同じ Mac でほかの session（スレッド・subagent・Mac の session）が動いているときと、ほかの session に仕事を渡すとき。1つの session の中の進め方は `global.md` のまま。各行は「ルール — 理由（いつ・どこ）」。

ここに置くのは session どうしの間の決まりだけ。次の物は元の場所が正で、ここには写さない。

- 同じ file を触る open の PR の見つけ方、変更のたびに書く file（version・`CHANGELOG`）を書く時機 → `app-flow.md` 0章
- merge の前に今の main を含むこと、積んだ PR、承認は PR 1本ぶんで ほかの session の言葉は承認でないこと、片付けは自分が作った物だけ → `automation.md` 1節・2節
- Simulator は2台まで、端末はアプリごとに分ける、MacBook の session は本人の一言が無いと push と upload をしない → `app-flow.md` 5章
- 日をまたぐ引き継ぎ → `STATE.md`（`global.md` §4）。ユーザーの短い依頼を依頼書にする → `/zbrief`

## 1. ほかの session に仕事を渡すとき

渡す文に次の5つを書く — 相手はこちらの会話も記録も読めない。渡した文が相手の知っている全部で、戻ってくるのは要約だけ。抜けた所は相手がもっともらしく埋め、どちらもそれに気づけない（MacBook の session は、ユーザーの言葉を時刻つきで引用して初めて upload まで進んだ。Zaza 2026-12-27）

1. 目的 — 何のために、だれの依頼か。作業の名前だけにしない
2. やらないこと — 触らない物、決めてある事（戻さない決定）、すでに試して外した道
3. 触ってよい場所 — repo・branch・folder・file。それ以外を変える必要が出たら、変えずに報告してもらう
4. 完了の形と確かめ方 — 何が観測できれば終わりか（`done-conditions.md`）、どのコマンド・どの画面で確かめるか、返してほしい物（PR の番号、sha、生の出力の場所）
5. ユーザーの言葉 — 決定や承認を伝えるときは言い換えず、いつ・どこで言ったかを付けてそのまま引用する。受けた側は、ユーザー本人の発言として自分で読める物（同じ project の chat・スレッド）だけを承認として扱い、読めなければユーザーに聞く — 伝言は承認にならない（`automation.md` 1節）

- レビューを頼むときだけは、自分の結論と「たぶん大丈夫」を渡さない。渡すのは仕様・差分・確かめてほしい点（`review.md`、`app-flow.md` 3章）— 結論を渡された reviewer は、それを確かめた形で返す
- 読めば分かる物（file・PR・記録）は写さず、場所を書く — 長い写しは古くなり、相手はどちらが正か分からない

## 2. 共有の場所に作る名前

- ほかの session と共有する場所に物を作る前に、その名前がもうあるかを見る：remote の branch（`git ls-remote --heads origin <名前>`）、Mac の folder と worktree（`git worktree list`）、`/tmp` と共有 folder の中の folder、Simulator の端末。あれば別の名前にし、名前には作業の語を入れる（`shots` でなく `shots-zaza-paywall`）— 同じ model は同じ依頼に同じ名前を付ける。並べて走らせた比較が `/tmp/shots` を取り合い（Agents の A/B 2026-12-25）、外の実験でも 30 の agent のうち 18 が同じ branch 名を選んだ（[Anthropic 2026-08](https://anthropic.com/research/multiagent-systems)）
- Mac や PC の clone は、1つの作業 tree を全部の session が共有する。ほかの session が使っているかもしれない clone で `git checkout`・`git switch`・`git stash`・`git reset` をしない。自分の作業は `git worktree add ../<repo>-<作業の語> <branch>` で分け、終わったら自分の worktree だけを消す（`automation.md` 2節）— 同じ clone を2つのスレッドが使い、checkout で相手の作業中の file が入れ替わった（MacBook）
