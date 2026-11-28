# Design Library

この一覧は参考資料。確認基準は [design.md](design.md) に従う — 資料に別の数値や推奨があっても、同じ画面の判定が変わらないようにするため。

選定した資料のみ（iOS／Flutter の Native 資料と、Web・Native 共通の UX 資料）。各項目は「リンク・license・学ぶこと」。Apple の文書・WWDC と、著作権表示だけの解説記事（NN/g・IBM・Atlassian）は参考リンクだけとし、本文・画像・動画は取り込まない。他社アプリのスクショも保存しない。OSS の license は各 repository の対象物に適用され、リンク先の素材・商標まで許諾するものではない。

## 設定・オンボーディング・権限（#1）

- [Apple HIG: Settings](https://developer.apple.com/design/human-interface-guidelines/settings/) — Apple 独自条件、参考限定 — 設定を減らし、OS の設定との役割を分ける判断。
- [Apple HIG: Onboarding](https://developer.apple.com/design/human-interface-guidelines/onboarding/) — Apple 独自条件、参考限定 — 最初の価値ある操作への導線。
- [NN/g: Mobile-App Onboarding](https://www.nngroup.com/articles/mobile-app-onboarding/) — 著作権表示のみ、参考限定 — まず onboarding を作らずに済む UI を探し、初回起動で機能紹介をしない。操作説明は短く、飛ばせて、最小限だけ。
- [Apple HIG: Privacy](https://developer.apple.com/design/human-interface-guidelines/privacy/) — Apple 独自条件、参考限定 — 権限の要求時機と、誤誘導しない説明。

## 一覧・詳細・sheet・alert（#4）

- [Swift Navigation: 設計理由と実装](https://github.com/pointfreeco/swift-navigation) — MIT — 排他的な遷移先を enum で表し、無効な同時表示を防ぐ方法（依存追加は必須にしない）。

## 空・loading・エラー・Dark Mode・アクセシビリティ（#3・#8・#14・#15）

- [Flutter Accessibility](https://docs.flutter.dev/ui/accessibility) — 文書 CC-BY-4.0、sample BSD-3-Clause — 読み上げ・文字倍率・入力中の挙動を確認する観点。
- [Flutter widget preview skill](https://github.com/flutter/agent-plugins/tree/f813a46b18456a20f37eb5784c091b7d945c3b4b/skills/flutter-add-widget-preview) — BSD-3-Clause — 状態・サイズ・文字倍率・表示モードを並べる手順と Web preview の限界。
- [Swift Snapshot Testing](https://github.com/pointfreeco/swift-snapshot-testing) — MIT — 同じ Simulator／OS 条件で Dynamic Type・Dark Mode・翻訳の見た目を比較する方法。
- [AccessibilitySnapshot](https://github.com/cashapp/AccessibilitySnapshot) — Apache-2.0 — accessibility hierarchy の snapshot で label・traits・順序の退行を確認する方法（VoiceOver の実操作も必要）。

## Keyboard Extension・候補バー・入力（#1・#10）

- [Apple HIG: Virtual keyboards](https://developer.apple.com/design/human-interface-guidelines/virtual-keyboards/) — Apple 独自条件、参考限定 — 入力の目的に合うキーと custom keyboard の設計。
- [Configuring open access](https://developer.apple.com/documentation/uikit/configuring-open-access-for-a-custom-keyboard) — Apple 独自条件、参考限定 — Full Access なしの local 辞書・sandbox・共有 container の読み取り制約。
- [Handling text interactions](https://developer.apple.com/documentation/uikit/handling-text-interactions-in-custom-keyboards) — Apple 独自条件、参考限定 — `textDocumentProxy` と text／selection の変更通知。
- [Supplementary lexicon](https://developer.apple.com/documentation/uikit/uiinputviewcontroller/requestsupplementarylexicon(completion:)) — Apple 独自条件、参考限定 — `UILexicon` は自前辞書を補うもので、モンゴル語の予測精度を保証しないこと。

## haptics・音（#1・#10）

- [Playing haptics](https://developer.apple.com/design/human-interface-guidelines/playing-haptics/) — Apple 独自条件、参考限定 — 意味・頻度・他の feedback と整合する使い方。
- [Playing audio](https://developer.apple.com/design/human-interface-guidelines/playing-audio/) — Apple 独自条件、参考限定 — 効果音と語学音声で異なる利用者の期待。
- [playInputClick](https://developer.apple.com/documentation/uikit/uidevice/playinputclick()) — Apple 独自条件、参考限定 — custom input view の一般 API と Keyboard Extension の権限を混同しないこと（Full Access なしの音・haptics は未保証で、視覚 feedback を必須とする）。

## Paywall・購入・復元（#1・#11・#13）

- [Apple HIG: Apple In-App Purchase](https://developer.apple.com/design/human-interface-guidelines/apple-in-app-purchase/) — Apple 独自条件、参考限定 — 課金画面のデザイン側の決まり：請求の総額を必ず出す、OS の確認 sheet を改造・模倣しない、解約を分かりやすくする、支払えない状況では store を出さない。
- [SubscriptionStoreView](https://developer.apple.com/documentation/storekit/subscriptionstoreview) — Apple 独自条件、参考限定 — OS 標準の価格・購入・補助ボタンの表示。
- [WWDC25: StoreKit and In-App Purchase](https://developer.apple.com/videos/play/wwdc2025/241/) — Apple 独自条件、参考限定 — StoreKit の更新と購入導線。
- [PurchaseResult](https://developer.apple.com/documentation/storekit/product/purchaseresult) — Apple 独自条件、参考限定 — 検証済み成功・pending・cancel を別の状態として扱う方法。
- [AppStore.sync](https://developer.apple.com/documentation/storekit/appstore/sync()) — Apple 独自条件、参考限定 — 自動的な権利取得と、利用者が求める復元の違い。
- [SKHelper](https://github.com/russell-archer/SKHelper) — MIT — StoreKit core と optional な SwiftUI UI の分離（参考リンクだけ、導入しない）。

## 評価依頼

- [Apple HIG: Ratings and reviews](https://developer.apple.com/design/human-interface-guidelines/ratings-and-reviews/) — Apple 独自条件、参考限定 — 初回起動・onboarding 中に頼まない、間隔は1〜2週間以上、OS の評価 prompt を使う（365日で3回までに OS が制限する）。

## 空状態・loading・エラーの文言（Web・Native 共通）

- [IBM Carbon: Empty states](https://carbondesignsystem.com/patterns/empty-states-pattern/) — 著作権表示のみ、参考限定 — 見出しは前向きに（「まだありません」より「最初の〇〇を追加」）。空状態は本来の部品の場所に置き換えて出し、空の表の見出しなどを残さない。
- [Atlassian: Empty state](https://atlassian.design/foundations/content/designing-messages/empty-state) — Atlassian の license 条件、参考限定 — 本文は1〜2文、ボタンの文言は1〜2語、見出しは短く句読点なし。
- [NN/g: Progress indicators](https://www.nngroup.com/articles/progress-indicators/) — 著作権表示のみ、参考限定 — 約1秒を超える操作に進行表示を出す。2〜10秒は spinner、10秒以上は残りが分かる表示。止まった進行表示や「二度押ししないで」の警告は使わない。
- [NN/g: Error-message guidelines](https://www.nngroup.com/articles/error-message-guidelines/) — 著作権表示のみ、参考限定 — 人の言葉で書き、エラーコードは診断用に隠す。入力が終わる前にエラーを出さない。利用者を責めない（「無効」「不正」を避ける）。
- [Atlassian: Error messages](https://atlassian.design/foundations/content/designing-messages/error-messages) — Atlassian の license 条件、参考限定 — 1〜2文で、「すみません」「お願いします」で薄めない。ボタンは動詞1〜2語（「保存」「削除」）。

## Widget（#1・#12）

- [Apple HIG: Widgets](https://developer.apple.com/design/human-interface-guidelines/widgets/) — Apple 独自条件、参考限定 — 一目で読める情報と限定した操作の設計。
- [WWDC25: What's new in widgets](https://developer.apple.com/videos/play/wwdc2025/278/) — Apple 独自条件、参考限定 — family・accented 表示・timeline と更新制約。

## SwiftUI animation・遷移の性能（#10）

- [WWDC25: Optimize SwiftUI performance with Instruments](https://developer.apple.com/videos/play/wwdc2025/306/) — Apple 独自条件、参考限定 — 連打や遷移の hitch と不要な View 更新を実測する手順。
