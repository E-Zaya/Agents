// Flutter アプリの test の見本（関数だけ。使い方と、違反で落ちることの確認は app_checks_test.dart）。
// アプリの repo の test/support/ に写して使う。flutter_test のほかに package は要らない。
//
//   expectNoBrokenWords  画面の日本語が、語の途中で折れていない（design.md 1章）
//   expectCloses         閉じるのを止める画面が、どのやめ方でも閉じる（design-flutter.md 10.3）
//   expectTypable        入力欄が、実際に打っても壊れない（design-flutter.md 9章）
//   expectEveryLongUser  長く続けた人・終えた人・久しぶりの人にも、次にやる事がある（app-flow.md 5章）
//
// アプリの書体を FontLoader で読んでから使う（読まないと、折れる所が本物と違う）。
import 'dart:async';

import 'package:flutter/widgets.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';

/// 改行だけを決める見えない字。数えるとき・比べるときは無い物として扱う
final _hidden = RegExp('[\u2060\u200b]');
String plain(String s) => s.replaceAll(_hidden, '');

/// 動き続ける絵があっても終わるように、決まった時間だけ進める
Future<void> run(WidgetTester tester, int ms) async {
  for (var i = 0; i < ms ~/ 50; i++) {
    await tester.pump(const Duration(milliseconds: 50));
  }
}

// ---------------------------------------------------------------- 1. 語の途中の折れ

/// 折れを見る幅と文字の大きさ。小さい iPhone・ふつうの iPhone × 標準・大きめ・最大
const wrapSizes = [(320.0, 1.0), (375.0, 1.0), (375.0, 1.3), (375.0, 2.0), (402.0, 1.0), (402.0, 2.0)];

final _kanji = RegExp('[\u4e00-\u9fff々]');
final _hira = RegExp('[\u3041-\u309f]');
final _kata = RegExp('[\u30a1-\u30faー]');
final _digit = RegExp('[0-9０-９]');
final _neverFirst = RegExp('[、。，．！？!?」』）)ぁぃぅぇぉっゃゅょァィゥェォッャュョー々]');
final _afterThese = RegExp(r'(?:[はがをにへとでものやてば、。！？」）\s]|から|まで|より|ながら|たら|なら)$');
final _newWord = RegExp('^(?:お[\u4e00-\u9fff]|ください|でき[るなまた])'); // 「一度／お試し」「購入／できません」

/// 辞書を使わない見分け方。a の後ろ・b の前で折ると語が切れるか。
/// ひらがな同士は助詞などの後ろだけ折ってよいことにする（「で／きる」は見逃し、「すぐ／はじめる」は止める。その文は phrases に書く）
bool cutsWord(String before, String after) {
  if (before.isEmpty || after.isEmpty) return false;
  final a = before[before.length - 1], b = after[0];
  if (_neverFirst.hasMatch(b)) return true;
  if (_kata.hasMatch(a) && _kata.hasMatch(b)) return true;
  if (_newWord.hasMatch(after)) return false;
  if (_kanji.hasMatch(a) && (_kanji.hasMatch(b) || _hira.hasMatch(b))) return true;
  if (_digit.hasMatch(a) && !_digit.hasMatch(b) && b.trim().isNotEmpty) return true;
  return _hira.hasMatch(a) && _hira.hasMatch(b) && !_afterThese.hasMatch(before);
}

/// 今の画面で、語の途中で折れている所を「記録を貼っ／て」の形で返す。
/// phrases: 折ってよい所を「／」で書いた文（'記録を／貼って／ください'）。書いた文は、その所だけで折れてよい
List<String> brokenWords(WidgetTester tester, {Iterable<String> phrases = const []}) {
  final cuts = <String, Set<int>>{};
  for (final p in phrases) {
    var n = 0;
    cuts[p.replaceAll('／', '')] = {for (final piece in p.split('／')) n += piece.length};
  }
  final bad = <String>[];
  for (final e in find.byType(RichText).evaluate()) {
    final para = e.renderObject;
    if (para is! RenderParagraph || !para.attached || !para.hasSize) continue;
    final raw = para.text.toPlainText();
    final text = plain(raw);
    if (!RegExp('[\u3041-\u30ff\u4e00-\u9fff]').hasMatch(text)) continue;
    final allowed = cuts[text];
    var n = 0;
    double? bottom;
    for (var i = 0; i < raw.length; i++) {
      if (_hidden.hasMatch(raw[i])) continue;
      final boxes = para.getBoxesForSelection(TextSelection(baseOffset: i, extentOffset: i + 1));
      if (boxes.isNotEmpty) {
        final box = boxes.first;
        // 文字の大きさが混ざる行でも次の行と間違えないよう、前の字の下の端より下に中心があるときだけ折れたと数える
        final turned = bottom != null && (box.top + box.bottom) / 2 > bottom;
        if (turned && raw[i - 1] != '\n') {
          final before = text.substring(0, n), after = text.substring(n);
          if (allowed != null ? !allowed.contains(n) : cutsWord(before, after)) bad.add('$before／$after');
        }
        if (bottom == null || turned) bottom = box.bottom;
      }
      n++;
    }
  }
  return bad;
}

/// [show] の画面を wrapSizes の全部で組み、語の途中で折れていないことを見る
Future<void> expectNoBrokenWords(
  WidgetTester tester, {
  required Widget Function() show,
  Iterable<String> phrases = const [],
  List<(double, double)> sizes = wrapSizes,
}) async {
  final bad = <String>[];
  addTearDown(tester.view.reset);
  addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
  for (final (width, scale) in sizes) {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = Size(width, 2400); // 下まで一度に組む
    tester.platformDispatcher.textScaleFactorTestValue = scale;
    await tester.pumpWidget(KeyedSubtree(key: UniqueKey(), child: show()));
    await run(tester, 600);
    bad.addAll([for (final b in brokenWords(tester, phrases: phrases)) '幅 ${width.toInt()}・文字 $scale 倍: $b']);
  }
  expect(bad, isEmpty, reason: '語の途中で折れた');
}

// ---------------------------------------------------------------- 2. やめられない画面

/// [open] で画面を開き、[ways] のやめ方を 1 つずつ試して、どれでも [screen] が消えることを見る。
/// ways には「何もせずに×」「途中で×」「端末の戻る」を必ず入れる（足りないと落ちる）。確認が出る画面は、「やめる」を押す所まで書く。
/// 閉じる → 止める → 閉じる、と回り続ける画面でも、test が止まったままにならず落ちる。
/// ways の最後に押したあとは、時間を進めない（進めるのはここでする）。進めると、回り続ける画面が見つかったとき、同じファイルの後ろの test もつられて落ちる
Future<void> expectCloses(
  WidgetTester tester, {
  required Future<void> Function() open,
  required Finder screen,
  required Map<String, Future<void> Function()> ways,
}) async {
  for (final need in ['何もせずに×', '途中で×', '端末の戻る']) {
    expect(ways.keys, contains(need), reason: 'ways に「$need」が無い');
  }
  for (final MapEntry(key: name, value: leave) in ways.entries) {
    await open();
    expect(screen, findsOneWidget, reason: '「$name」の前に、画面が開いていない');
    var steps = 0;
    var looping = false;
    final cut = Completer<void>();
    // 押したことから始まる処理だけを数える zone で動かす。時間を進めるのは外でする（切ったときに test まで止まらないように）
    final left = runZoned(
      leave,
      zoneSpecification: ZoneSpecification(
        scheduleMicrotask: (self, parent, zone, f) {
          // 普通の画面は 1 回のやめ方で数千まで。それを大きく超えたら、終わらない輪とみなして切る
          if (looping = looping || ++steps > 100000) {
            if (!cut.isCompleted) cut.complete();
            return;
          }
          parent.scheduleMicrotask(zone, f);
        },
      ),
    );
    // leave の中で時間を進めていると、切ったあと leave が終わらない。切ったことも一緒に待つ
    await Future.any([left, cut.future]);
    if (!looping) await run(tester, 1200);
    // expect は、leave の中の pump が終わっていないと別の理由で落ちるので使わない
    if (looping) fail('「$name」で、閉じる所と止める所が回り続けて固まる');
    expect(screen, findsNothing, reason: '「$name」で閉じない');
  }
}

/// 端末の「戻る」
Future<void> systemBack(WidgetTester tester) => tester.binding.handlePopRoute();

// ---------------------------------------------------------------- 3. 入力欄

/// 入力欄を、使う人と同じ順で触る。
/// - 枠の左の端を押しても書きはじめられる
/// - 押したあと、カーソルの所へ 1 字ずつ [type] を打つと [shown] になる（前の値が残って混ざらない）
/// - キーボードが出ている間も、[watch]（返事をする文など）が見えている
/// - [done] を押しても値が変わらない（触れてから離すまでに画面が描き直される）
Future<void> expectTypable(
  WidgetTester tester, {
  required Finder field,
  required String type,
  required String shown,
  Finder? frame,
  Finder? watch,
  Finder? done,
  double keyboard = 336,
}) async {
  final edit = find.descendant(of: field, matching: find.byType(EditableText));
  EditableTextState state() => tester.state<EditableTextState>(edit);
  final box = tester.getRect(frame ?? field);
  await tester.tapAt(box.centerLeft + const Offset(6, 0));
  await run(tester, 100);
  expect(state().widget.focusNode.hasFocus, isTrue, reason: '枠の端を押しても書きはじめられない');

  addTearDown(tester.view.resetViewInsets);
  tester.view.viewInsets = FakeViewPadding(bottom: keyboard * tester.view.devicePixelRatio);
  await run(tester, 400);
  for (final ch in type.split('')) {
    final v = state().textEditingValue;
    final at = v.selection.isValid ? v.selection : TextSelection.collapsed(offset: v.text.length);
    tester.testTextInput.updateEditingValue(TextEditingValue(
      text: v.text.replaceRange(at.start, at.end, ch),
      selection: TextSelection.collapsed(offset: at.start + ch.length),
    ));
    await tester.pump();
  }
  await run(tester, 400);
  expect(state().textEditingValue.text, shown, reason: '打った字が、そのとおりに入らない');

  final bottom = tester.view.physicalSize.height / tester.view.devicePixelRatio - keyboard;
  final typing = tester.getRect(frame ?? field);
  expect(typing.top >= 0 && typing.bottom <= bottom, isTrue, reason: '打っている欄がキーボードに隠れる（$typing、見える下の端 $bottom）');
  if (watch != null) {
    final r = tester.getRect(watch);
    expect(r.top >= 0 && r.bottom <= bottom && !r.overlaps(typing), isTrue, reason: '打っている間、見たい文が隠れる（$r、欄 $typing、見える下の端 $bottom）');
  }
  if (done != null) {
    final finger = await tester.startGesture(tester.getCenter(done));
    await tester.pump(const Duration(milliseconds: 80));
    await finger.up();
    tester.view.resetViewInsets();
    await run(tester, 400);
    expect(state().textEditingValue.text, shown, reason: '完了を押すと、打った値が変わる');
  }
}

// ---------------------------------------------------------------- 4. 長く続けた人

/// 初日のほかに必ず見る人
enum LongUser {
  month(30),
  quarter(90),
  finished(90), // 中身を全部終えた
  comeback(100); // 90 日まで使い、10 日休んで戻った

  const LongUser(this.day);

  /// 使い始めてからの日数。アプリの時計をここまで進める
  final int day;
}

/// 4 人全員の最初の画面を [show] で出し、次にやる事（[next]）があることを見る。
/// [left] は「今日やる分」の残りの数（復習など）。[cap] を超えたら、いくらやっても終わらない画面とみなす
Future<void> expectEveryLongUser(
  WidgetTester tester, {
  required Future<void> Function(LongUser who) show,
  required Finder next,
  int Function(LongUser who)? left,
  int cap = 30,
}) async {
  final bad = <String>[];
  for (final who in LongUser.values) {
    await show(who);
    await run(tester, 600);
    if (tester.takeException() case final e?) bad.add('${who.name}: $e');
    if (next.evaluate().isEmpty) bad.add('${who.name}: 次にやる事が画面に無い');
    if (left != null && left(who) > cap) bad.add('${who.name}: 今日の分が ${left(who)} あり、終わらない（上限 $cap）');
  }
  expect(bad, isEmpty);
}
