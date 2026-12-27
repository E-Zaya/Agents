# 数字 — 集める・記録する・読む・次に直す所を渡すときに読む

`.claude/agents/analyst.md` の知識の本体。ダウンロード数・課金率・継続率・売上・Web のアクセスを読んで判断するスレッドも読む。

**優先順位：ユーザーの決定（project memory・各 repo の docs）＞ このファイル。** 指標の意味は `marketing.md` 8章と同じ。ここは「どこから取り、どう記録し、どこまで言ってよいか」を決める。Apple の数字の定義は公式の文書で確かめた（2026-11-30。Analytics Reports と App Store Connect Analytics Help）。Apple が変えたらここを直す

## 1. 原則（5つ）

1. 数と一緒に言う — 率は「12.0%（6/50）」と分子・分母を付ける。分母が30未満なら率を出さず、数だけ書く — 1人で数%動く率は判断を誤らせる
2. 誤差を変化と言わない — 前週比・前後比は `tools/metrics.mjs` の判定を通す。「誤差の範囲」と出たら、増えた・減ったと書かない
3. 無い数字を作らない — 取れなかった数字は「測れていない」と書く。0 と書かない・前の週から埋めない・平均で補わない。0 は測って 0 だったときだけ
4. 同じ物差しで測り続ける — 週の区切り・指標の名前・出どころを毎週変えない。変えるなら変えた週に書く — 物差しが変わると推移が読めなくなる
5. 判断につながる数字だけ集める — 読んだら「どの段を直すか」まで言う。何も決まらない数字は集めない

## 2. 記録（`docs/marketing/metrics.csv`）

各アプリの repo の `docs/marketing/metrics.csv` に積む（`log.md` と同じ置き場。Web 版の数字も同じアプリの方に `web_` で始めて書く）。

- 列は `week,metric,value,source,read_on,note`。1行＝1つの週の1つの指標（縦持ち）— 指標が増えても列が変わらず、取れなかった週は行が無いだけで済む
- 追記だけ。同じ `week`＋`metric` は後の行が正。訂正と確定値は新しい行で足し、過去の行は書き換えない（履歴）
- 手で編集しない。`metrics.mjs asc-week --csv` と `metrics.mjs add` で足す — 名前・値・週の形を検査する
- 週は ISO 週（月曜〜日曜、UTC）。`log.md` の `### 2026-W49（11-30〜）` と同じ番号で、Apple の週次レポートとも同じ区切り
- `source` は出どころ：`asc-api`（道具が読んだ）・`asc-ui`（ASC の画面）・`app-events`（アプリ内の匿名の回数）・`vercel`・`supabase`・`content`（content の台帳）・`user`（ユーザーが貼った。`note` に画面の名前）
- Apple の集計は2〜3日で確定する。月曜に読む先週の値は暫定で、道具が `note` の頭に「暫定」と書く。次の週に同じ週を読み直す（値か状態が変わっていれば行が足される）
- 週のどれかの日について確定したレポートが無いときは、道具が `note` の頭に「欠け」と書く（依頼を週の途中で入れた・長く読まずに消えた・Apple がその日を処理しなかった）。疑わしい日は欠けの側に倒している。欠けた値は実際より小さいことがあるので前週比に使わない。ASC の画面で読めるなら `add` で `asc-ui` の行を足して上書きする
- 確定した値（`asc-ui` で足した値も）は、あとの `asc-week` が暫定・欠けの読みで上書きしない。確定どうしで値が違えば、新しい読みが正になる
- 件数が0の日は、Apple はその日の日次レポートを作らない（2026-12-13 に TypeMon の DL で確かめた。DL のある日の instance だけがあり、同じ依頼の Discovery は毎日ある）。道具は、同じ依頼のほかの日次レポートがその日を出していれば、DL と Discovery の無いレポートを「0 件」と読む（作られる日の翌日を過ぎてから）。Opt In は DL が 5 件あった週も作られない（少人数を伏せる）ので 0 と読まない。購入はまだ確かめていない（最初の課金の週に ASC の画面と比べる）ので、0 件の日は今までどおり欠けになる
- 記録は branch `marketing-log` に積み、open な PR があればそこへ push する。週ごとに新しい PR を作らない — merge はユーザーが言ったときだけなので、PR が溜まる。読むときは `origin/main` と `origin/marketing-log` の新しい方
- 新しい指標の名前を作る前に、その repo の `metrics.csv` と下の表にある名前を見る — 同じ物に2つ名前が付くと推移が切れる

| 名前 | 意味 | 出どころ |
| --- | --- | --- |
| `impressions` | ストアの一覧・検索結果にアイコンが出た回数。ページの表示は含まない（ASC の画面の Impressions は含むので、画面より小さい） | asc-api |
| `page_views` | 製品ページが開かれた回数（他のアプリの中で開いたぶんも含む。画面の Product Page Views と同じ範囲） | asc-api |
| `downloads_first` | 初回ダウンロード。ただ「DL 数」と言ったらこれ | asc-api |
| `redownloads` | 再ダウンロード（更新と復元は含まない） | asc-api |
| `purchases` `proceeds_usd` `sales_usd` | 購入の回数（返金は負）・手取りの見込み（税と手数料の後）・客が払った額 | asc-api |
| `installs_optin` `deletions_optin` `sessions_optin` `session_seconds_optin` | 利用データの共有に同意した人だけの数。全体より少ない。入れた数に更新と復元は含めない。週次のレポートから読むので1週遅れる | asc-api |
| `optin_downloaders` `optin_users` | 初回 DL した人と、そのうち共有に同意した人 | asc-api |
| `retention_d1` `retention_d7` `retention_d28` | 入れた日の n 日後に開いた割合（同意した人だけ）。0〜1 で書き、`note` に母数。Apple は28日目で出すので、`marketing.md` の D30 はこれで読む | asc-ui |
| `web_visitors` `web_pageviews` `web_store_clicks` | Web の訪問者・ページ表示・ストアへのリンクを押した数 | vercel |
| `sns_posts` `sns_views` `sns_profile_visits` `sns_link_clicks` | その週の合計。1本ごとの数字は content の台帳が正で、ここに写さない | content |
| `signups` `activated` `paired` `active_users` `paid_new` `paid_active` | 自前の DB で数える登録・最初の価値に届いた人・ふたりがそろった（Futari）・その週に使った人・新しい課金者・有効な課金者。定義は SQL の comment に書く（Futari は `docs/marketing/metrics.sql`） | supabase |
| `revenue_<通貨>` `spend_<通貨>` | ストア外の売上（振込など）と、使ったお金。通貨ごとに別の指標（`revenue_mnt`） | user |
| `first_open` `first_success` `returned_d7` | その週に初めて開いた人の数と、そのうち最初の成功に届いた数・7〜13日後にまた開いた数（`week` は初めて開いた週＝コホート）。最初の成功は TypeMon がキーボードを足した、サインバイノーがレッスン 1 本、Zaza が今日の 10 問、筋トレが 1 セット | app-events |
| `paywall_open` | その週に初めて開いた人のうち、購入の案内を 1 度でも開いた数（Zaza だけ。`week` は初めて開いた週。案内は何週あとにも開くので、古い週の数も増える） | app-events |

内訳は `名前[dim=値]`：`downloads_first[source=search]`（`search` `browse` `web` `app` `other`）、`downloads_first[territory=JP]`（国は全部出す。読むのは上の数件でよい）。

## 3. どこから取るか

上から試す：自分で読める API → connector → ユーザーのブラウザ（PC がつながっているとき。読むだけ）→ ユーザーに貼ってもらう。下へ降りたら理由を1行書く。

貼ってもらうときは1通にまとめ、どの画面の・どの期間の・どの数字かを書く（例：「Vercel → type-mon → Analytics、期間 11-23〜11-29 の Visitors と Page Views、Referrers の上位3つ」）。返事を待たず、取れた分で先へ進む。

### App Store Connect

- `node tools/metrics.mjs asc-week --app <id> --csv <repo>/docs/marketing/metrics.csv`。鍵は環境変数 `ASC_KEY_ID` `ASC_ISSUER_ID` `ASC_KEY_P8`（cloud の環境に入っている。値は出力しない）。アプリの ID と公開の状態は `asc-apps`
- Apple は「レポートの依頼」を入れた後でないとレポートを作らない。アプリごとに1回 `asc-setup --app <id> --confirm`。ASC への書き込みなので、書き込むたびに毎回ユーザーに確かめる（止まった依頼の作り直しも）。最初のレポートは1〜2日後
- 長く読まないと依頼が止まる。レポートは作られてから35日で消える — 週次を5週あけない。あいた週は道具では取り直せない（Apple には過去ぶんを出す依頼 `ONE_TIME_SNAPSHOT` があるが、道具に入れていない）。要るときはユーザーに相談し、それまでは ASC の画面の値を `add` で足す
- ASC へは `metrics.mjs` の命令だけを使う。`asc.mjs` の `request()` を自分で呼んで書き込まない — 書き込みが `--confirm` を通らなくなる
- 読むのは Standard のレポート。Detailed は5人未満の行を伏せ、値に数件のノイズを足す（95% が ±4 以内）— 数が小さい間は誤差の方が大きい。campaign 別・参照元別が要るときだけ Detailed を読み、「ノイズあり」と書く
- 利用の数字（インストール・削除・セッション・継続）は共有に同意した人だけで、5人未満だとレポート自体が出ない。全体に引き伸ばさない・`downloads_first` と割り算しない。同意の割合は `optin_*`
- 利用の数字は週次のレポート（金曜に出る）から読む。日次は「その日に」5人いないと出ないので、小さいアプリでは日を足しても週の数にならない。月曜の時点で先週ぶんはまだ無く、次の週の読み直しで入る
- ASC の画面の指標は初回 DL が5件になるまで出ない。campaign 別も5件から
- 画面の Conversion Rate は（初回＋再 DL）÷ unique device の表示。API の unique は行をまたいで足せないので、同じ率は API からは作れない。道具が出す「表示→ページ」「ページ→初回DL」は回数の比で別物 — 名前を混ぜない
- 画面でしか読めないもの：Retention（D1・D7・D28）、Benchmarks（同じ分類のアプリの25・50・75パーセンタイル）、unique の Conversion Rate。月に1回、ブラウザで読むか貼ってもらう
- 日付は UTC。Sales and Trends は復元を再 DL に数えるので、数は合わない。入金の確定額は Payments and Financial Reports（ユーザーが見る）で、API の `proceeds_usd` は見込み

### アプリ内の匿名の回数（`app_events`）

- 2026-12-13 ユーザー決定。TypeMon・サインバイノー・Zaza・筋トレが、初めて開いた・最初の成功・7〜13日後にまた開いた を 1 台につき各 1 回だけ、TypeMon の Supabase（project `qwlygeriauxrvatpdrmt`）の表 `app_events` に送る。ID も中身も無い（表と関数は E-Zaya/type-mon-app の `supabase/migrations/0003`）。release build だけが送るので、TestFlight と公開版の人だけが数に入る（Zaza の iPhone は次の行）。Futari は自前の DB で数える（下の「自前の DB」）
- Zaza は「購入の案内を初めて開いた」（`paywall_open`）も 1 回送る（2026-12-27 ユーザー決定、`supabase/migrations/0005`）。Zaza の iPhone は、これを送る版（1.0.1 の次）から、App Store で入れた端末だけが 4 つとも送る — TestFlight と審査の端末は数えない。ほかの 3 本と、それより前の Zaza は、公開のあとも試しの端末が混ざる。`first_open` が ASC の初回 DL より多い週は、その分が試しの端末なので、率を言わない
- 出来事の名前を足すときは、その名前を送る build を出す前に migration を適用する — 表が知らない名前は 4xx で断られ、アプリは送り直さない
- 読み方：Supabase の connector の `execute_sql` で次の `select` だけを実行し、結果の JSON を file に置いて `weekly --events <file>` に渡す。5 未満の切り方をしない決まりは、アプリ・出来事・週の 3 つで切るだけなので当たらない（人を見分ける列が無い）

```sql
select app, event, cohort_week::text as cohort_week, count(*)::int as n
from public.app_events
where cohort_week >= (now() at time zone 'utc')::date - 63
group by 1, 2, 3 order by 1, 2, 3;
```

- 率は `first_success ÷ first_open`、`returned_d7 ÷ first_open`（同じ週の人どうし）。7日後は、今週の人はまだ数え終わっていないので、2 週前の人で見る（`weekly` がそうする）。版を更新した前からの利用者は、更新後に初めて開いた週の人として 1 回数えられる
- `paywall_open ÷ first_open`（同じ週の人どうし）は、開いた人のうち購入の案内まで来た割合。案内を見た人のうち買った割合は、`paywall_open` を送る版の公開日からの ASC の `purchases` の累計 ÷ `paywall_open` の全期間の累計で見る — 購入は買った週、`paywall_open` は初めて開いた週に付くので、同じ週どうしでは割れない。それより前の版で買った人は、分母に居ないので分子に入れない。`weekly` は `paywall_open` をまだ表と CSV に入れない。週ごとは上の SQL の結果から、累計は上の SQL から `where` の行を外して読む（63 日で切ると分母が欠け、率が高く出る）

### 5 アプリの週次（コマンド 1 つ）

`node tools/metrics.mjs weekly --events <file> --write` が、5 アプリの終わった最後の週を 1 つの表（project chat に貼れる Markdown）にし、各 repo の `docs/marketing/metrics.csv` に ASC の数（前の週の読み直しも）とアプリ内の回数を足す。repo は Agents の 1 つ上の folder を探す（`--root` で変える）。`--write` なしは表だけ。足したあとは各 repo の branch `marketing-log` に commit する

### Web（Vercel Web Analytics）

- 入っている所だけ測れる。入っていない Web は「測れていない」と書く。`@vercel/analytics` を足すのは依存の追加なので、ユーザーに確かめてから
- connector に見えるのは会社の team だけ（2026-11-30）。個人の project が見えなければ、ブラウザで Analytics を読むか貼ってもらう：Visitors・Page Views・Referrers の上位3つ・Pages の上位3つ、期間は月曜〜日曜
- ストアへのリンクのクリックは custom event。プランで使えるかは dashboard で確かめる（使えなければ「測れていない」）

### 自前の DB（Supabase など）

- 本番 DB には書かない。`select` だけ、返すのは件数だけ。メール・ID・本文を結果に出さない。5未満になる切り方（国別・日別など）をしない — 少人数は個人が分かる
- cloud の container から DB には直接届かない。Supabase の connector に見える project（2026-12-11 に見えたのは TypeMon の DB だけ）は、connector の `execute_sql` で上の決まりどおり `select` だけを実行する。見えない project（Futari）は SQL を渡し、ユーザーが SQL Editor で実行して結果を貼る — connector には migration・Edge Function の deploy・project の停止も入っているので、数字を読む作業ではそれらを呼ばない
- SQL は repo の `docs/marketing/metrics.sql` に置く：週の開始日は先頭の1か所、結果は1行の JSON（キーは上の表の名前）、指標の定義は comment に。schema が変わったら直す

### SNS

- content 担当の台帳（`docs/marketing/content.md`）が正。読んで、その週の合計だけを `metrics.csv` に入れる
- ストアへのリンクに campaign token（`ct=` に台帳の ID。30文字まで）を付けると、動画ごとの DL が Detailed の Campaign 列で読める。数えられるのはリンクを押して24時間以内の初回 DL。`pt=` は公開後に ASC で最初の campaign link を作ると出る値で、手では作れない
- Web へのリンクは `utm_source` と `utm_campaign`

## 4. 読む

`node tools/metrics.mjs trend --csv <path>` が、直近8週・前週比・誤差の判定・率（分母つき）を表で出す。個別の比べは `check 6/50 14/60`（率）と `check 40 55`（件数）。

判定のしかた：前の週が3つ以上あれば、そのばらつきから見て今週が外れているかで決める。1件ずつ起きる数は、件数の偶然（同じ速さで起きたとして今週の数が珍しいか）と前の週のばらつきの両方で外れているときだけ「増えた・減った」になる — 20,20,20 → 0 は減った、5,30,10 → 0 は誤差。2週しか無いとき、DL・購入・登録のように1件ずつ起きる数だけは2週で比べ、表示・再生・セッション・金額のようにまとまって動く数は「まだ判定しない」になる — 1人が何度も見る数は、件数が多くても揺れが大きい。`check 40 55` も1件ずつ起きる数にだけ使う。表は多くの行を一度に判定するので、毎週1行くらいは偶然で印が付く。1行だけの「増えた・減った」では動かず、同じ向きが2週続くか、段の説明がつくときに取り上げる

| 段 | 見る数字 | 落ちているときに疑う所 | 渡す先 |
| --- | --- | --- | --- |
| 見つかる | `impressions`・SNS の再生・Web の訪問 | 検索語・分類・外からの入口が無い | marketer・content |
| 紹介 Web からストアへ | `page_views` ÷ `web_visitors`（同じ人を追った率ではない、と添える） | 紹介ページのボタン・リンク・見ている端末と国 | 開発・marketer |
| ページを開く | `page_views` ÷ `impressions` | アイコン・名前・subtitle | marketer |
| 入れる | `downloads_first` ÷ `page_views`、source 別 | 1枚目のスクショ・説明・評価 | marketer・release |
| 最初の価値に届く | `activated` ÷ `signups`、初日のセッション | オンボーディング（`design-screens.md` 10.7） | 開発 |
| 戻ってくる | Retention D1・D7・D28、`active_users`、削除 | 中身・通知・習慣になる理由 | 開発 |
| 払う | `paid_new` ÷ 使った人、`purchases` | 課金画面・無料の範囲（決めるのはユーザー） | marketer |
| 払い続ける | `paid_active`・返金 | 払った後の価値 | 開発・marketer |

どこまで言ってよいか：

- 分母が30未満の段は判断しない。どの段も足りないなら、今の課題は量（見つかる・入れる）だと言う — 測れない率を直そうとしない
- 1週だけの山・谷で方針を変えない。2週続くか、前4週の平均と比べて差があるとき（道具が出す）に変化と言う。例外：0 になった・半分以下に落ちたら、計測か公開が壊れた疑いとしてその日に知らせる
- 施策の効果は、施策の日（`log.md`・release の記録・content の台帳）をはさんで前後を比べる。同じ週に2つ変えたら「切り分けられない」と書く。原因は断定せず「時期が合う」まで
- 基準は自分の過去と、ASC の Benchmarks。講座やネットの平均値は基準にしない（`marketing.md` の数字は仮置き）
- 直すのは下の段から（`marketing.md` 8章）。ただし量が足りず測れない段は飛ばす

お金：

- 手取り（`proceeds_usd`）で見る。通貨は混ぜない。換算するなら率と日付を書く
- MRR は繰り返しの課金があるアプリだけ。自動更新でない期間課金は「有効な数 × 月あたりの額（年額は ÷12）」と定義を書いて出す
- LTV は、課金者が30人未満か最初の課金から3か月たたない間は出さない。代わりに「課金者1人あたりの手取り（これまで）」を書く
- CAC は その期間に使ったお金 ÷ その期間の新しい課金者。お金を使っていなければ計算しない

## 5. 渡す

`log.md` の、書いている週の節に書く（月曜に先週 W48 の数字を読んだら、W49 の節に「数字（W48）」として）。過去の週の節は書き換えない。暫定が確定して読みが変わったときは、新しい週の節に訂正を1行足す。marketer はここを読んで今週やることを決める。

- 「数字」の行：要点を3つまで（数つき）。細かい値は `metrics.csv` に任せる
- 「次に直すこと」の行：最大3つ、効く順。形は `段 — 根拠（分子/分母・判定）— 確かさ（確か・たぶん・まだ言えない）— 次に見る数字と日`
- 期日の来た「測り方の約束」（marketer が書いたもの）に、続ける・止める・まだ言えない を付ける
- 効いていて触らない方がよい段があれば1行
- 文言・企画・価格は決めない（marketer とユーザーが決める）。確かめる手順と「結果がこうなら、ここを直す」の分かれ道までは書く — 数字の担当が打ち手まで決めると、数字が打ち手の言い訳になる

## 6. アプリごとの今（ストアの列は 2026-12-13 に `asc-apps` で確かめた。ほかの列は 2026-11-30 の確認に、その後の決定を足した。週次の最初に `asc-apps` で見直す）

| アプリ | ストア | 使われ方・課金 | Web |
| --- | --- | --- | --- |
| TypeMon | 1.0 公開中（2026-11-28 提出）。レポートの依頼あり | 公開中の 1.0 にアプリ内の計測なし（キーボードは通信しない）。ASC の同意ぶんだけ。次の版から、アプリ内の匿名の回数（最初の成功＝キーボードを足した）と、ランキングに参加した人の数・打った文字数が TypeMon の DB に入る（connector で `select`）。課金なし | type-mon.vercel.app に Web Analytics あり |
| Futari | 1.0 提出の準備中。レポートの依頼あり（2026-12-13） | Supabase（登録・ペア・書いた日・Plus）。connector に見えないので SQL を貼ってもらう。課金は自動更新のサブスク | Web Analytics なし |
| サインバイノー | 1.0 提出の準備中。レポートの依頼あり（2026-12-13） | サーバーなし。アプリ内の匿名の回数（レッスン 1 本）、ASC の同意ぶん、買い切り（全章パック）の売上 | Web Analytics なし（Vercel は別アカウント） |
| Zaza | 1.0 提出の準備中。レポートの依頼あり（2026-12-13） | サーバーなし。アプリ内の匿名の回数（今日の 10 問）、ASC の同意ぶん、買い切りの売上 | 未確認 |
| 超やさしい筋トレ | 1.0 提出の準備中。レポートの依頼あり（2026-12-13） | サーバーなし（記録は端末の中だけ）。アプリ内の匿名の回数（1 セット）、ASC の同意ぶん、買い切り 3 パックの売上 | なし |
| ezaya.dev | — | — | Web Analytics・custom event・Speed Insights あり |

公開前のアプリは「未公開」と1行書き、数字を探さない。
