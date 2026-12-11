# デザイン：Web

[design.md](design.md) の続き。Web の画面を作る・直す・レビューするときに、design.md の 0〜8章・10.1・10.5・11章と合わせて読む（設定・最初の案内・学習の画面は `design-screens.md` のその節も） — 環境ごとの節だけを分けて、関係ない環境の決まりを毎回読まずに済むようにした（2026-12-03）。
節の番号は design.md と同じ（9章＝確認手順、10章＝環境別の型）。他のファイルが「design.md 9章」「10.4」と書いていたら、ここを指す。

## 9. 確認手順

1. **計測**：ブラウザのコンソールで実行し、サイズの種類・12px 未満・1行の字数を見る
   ```js
   const sizes = new Map(), small = [], perLine = [];
   for (const el of document.querySelectorAll("body *")) {
     if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
     const cs = getComputedStyle(el), r = el.getBoundingClientRect();
     if (!r.width || cs.visibility === "hidden") continue;
     const fs = parseFloat(cs.fontSize);
     sizes.set(fs, (sizes.get(fs) || 0) + 1);
     if (fs < 12) small.push(el.textContent.trim().slice(0, 20));
     if (el.tagName === "P" && el.textContent.length > 40) perLine.push(Math.round(r.width / fs));
   }
   // perLine は和文の字数（欧文ならおよそ2倍が文字数）
   console.log({ sizes: [...sizes.keys()].sort((a, b) => b - a), small, maxPerLine: Math.max(...perLine) });
   ```
2. **検索**：`transition-all`、`outline-none` / `outline: none`、`text-[数値px]`、`uppercase`、`font-mono`、`scale(0)`、UI の `ease-in`（`ease-in-out` を除く）の件数を数える
3. **目視**：1440 / 768 / 375px のスクショを1回ずつ撮る。キリル文字があるページでは、書体の指定が違う部分（本文・見出し・個別に font-family を持つ部品）ごとに1か所ずつ Rendered Fonts で確かめる。Tab キーで全操作にフォーカスが見えるか確かめる。グレースケールにしても階層と読みやすさが残るか、縮小して見ても利用者が探すものが目立つか、hover の説明に移せる補足が本文に残っていないか、説明のマーク（i ? !）が並んでいないか（8章）を見る。仕上げは `skills/vendor/vercel-labs/web-interface-guidelines/command.md` で点検する。計測・検索の出力、スクショ、操作結果を残す

## 10.4 Web

- 文字は rem（1章）。本文 1rem、入力欄 1rem 以上。表示用の大きい見出しだけ `clamp()` で幅に合わせて変え、本文は変えない
- 幅の段（mobile first）：〜639 は1列・左右 16px／640〜1023 は2列まで・左右 24px／1024〜 はサイドバー 240〜280px ＋ 本文・左右 32px／1440 で中身の最大幅 1200〜1280px を中央に置き、それ以上伸ばさない。読む本文は 40em（和文）/ 65〜75ch（欧文）まで
- 部品は自分の置き場の幅で変える（container queries）。ページの幅だけで部品の形を決めない
- ブラウザが描く所もデザインに含める：`::selection`、`caret-color`、`:focus-visible`（2px の outline・offset 2px、主色）、スクロールバー（`scrollbar-color`）、`accent-color`、`color-scheme`、数字の `tabular-nums`。既定のままの所は「組み立てただけ」に見える
- hover の見た目は `@media (hover: hover)` の中だけ。`touch-action: manipulation`、モーダル・シートは `overscroll-behavior: contain`
- 文字の記号：`...` でなく `…`、読み込み中は「読み込み中…」。英語 UI は sentence case（全部大文字にしない）
- 和文の画面は `<html lang="ja">` と `line-break: strict` を付ける — 小さい「ゃ」や閉じ括弧・句読点が行頭に来ない。`lang` が無いと漢字の字形と改行がブラウザ任せになる。約物は全角（、。「」）にそろえ、同じ画面で半角の `,` `.` `"` と混ぜない
- 画像には 1px・10% の outline（ライトは黒、ダークは白）を付けて地との境を出す
- アイコンの線の太さは隣の文字に合わせる（400 の文字に 1.5px、600 に 2px）。状態は `currentColor` と透明度で変え、通常は線・選択中は塗り
- 確かめる：上の 9章。
