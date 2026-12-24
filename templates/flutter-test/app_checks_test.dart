// app_checks.dart の使い方の見本。違反する画面で落ちることと、直した画面で通ることを両方見る。
// どの違反も、2026-12-24 に 4 アプリで実際に出た形を小さくした物。
// 見本は package を足さずに動くよう、Flutter に入っている material を使う（アプリの import に合わせて替える）
// ignore_for_file: deprecated_member_use
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

import 'app_checks.dart';

/// [body] が、[why] をふくむ理由で落ちる
Future<void> expectFails(Future<void> Function() body, String why) async {
  try {
    await body();
  } on TestFailure catch (e) {
    expect('$e', contains(why));
    return;
  }
  fail('落ちるはずの画面が通った（$why）');
}

String keep(String s) => s.split('').join('\u2060');
Widget page(Widget child) => MaterialApp(home: Scaffold(body: child));

/// 1 問も答えていなければ × ですぐ閉じ、答えたあとは 1 度聞く画面。[stuck] は、閉じるときに maybePop を使う直す前の形
class QuizScreen extends StatefulWidget {
  const QuizScreen({super.key, required this.stuck});
  final bool stuck;
  @override
  State<QuizScreen> createState() => _QuizScreenState();
}

class _QuizScreenState extends State<QuizScreen> {
  var _answered = false;

  Future<void> _quit() async {
    if (_answered) {
      final yes = await showDialog<bool>(
        context: context,
        builder: (c) => AlertDialog(actions: [TextButton(onPressed: () => Navigator.pop(c, true), child: const Text('やめる'))]),
      );
      if (yes != true || !mounted) return;
    }
    widget.stuck ? Navigator.of(context).maybePop() : Navigator.of(context).pop();
  }

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: false,
    onPopInvokedWithResult: (didPop, _) {
      if (!didPop) _quit();
    },
    child: Scaffold(
      body: Column(children: [
        IconButton(onPressed: _quit, icon: const Icon(Icons.close)),
        TextButton(onPressed: () => setState(() => _answered = true), child: const Text('答える')),
      ]),
    ),
  );
}

void main() {
  group('語の途中の折れ', () {
    testWidgets('折れを決めていない文は落ち、文節でつないだ文は通る', (tester) async {
      const phrases = ['記録を', 'コピーしました。', 'メモに', '貼って', 'ください'];
      await expectFails(() => expectNoBrokenWords(tester, show: () => page(Text(phrases.join()))), '／');
      await expectNoBrokenWords(tester, show: () => page(Text(phrases.map(keep).join('\u200b'))));
    });

    testWidgets('phrases に書いた文は、書いた所だけで折れてよい', (tester) async {
      final show = page(const SizedBox(width: 50, child: Text('すぐはじめる', style: TextStyle(fontSize: 14))));
      await expectFails(() => expectNoBrokenWords(tester, show: () => show, phrases: ['すぐ／はじめる']), 'すぐは／');
    });

    test('語が切れる所と、折ってよい所', () {
      for (final s in ['スクワッ／ト', '記／録', '乗ってい／た', '保存し／て', '10／問', '貼っ／て', '終わり／。']) {
        final [a, b] = s.split('／');
        expect(cutsWord(a, b), isTrue, reason: s);
      }
      for (final s in ['記録を／貼って', '今日から／はじめる', 'もう／一度', '一緒に／乗る', '新しい／ページ', 'もう一度／お試しください', '購入／できませんでした']) {
        final [a, b] = s.split('／');
        expect(cutsWord(a, b), isFalse, reason: s);
      }
    });
  });

  group('やめられない画面', () {
    Future<void> check(WidgetTester tester, {required bool stuck, bool skipBack = false}) {
      final nav = GlobalKey<NavigatorState>();
      Future<void> close() async => tester.tap(find.byIcon(Icons.close));
      return expectCloses(
        tester,
        open: () async {
          await tester.pumpWidget(MaterialApp(key: UniqueKey(), navigatorKey: nav, home: const Text('設定')));
          nav.currentState!.push(MaterialPageRoute<void>(builder: (_) => QuizScreen(stuck: stuck)));
          await run(tester, 600);
        },
        screen: find.byType(QuizScreen),
        ways: {
          '途中で×': () async {
            await tester.tap(find.text('答える'));
            await tester.pump();
            await close();
            await run(tester, 400);
            await tester.tap(find.text('やめる'));
          },
          '何もせずに×': close,
          if (!skipBack) '端末の戻る': () => systemBack(tester),
        },
      );
    }

    testWidgets('pop で閉じる画面は、3 つのやめ方のどれでも閉じる', (tester) => check(tester, stuck: false));
    testWidgets('maybePop で閉じる画面は落ちる（1 度聞いたあとに、また聞く）', (tester) => expectFails(() => check(tester, stuck: true), '「途中で×」で閉じない'));
    testWidgets('回り続けて固まる画面でも、test は止まらずに落ちる', (tester) async {
      final nav = GlobalKey<NavigatorState>();
      Future<void> leave() async => tester.tap(find.byIcon(Icons.close));
      await expectFails(
        () => expectCloses(
          tester,
          open: () async {
            await tester.pumpWidget(MaterialApp(key: UniqueKey(), navigatorKey: nav, home: const Text('設定')));
            nav.currentState!.push(MaterialPageRoute<void>(builder: (_) => const QuizScreen(stuck: true)));
            await run(tester, 600);
          },
          screen: find.byType(QuizScreen),
          ways: {'何もせずに×': leave, '途中で×': leave, '端末の戻る': () => systemBack(tester)},
        ),
        '回り続けて固まる',
      );
    });
    testWidgets('やめ方を 1 つ書き忘れても落ちる', (tester) => expectFails(() => check(tester, stuck: false, skipBack: true), '端末の戻る'));
  });

  group('入力欄', () {
    /// 値段の欄。[fixed] は、押したら前の値を選び直し、枠いっぱいを押せて、「できた」を欄の仲間に入れた形
    Widget price(TextEditingController c, FocusNode f, {required bool fixed}) => page(ListenableBuilder(
      listenable: f,
      builder: (context, _) {
        final button = TextButton(
          onPressed: f.hasFocus ? f.unfocus : () => c.text = '980',
          child: Text(f.hasFocus ? 'できた' : 'つぎの値段'),
        );
        return Column(children: [
          const Text('いくらですか'),
          Container(
            key: const Key('frame'),
            padding: fixed ? EdgeInsets.zero : const EdgeInsets.symmetric(horizontal: 16),
            child: TextField(
              controller: c,
              focusNode: f,
              onTap: fixed ? () => c.selection = TextSelection(baseOffset: 0, extentOffset: c.text.length) : null,
              inputFormatters: [FilteringTextInputFormatter.digitsOnly],
            ),
          ),
          fixed ? TextFieldTapRegion(child: button) : button,
        ]);
      },
    ));

    Future<void> check(WidgetTester tester, {required bool fixed, bool frame = true, String shown = '128'}) async {
      final c = TextEditingController(text: '5000'), f = FocusNode();
      addTearDown(c.dispose);
      addTearDown(f.dispose);
      await tester.pumpWidget(price(c, f, fixed: fixed));
      await expectTypable(
        tester,
        field: find.byType(TextField),
        frame: frame ? find.byKey(const Key('frame')) : null,
        type: '128',
        shown: shown,
        watch: find.text('いくらですか'),
        done: find.byType(TextButton),
      );
    }

    testWidgets('直した欄は通る', (tester) => check(tester, fixed: true));
    testWidgets('枠の端を押せない欄は落ちる', (tester) => expectFails(() => check(tester, fixed: false), '枠の端'));
    testWidgets('前の値に打った字が混ざる欄は落ちる', (tester) => expectFails(() => check(tester, fixed: false, frame: false), 'そのとおりに入らない'));

    testWidgets('「できた」で値が次の物に替わる欄は落ちる', (tester) async {
      // 押した瞬間にキーボードが閉じ、離したときには「つぎの値段」に替わっている
      final c = TextEditingController(text: '5000'), f = FocusNode();
      addTearDown(c.dispose);
      addTearDown(f.dispose);
      await tester.pumpWidget(page(ListenableBuilder(
        listenable: f,
        builder: (context, _) => Column(children: [
          TextField(controller: c, focusNode: f, onTapOutside: (_) => f.unfocus(), onTap: () => c.selection = TextSelection(baseOffset: 0, extentOffset: c.text.length)),
          TextButton(onPressed: f.hasFocus ? f.unfocus : () => c.text = '980', child: const Text('下のボタン')),
        ]),
      )));
      await expectFails(() => expectTypable(tester, field: find.byType(TextField), type: '128', shown: '128', done: find.text('下のボタン')), '打った値が変わる');
    });

    testWidgets('返事をする文が入力欄に隠れる画面は落ちる', (tester) async {
      Widget sheet({required bool scrolls}) => page(Stack(children: [
        Positioned.fill(child: SingleChildScrollView(reverse: scrolls, padding: EdgeInsets.only(bottom: scrolls ? 60 : 0), child: const Column(children: [SizedBox(height: 230), Text('きょうは雪だった')]))),
        const Align(alignment: Alignment.bottomCenter, child: SizedBox(height: 60, child: Material(child: TextField()))),
      ]));
      Future<void> check() => expectTypable(tester, field: find.byType(TextField), type: 'いいね', shown: 'いいね', watch: find.text('きょうは雪だった'));
      await tester.pumpWidget(sheet(scrolls: false));
      await expectFails(check, '見たい文が隠れる');
      await tester.pumpWidget(const SizedBox());
      await tester.pumpWidget(sheet(scrolls: true));
      await check();
    });
  });

  group('長く続けた人', () {
    Future<void> show(WidgetTester tester, LongUser who, {required bool whenDone}) => tester.pumpWidget(page(
      who == LongUser.finished && !whenDone ? const Text('全部終わりました') : TextButton(onPressed: () {}, child: const Text('きょうの復習をはじめる')),
    ));

    testWidgets('全部終えた人にやる事が無い画面は落ちる', (tester) async {
      final next = find.byType(TextButton);
      await expectFails(() => expectEveryLongUser(tester, show: (w) => show(tester, w, whenDone: false), next: next), 'finished: 次にやる事が画面に無い');
      await expectEveryLongUser(tester, show: (w) => show(tester, w, whenDone: true), next: next);
    });

    testWidgets('日ごとに増えて終わらない復習は落ち、1 日の分を区切ると通る', (tester) async {
      int all(LongUser w) => w.day * 5;
      Future<void> check(int Function(LongUser) left) =>
          expectEveryLongUser(tester, show: (w) => show(tester, w, whenDone: true), next: find.byType(TextButton), left: left);
      await expectFails(() => check(all), 'month: 今日の分が 150 あり、終わらない');
      await check((w) => all(w).clamp(0, 20));
    });
  });
}
