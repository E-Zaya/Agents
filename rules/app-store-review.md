# App Store 審査前チェック

App Store に提出する build で該当項目を確認し、build 番号と操作結果を残す。対象外なら理由を1行書く — 審査担当が提出物で同じ経路をたどれるようにするため。

- [ ] **完成度と最小機能（2.1、4.2）** — 提出候補を実機で操作し、主要導線にクラッシュ・仮文言・壊れたリンクがないことを確認する。Futari はペアを組める審査用アカウント2つと稼働中の backend を用意し、ペア設定・IAP への到達手順と iOS 版の実用性を審査メモに書く — 審査担当が通常の利用と購入を再現し、アプリ固有の価値を確認できるため。[審査で多い指摘](https://developer.apple.com/app-store/review/)・[審査条項](https://developer.apple.com/app-store/review/guidelines/)
- [ ] **IAP と復元（2.1(b)、3.1.1、3.1.3(b)）** — 買い切り IAP があるアプリは購入し、同じ Apple Account で再インストール後に権利が反映されることと復元導線を確認する（サインバイノーは 2026-11-29 に完全無料にしたので対象外）。Futari が Web 購入済みの権利を iOS で使わせる場合は、同等の内容が IAP でも買えることを確認し、外部購入 CTA は配信先 storefront ごとに可否を確かめる — 買い切りの再購入や storefront ごとの審査条件の見落としを防ぐため。[Payments](https://developer.apple.com/app-store/review/guidelines/#payments)・[StoreKit の復元](https://developer.apple.com/documentation/storekit/appstore/sync())
- [ ] **プライバシー申告（5.1.1）** — 実際の通信と第三者 SDK のデータ利用を棚卸しし、App Store Connect の申告、アプリ内とストアの privacy policy、提出物の `PrivacyInfo.xcprivacy`・該当する required-reason API・SDK 要件を照合する — 申告と実際のデータ利用、提出物のずれを見つけるため。[App Privacy Details](https://developer.apple.com/app-store/app-privacy-details/)・[Privacy Manifest](https://developer.apple.com/documentation/bundleresources/adding-a-privacy-manifest-to-your-app-or-third-party-sdk)
- [ ] **アカウント削除（5.1.1(v)）** — アカウント作成がある場合、アプリ内から削除を開始し、検証用アカウントと対象データが削除されることを確認する。Web で完了する場合は削除ページへ直接つなぎ、Futari では共有データがどうなるかを確定前に示す — 削除の入口から完了まで本人が進め、相手への影響も判断できるため。[アカウント削除](https://developer.apple.com/go/?id=ar-ad-support)
- [ ] **iOS の Keyboard Extension（4.4、4.4.1）** — TypeMon の実機で Full Access をオフにし、通信なしで入力・候補表示・次のキーボードへの切り替えを確認する。拡張内に広告や IAP がないことと、ホストアプリで設定や使い方を確認できることも見る — 権限を追加しなくても入力でき、審査担当が導入手順と機能を確認できるため。[Extensions](https://developer.apple.com/app-store/review/guidelines/#extensions)
