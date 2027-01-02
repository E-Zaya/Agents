# 英語で書くとき

対象は、人が読む英語すべて（アプリの画面・ストアの説明・X の返信と投稿・ブログ）。code のコメント・commit・PR・この repo の記録は対象外。各行は「ルール — 理由」。

ここに置くのは「英語として正しいか、英語で育った人が読んで引っかからないか」。AI っぽい言い回しは `content.md` 6章、ボタンの長さ・エラーに書く3つは `design.md` 8章、目に止まる文は `/zcopy`、ストアの欄と検索は `marketing.md`、綴りの国と Apple の今の呼び名は `app-flow.md` 3章が正で、ここに写さない。

## 進め方

- **各アプリで決めた書き方が先。** 綴りの国・大文字の付け方・機能の名前・キャラクターの口調は、その repo と project memory の記録に従う — 一般のルールで直すと、決めた表記が戻る
- **日本語から訳さない。場面から書く。** 先に「この場所で、英語で作られた同じ種類のアプリは何と言うか」を考えて書き、そのあとで日本語と事実・数・条件が合うかだけを比べる — 5アプリの英語で残っていた引っかかりは、文法の間違いでなく、日本語の語を1つずつ写した言い方だった（読み → reading、力試し → level check、1日5分から → From five minutes a day。サインバイノー 2027-01-03）
- **日本語を隠して、英語だけを読む。** 日本語を見ないと意味が決まらない英語は書き直す — 読む人の画面に日本語は無い
- **声に出す。** 自分が口で言わない文は、読む人も引っかかる
- **1つの物に1つの語。** 同じ物を pronunciation と reading、complete と cleared のように呼び分けない。アプリごとに語を決めて、その repo に残す — 訳すたびに語が変わると、別の物に見える
- **日本語にある事実・数・条件を落とさない、無い物を足さない** — 言いやすくするために数を消すと、約束が変わる
- **見つけた物は3つに分ける：間違い（直す）／引っかかる（直した方が短く自然になるときだけ）／好み（直さない）** — 正しい文まで変えると、確かめ直す文が増える
- 教材では、学ぶ言語の文・わざと間違えた選択肢・引用を直さない。対象は説明・訳・画面の文

## 間違い（見つけたら直す）

| 見る所 | 間違い | 直す |
|---|---|---|
| 数えない名詞 | informations、advices、feedbacks、a speaking practice、many contents | information、advice、feedback、speaking practice、a lot of content |
| 文の中の a / the | Result of test shows level（文なのに無い）／in the Tokyo（要らない） | The test result shows your level／in Tokyo |
| 数と複数 | 1 days、3 lesson、0 word | 1 day、3 lessons、0 words（数を入れる文は、単数と複数の両方の形を用意する） |
| 動詞のあとの前置詞 | discuss about、contact to、enter into the room | discuss、contact、enter the room |
| 目的語が無い | Go and meet、Let's enjoy!、Please confirm | Go meet them、Enjoy the story、Confirm your email |
| 主語が無い | Reviewed and fixed.（文として） | We fixed it.／Fixed.（ラベルや一言ならよい） |
| 似た2語 | everyday / every day、login / log in、setup / set up、backup / back up、its / it's | 1語は名詞・形容詞（a daily backup）、2語は動詞（back up your data） |
| 端末の動詞 | click（iPhone で）、push the button、enable / disable | tap、tap the button、turn on / turn off |
| 記号 | ○ True / × False、全角の ！ ？ （ ）、「」、～、・・・、(笑)、w | ✓ と ✗ か語で書く。記号は半角、引用は " "、省くのは … — ○ は英語圏で「正しい」の意味にならない |

- ボタン・ラベル・見出しは a / the を落としてよい（Add photo、Restore purchase）。文では落とさない — 短い形と文の形は別の物

英語に聞こえるが英語でない語（左は書かない）：

| 書かない | 書く |
|---|---|
| level check（力試し） | placement test、quick quiz |
| reading（読み） | pronunciation、how to say it |
| clear / cleared（やり終えた、の意味で） | complete、finish、pass（Lesson complete） |
| challenge（挑戦する、の意味で） | try（名詞の a daily challenge はよい） |
| version up、level up（更新の意味で）、renewal | update、redesign |
| my page、homepage（サイト全体の意味で） | profile / account、website |
| merit / demerit、one point advice、point | benefit / downside、a tip、the key |
| campaign、present、service（無料の意味で） | sale / offer、gift、free |
| application、smartphone、users（読む人に向けて） | app、phone、you |
| NG、Fight!、Don't mind、revenge | not allowed、You've got this、Don't worry、another try |

## 引っかかる（短く自然になるときだけ直す）

日本語を写した言い方を、場面の言い方に戻す：

| 日本語 | 写した言い方 | 場面の言い方 |
|---|---|---|
| 1日5分から | From five minutes a day | Just five minutes a day |
| 昔から | since long ago、from old times | People have long …、for centuries |
| 〜してみよう | Let's try to listen! | Listen（命令の形で足りる。Let's は一緒にする事だけ） |
| 〜できます | You can save. You can share.（毎文） | Save and share your records |
| 〜できませんでした | It could not be sent. | Couldn't send your message. |
| この文字・この語の読みは？ | How do you read this? | 答えが音なら What sound does this letter make?、文字の名前（em、el）なら What's this letter called?、語なら How do you say this word? — 英語では3つとも別の問い。選択肢を見てから決める |
| 少々お待ちください | Please wait a moment. | Loading…／One moment… |
| ご了承ください、ご協力ありがとう | Thank you for your understanding / cooperation | 事実を書く（The sale ends Friday.） |
| 〜など | … and so on、etc. | 名前を挙げるか、消す |
| ほとんどの人 | almost people | most people |

- 言いたい事を文の頭に置く。前置き（About ～、Regarding ～、As for ～）と、理由を全部並べてからの結論をやめる — 日本語の順のままだと、要点が最後に来る
- 受け身と名詞の重ね（Confirmation of the purchase was not possible）を、だれが何をするかに戻す（We couldn't confirm your purchase）
- 丁寧さを足さない。please は、相手に手間をかけるお願いだけ。sorry と oops は書かない。kindly、we would appreciate it if は使わない — 敬語を写すと、よそよそしいか、皮肉に聞こえる
- 弱める語（maybe、I think、a little、kind of）を重ねない。1文に1つまで

## 画面の文

- 短縮形を使う（can't、you're、it's、don't）。珍しい形（it'll、should've）は使わない — 短縮しない文は、怒っているか機械に聞こえる
- 呼びかけは you / your。同じアプリで my と your を混ぜない。we は、だれの事か分からないので、とくにエラーでは書かない（Unable to load、Couldn't load）。キャラクターが話す所の I はよい。[Apple HIG Writing](https://developer.apple.com/design/human-interface-guidelines/writing)
- 大文字は、アプリごとに1つ決めてそろえる。決めていなければ sentence case（Restore purchase）。機能や商品の名前（Family Sharing、Unlimited Lessons）だけ語頭を大文字に。全部大文字にしない
- 「。」にあたる period は、ラベル・ボタン・1文だけの案内には付けない。2文以上なら全部に付ける。! はお祝いだけ、1画面に1つまで
- 数は数字で書く（3 lessons）。日付は月の名前で（Jan 3、January 3, 2027）— 1/3 は国によって1月3日にも3月1日にもなる。距離・重さ・温度は、読む国が決まらないなら元の単位のまま書く（10 km を miles に丸めない）
- エラーは Couldn't ＋ 動詞 ＋ 物 の形にそろえる（Couldn't restore your purchase.）。Failed to、An error occurred、could not be ～ed を混ぜない

## ストアの説明

- 最初の1文が、開く前に見える全部。何ができるようになるかを、その人の場面で言う。名詞の並び（Best Mongolian learning app）でなく、動詞で始まる約束にする（Learn to read Mongolian in five minutes a day）
- 段落1つと、短い機能の一覧。一覧の各行は形をそろえる（全部を名詞で始めるか、全部を動詞で始める）
- 値段の数字、ほかのアプリの名前、the best・No.1・world's first を書かない。[Apple Product Page](https://developer.apple.com/app-store/product-page/)
- 範囲や上限は、2通りに読めないように書く（free for up to three lessons a day は、章ごとにも全部でも読める。three free lessons a day, from any chapter）

## X の返信と投稿

- 教科書の丁寧さを持ち込まない。あいさつ・お礼・結びを付けず、1語目から中身を書く（Thank you for sharing. I am very interested in … → 中身の1文だけ）
- I am、do not、it is は短縮形に。! は1つまで。絵文字は相手が使っているときだけ、1つ
- 流行りの言い方（ngl、fr、lowkey、this.）を借りない。ふつうの短い文がいちばん自然に聞こえる — 借りた言い方は、1語ずれるだけで目立つ
- 英語が下手ですと断らない、謝らない。相手の名前や呼び方に Mr. / -san を付けない

## 長い文（ブログ・記事）

[blader/humanizer](https://github.com/blader/humanizer) をその場で読む。読む所と注意は `README.ja.md`「その場で読む・入れる物」。画面の文や短い返信では読まない — SKILL.md だけで 2万 byte あり、短い文には重い

出どころ：画面の文は Apple Human Interface Guidelines「Writing」（2025-12-16 版）、Apple Style Guide、Material Design の Writing。ストアは Apple「Creating your product page」と Intuit Content Design「App stores」。日本語を母語にする人の間違いの型は Editor World と LINE の資料（Common mistakes in English that Japanese people tend to make）を読み、アプリの文に当てはまる物を選んで書き直した。写した言い方の表の例は、サインバイノーの英語の画面 845 件とストアの文を読んで見つけた物（2027-01-03）
