import 'package:flutter/painting.dart';

// デザイントークン — 骨組み（Flutter）
// 使い方: lib/core/constants/ へコピーし、値だけ差し替える。名前と段数は変えない。
// 段を足す・減らすときは、その理由をここにコメントで残す。
// 根拠: Agents/rules/design.md（§ は章番号）。色・文字・角丸は Web 版 tokens.css と同じ役割・同じ段数。
// 余白はアプリ画面向けなので、Web のセクション間・コンテナ幅を持たない。
//
// ウィジェットに Color(0x…)・数値の余白・単発の角丸を直書きしない。

/// 色は役割で名付ける（§3）。仮の値は全組み合わせで 4.5:1 以上を確認済み。
/// 差し替えたら同じ組み合わせ（文字 × 面、onPrimary × 主色、状態色 × Light）を測り直す。
class AppColors {
  AppColors._();

  // 面。純白・純黒にしない
  static const Color background = Color(0xFFF6F6F4); // ページ地
  static const Color surfaceMuted = Color(0xFFECECEA); // 帯・選択中の行
  static const Color surface = Color(0xFFFDFDFC); // カード・入力欄・シート
  static const Color border = Color(0xFFDFDFDB);

  // 文字
  static const Color textPrimary = Color(0xFF1B1C1A); // 見出し
  static const Color textSecondary = Color(0xFF45474A); // 本文
  // 補助。小さい文字にしか使わないので surfaceMuted 上でも 4.5:1
  static const Color textTertiary = Color(0xFF63666A);

  // 主色は1つ。役割は 主CTA・リンク・現在地 だけ
  static const Color primary = Color(0xFF2B59C3);
  static const Color primaryDark = Color(0xFF1F449B); // 押下
  static const Color primaryLight = Color(0xFFE7EDFA); // 選択中の背景・タグ
  static const Color onPrimary = Color(0xFFFFFFFF);

  // 状態。色だけで伝えず、アイコンか文字を添える（§3）
  static const Color success = Color(0xFF1B7342);
  static const Color successLight = Color(0xFFE3F2E9);
  static const Color warning = Color(0xFF8A5306);
  static const Color warningLight = Color(0xFFFBF0DB);
  static const Color error = Color(0xFFB42F2F);
  static const Color errorLight = Color(0xFFFBE8E7);
}

/// 余白（§2）。4px 刻み。要素間 xs〜xxl とブロック間 block を混ぜない。
class AppSpacing {
  AppSpacing._();

  static const double xs = 4;
  static const double sm = 8;
  static const double md = 12;
  static const double lg = 16; // 画面端の余白
  static const double xl = 24;
  static const double xxl = 32;
  static const double block = 48; // 40〜56
}

/// 角丸は3段だけ（§2）。子の角丸 ≤ 親。
class AppRadii {
  AppRadii._();

  static const double sm = 6; // ボタン・入力欄・タグ（4〜8）
  static const double md = 12; // カード・シート（12〜16）
  static const double pill = 999; // 小さい操作（チップ・トグル）だけ
}

/// 文字（§1）。サイズは8段で固定。本文 16 以上、最小 13。
/// fontFamily はキリル文字・和文のグリフがあるか確かめてから指定する。
class AppTextStyles {
  AppTextStyles._();

  static const double _bodyHeight = 1.6; // 欧文・キリル。和文なら 1.8
  static const double _headingHeight = 1.25;

  /// 価格・数量など、縦に並べて比べる数字に付ける。
  static const List<FontFeature> tabular = [FontFeature.tabularFigures()];

  static const TextStyle display = TextStyle(
    fontSize: 48,
    fontWeight: FontWeight.w700,
    height: _headingHeight,
    color: AppColors.textPrimary,
  );
  static const TextStyle h1 = TextStyle(
    fontSize: 36,
    fontWeight: FontWeight.w700,
    height: _headingHeight,
    color: AppColors.textPrimary,
  );
  static const TextStyle h2 = TextStyle(
    fontSize: 28,
    fontWeight: FontWeight.w700,
    height: _headingHeight,
    color: AppColors.textPrimary,
  );
  static const TextStyle h3 = TextStyle(
    fontSize: 22,
    fontWeight: FontWeight.w700,
    height: _headingHeight,
    color: AppColors.textPrimary,
  );
  static const TextStyle bodyLarge = TextStyle(
    fontSize: 18,
    fontWeight: FontWeight.w400,
    height: _bodyHeight,
    color: AppColors.textSecondary,
  );
  // 本文・入力欄
  static const TextStyle bodyMedium = TextStyle(
    fontSize: 16,
    fontWeight: FontWeight.w400,
    height: _bodyHeight,
    color: AppColors.textSecondary,
  );
  static const TextStyle bodySmall = TextStyle(
    fontSize: 14,
    fontWeight: FontWeight.w400,
    height: _bodyHeight,
    color: AppColors.textSecondary,
  );
  static const TextStyle caption = TextStyle(
    fontSize: 13,
    fontWeight: FontWeight.w400,
    height: _bodyHeight,
    color: AppColors.textTertiary,
  );
}
