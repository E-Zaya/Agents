// Dashboard の土台 — 動きと中身の差し込み。依存なし。
// データは下の DATA だけ差し替えれば画面が変わる。実データに替えるときも形はこのまま。

const DATA = {
  // 面グラフ: 12か月 × 系列。下から積む
  months: ["12月", "1月", "2月", "3月", "4月", "5月", "6月", "7月", "8月", "9月", "10月", "11月"],
  series: [
    { name: "ライト", color: "var(--s2)", total: "¥0.55M", values: [3, 3.2, 3.3, 3.5, 3.6, 3.8, 3.9, 4.1, 4.2, 4.4, 4.5, 4.6] },
    { name: "スタンダード", color: "var(--s1)", total: "¥1.8M", values: [9, 9.4, 9.9, 10.3, 10.8, 11.2, 11.8, 12.3, 12.9, 13.4, 14, 14.6] },
    { name: "チーム", color: "var(--s3)", total: "¥1.3M", values: [6, 6.3, 6.5, 6.9, 7.2, 7.5, 7.9, 8.3, 8.6, 9, 9.4, 9.9] },
    { name: "法人", color: "var(--s4)", total: "¥1.3M", values: [4, 4.3, 4.8, 5.2, 5.7, 6.1, 6.6, 7.1, 7.6, 8.2, 8.7, 9.3] },
  ],
  plans: [
    { name: "ライト", color: "var(--s2)", count: "66件", value: "¥547,800", share: 0.11 },
    { name: "スタンダード", color: "var(--s1)", count: "58件", value: "¥1,812,000", share: 0.37 },
    { name: "チーム", color: "var(--s3)", count: "21件", value: "¥1,320,000", share: 0.27 },
    { name: "法人", color: "var(--s4)", count: "9件", value: "¥1,190,000", share: 0.25 },
  ],
  saved: [
    { name: "訪問から有料", meta: "5段・30日", rate: "3.8%", delta: "+2.8%", bars: [1, 0.2, 0.09, 0.06, 0.04] },
    { name: "はじめての設定", meta: "5段・14日", rate: "41%", delta: "+10%", bars: [1, 0.8, 0.7, 0.55, 0.41] },
    { name: "個人からチーム", meta: "5段・90日", rate: "4.7%", delta: "+15%", bars: [1, 0.15, 0.1, 0.07, 0.05] },
    { name: "休眠の呼び戻し", meta: "4段・21日", rate: "17%", delta: "+7.0%", bars: [1, 0.6, 0.3, 0.17] },
  ],
  steps: ["訪問", "試用を開始", "初回の予約", "チームを招待", "支払い"],
  channels: [
    { key: "all", name: "すべて", color: "var(--s1)", tone: "blue", values: [48000, 9600, 4400, 2800, 1800] },
    { key: "organic", name: "検索", color: "var(--s1)", tone: "blue", values: [21000, 5100, 2500, 1700, 1100] },
    { key: "paid", name: "広告", color: "var(--s3)", tone: "blue", values: [15000, 2100, 800, 420, 260] },
    { key: "referral", name: "紹介", color: "var(--s2)", tone: "green", values: [1700, 1400, 1200, 1000, 949] },
    { key: "partner", name: "提携先", color: "var(--s4)", tone: "blue", values: [6200, 700, 380, 260, 170] },
    { key: "direct", name: "直接", color: "var(--s5)", tone: "blue", values: [4100, 300, 120, 80, 50] },
  ],
  board: [
    {
      name: "下書き", icon: "i-pen",
      cards: [{ kind: "メール", kindIcon: "i-mail", title: "更新前のお知らせ", meta: "解約の恐れ・4人", date: "11月2日 予定", who: "PR", action: "見直す" }],
    },
    {
      name: "予約済み", icon: "i-calendar",
      cards: [
        { kind: "メール", kindIcon: "i-mail", title: "2拠点向けのチームプラン", meta: "上位プラン候補・28人", date: "10月30日 配信", who: "ON", action: "チームに上げる" },
        { kind: "アプリ内", kindIcon: "i-phone", title: "前払いの受付開始", meta: "通知オフ・448人", date: "11月6日 配信", who: "MT", action: "前払いを有効にする" },
      ],
    },
    {
      name: "配信中", icon: "i-bolt",
      cards: [
        { kind: "メール", kindIcon: "i-mail", title: "冬の定期点検", meta: "通知オフ・448人", open: 0.58, click: 0.15, who: "MT", value: "¥110,200", action: "追加機能を案内" },
        { kind: "アプリ内", kindIcon: "i-phone", title: "カレンダーをつなぐ", meta: "通知オフ・448人", open: 0.82, click: 0.27, who: "MT", action: "カレンダー連携" },
      ],
    },
    {
      name: "完了", icon: "i-check",
      cards: [
        { kind: "メール", kindIcon: "i-mail", title: "秋の紹介特典", meta: "紹介の多い人・80人", open: 0.66, click: 0.15, who: "JL", value: "¥684,000", action: "紹介する" },
        { kind: "メール", kindIcon: "i-mail", title: "税率変更のお知らせ", meta: "対象地域・40人", open: 0.79, click: 0.23, who: "RM", action: "お知らせ" },
      ],
    },
  ],
};

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
const icon = (id, size) =>
  `<svg class="i"${size ? ` style="width:${size}px;height:${size}px"` : ""}><use href="#${id}"/></svg>`;
const fmt = (n) => (n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1) + "k" : String(n));

/* ------------------------------------------------------------ テーマ */
const themeBtn = $("#theme");
function applyTheme(t) {
  if (t === "light") document.documentElement.dataset.theme = "light";
  else delete document.documentElement.dataset.theme;
  const light = t === "light";
  themeBtn.innerHTML = icon(light ? "i-moon" : "i-sun");
  themeBtn.setAttribute("aria-label", light ? "ダークに切り替え" : "ライトに切り替え");
  $('meta[name="theme-color"]').content = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim();
}
applyTheme(document.documentElement.dataset.theme);
themeBtn.addEventListener("click", () => {
  const next = document.documentElement.dataset.theme === "light" ? "dark" : "light";
  applyTheme(next);
  try {
    localStorage.setItem("dash-theme", next);
  } catch (e) {}
});

/* ------------------------------------------------------------ サイドバー（畳む・ドロワー・ツールチップ） */
const app = $("#app");
const collapseBtn = $("#collapse");
collapseBtn.addEventListener("click", () => {
  const c = app.dataset.collapsed !== "true";
  app.dataset.collapsed = String(c);
  collapseBtn.setAttribute("aria-expanded", String(!c));
  collapseBtn.setAttribute("aria-label", c ? "メニューを広げる" : "メニューを畳む");
});
const drawerBtn = $("#open-drawer");
function setDrawer(open) {
  app.dataset.drawer = String(open);
  drawerBtn.setAttribute("aria-expanded", String(open));
}
drawerBtn.addEventListener("click", () => setDrawer(true));
$("#scrim").addEventListener("click", () => setDrawer(false));
addEventListener("keydown", (e) => {
  if (e.key === "Escape") setDrawer(false);
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    $("#search").focus();
  }
});

// 畳んだレールでは、hover と focus でラベルを横に出す
const tip = $("#tip");
function showTip(el) {
  if (app.dataset.collapsed !== "true" || innerWidth <= 1024) return;
  const r = el.getBoundingClientRect();
  tip.textContent = $(".nav-label", el).textContent;
  tip.style.left = r.right + 10 + "px";
  tip.style.top = r.top + r.height / 2 - 14 + "px";
  tip.dataset.show = "true";
}
const hideTip = () => (tip.dataset.show = "false");
$$(".nav-item").forEach((el) => {
  el.addEventListener("mouseenter", () => showTip(el));
  el.addEventListener("focus", () => showTip(el));
  el.addEventListener("mouseleave", hideTip);
  el.addEventListener("blur", hideTip);
});

/* ------------------------------------------------------------ ページ切り替え */
const view = $("#view");
let current = null;

function go(name, { animate = true } = {}) {
  if (name === current) return setDrawer(false);
  const nav = $(`.nav-item[data-view="${name}"]`);
  $$(".nav-item").forEach((el) => el.removeAttribute("aria-current"));
  nav?.setAttribute("aria-current", "page");
  $("#crumb-parent").textContent = nav?.dataset.crumb ?? "ホーム";
  $("#crumb-current").textContent = $(".nav-label", nav)?.textContent ?? "";
  setDrawer(false);
  hideTip();
  current = name;
  try {
    history.replaceState(null, "", "#/" + name);
  } catch (e) {}

  const label = $(".nav-label", nav)?.textContent ?? "";
  const run = () => {
    view.classList.remove("leaving");
    if (animate && !reduceMotion) {
      view.classList.add("entering");
      setTimeout(() => view.classList.remove("entering"), 800);
    }
    show(name, label);
  };
  if (animate && !reduceMotion && view.childElementCount) {
    view.classList.add("leaving");
    setTimeout(run, 200); // --t-exit
  } else run();
}

/* ------------------------------------------------------------ 状態: 読み込み中・空・エラー
   流れ: 取得を始める → 200ms 待っても来なければスケルトン（完成形と同じ形）→ 出したら最低 400ms 見せる
   → 届いたら中身、空なら空の案内、失敗したら再試行。2回目からは手元の値ですぐ出す（何度も開く画面で待たせない） */
const cache = new Map();
const DEMO = new URLSearchParams(location.search).get("demo"); // ?demo=slow|empty|error で各状態を見られる
let failures = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, Math.max(0, ms)));

// 見本の取得。実際の fetch に替えるときも、Promise で同じ形のデータを返す
async function api(name) {
  await sleep(DEMO === "slow" ? 1600 : 450);
  if (DEMO === "error" && failures++ === 0) throw new Error("network");
  if (DEMO === "empty") return EMPTY;
  return DATA;
}
const EMPTY = {
  ...DATA,
  series: [],
  plans: [],
  saved: [],
  board: DATA.board.map((c) => ({ ...c, cards: [] })),
};
const isEmpty = (name, d) => (name === "overview" && !d.series.length) || (name === "funnel" && !d.saved.length);

async function withLoading(promise, onShow, onHide) {
  let shownAt = 0;
  const timer = setTimeout(() => {
    shownAt = performance.now();
    onShow();
  }, 200);
  try {
    return await promise;
  } finally {
    clearTimeout(timer);
    if (shownAt) {
      await sleep(400 - (performance.now() - shownAt));
      onHide();
    }
  }
}

function paint(name, label, d) {
  const tpl = $(`#view-${name}`) ?? $("#view-empty");
  view.replaceChildren(tpl.content.cloneNode(true));
  const t = $('[data-fill="title"]', view);
  if (t) t.textContent = label;
  if (d) MOUNT[name]?.(d);
  prepareHints(view);
}

// 見出しは残し、中身だけを状態の案内に替える
function paintState(kind, { title, body, action }) {
  const keep = $(".page-head", view);
  view.replaceChildren(keep);
  const icons = { empty: "i-layers", error: "i-bolt" };
  view.insertAdjacentHTML(
    "beforeend",
    `<section class="panel glass state enter" data-kind="${kind}"${kind === "error" ? ' role="alert"' : ""}>
      <span class="state-ic">${icon(icons[kind])}</span>
      <h2 class="state-title">${title}</h2>
      <p class="state-body">${body}</p>
      ${action ?? ""}
    </section>`,
  );
}

async function show(name, label) {
  if (!MOUNT[name]) return paint(name, label);
  if (cache.has(name) && !isEmpty(name, cache.get(name))) return paint(name, label, cache.get(name));

  paint(name, label); // 見出しだけ先に出す
  const token = Symbol();
  show.token = token;
  try {
    const d = await withLoading(
      api(name),
      () => {
        if (show.token !== token) return;
        paint(name, label, DATA); // 形の見本を灰色で覆う
        view.classList.add("is-loading");
        view.setAttribute("aria-busy", "true");
      },
      () => {
        view.classList.remove("is-loading", "entering");
        view.removeAttribute("aria-busy");
      },
    );
    if (show.token !== token) return; // 待っている間に別の画面へ移った
    cache.set(name, d);
    if (!isEmpty(name, d)) return paint(name, label, d);
    paint(name, label);
    paintState("empty", {
        title: "まだデータがありません",
        body: "最初のデータが届くと、ここに数字とグラフが出ます。",
        action: `<button class="btn btn-primary" data-go="integrations">${icon("i-plug")}データをつなぐ</button>`,
      });
  } catch (e) {
    if (show.token !== token) return;
    view.classList.remove("is-loading");
    view.removeAttribute("aria-busy");
    paintState("error", {
      title: "読み込めませんでした",
      body: "通信が切れたか、サーバーが応答していません。もう一度読み込むと続きから表示します。",
      action: `<button class="btn" data-retry>${icon("i-pulse")}もう一度読み込む</button>`,
    });
  }
}
view.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-retry]");
  if (!b) return;
  b.setAttribute("aria-busy", "true");
  b.disabled = true;
  await sleep(300);
  show(current, $("#crumb-current").textContent);
});

/* ------------------------------------------------------------ 書き出し: 押下 → 処理中 → toast */
function toast(html) {
  const el = document.createElement("div");
  el.className = "toast";
  el.setAttribute("role", "status");
  el.innerHTML = html;
  $("#toasts").append(el);
  setTimeout(() => {
    el.classList.add("out");
    setTimeout(() => el.remove(), 260);
  }, 6000); // 「元に戻す」を押せるよう少し長め
  return el;
}
view.addEventListener("click", async (e) => {
  const b = e.target.closest('[data-action="export"]');
  if (!b || b.getAttribute("aria-busy") === "true") return;
  await withLoading(
    sleep(700), // 実装ではファイルを作る処理
    () => {
      b.setAttribute("aria-busy", "true");
      b.disabled = true;
    },
    () => {
      b.removeAttribute("aria-busy");
      b.disabled = false;
    },
  );
  toast(`<svg class="i ok"><use href="#i-check"/></svg>CSV を書き出しました`);
});

$("#nav").addEventListener("click", (e) => {
  const b = e.target.closest(".nav-item");
  if (b) go(b.dataset.view);
});
view.addEventListener("click", (e) => {
  const b = e.target.closest("[data-go]");
  if (b) go(b.dataset.go);
});

/* ------------------------------------------------------------ 各ページの中身 */
const MOUNT = {
  overview(d) {
    drawArea(d, { animate: true });
    $("#area-legend").innerHTML = d.series
      .map((s) => `<span class="chip"><span class="dot" style="--c:${s.color}"></span>${s.name} <b class="num">${s.total}</b></span>`)
      .join("");
    $("#plan-rows").innerHTML = d.plans
      .map(
        (p) => `<div class="row">
          <span class="row-name"><span class="dot" style="--c:${p.color}"></span>${p.name}</span>
          <span class="muted num">${p.count}</span><b class="num" style="font-weight:500">${p.value}</b>
          <span class="meter"><i style="--c:${p.color};--v:0"></i></span></div>`,
      )
      .join("");
    // 0 から伸ばす（transition で動く）
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        $$("#plan-rows .meter > i").forEach((el, i) => el.style.setProperty("--v", d.plans[i].share / 0.4));
        $("#ring .val").style.strokeDashoffset = 100 - 10;
      }),
    );
    // 区切りボタンは押した見た目だけ（中身の差し替えは使う側で）
    $("#mrr-seg").addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      $$("#mrr-seg button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    });
  },

  funnel(d) {
    let active = 0;
    let ch = d.channels[0];
    const renderSaved = () =>
      ($("#saved").innerHTML = d.saved
        .map(
          (f, i) => `<button class="saved-item" aria-pressed="${i === active}" data-i="${i}">
            <span class="stat-row"><b style="font-weight:500">${f.name}</b><b class="num" style="font-weight:600">${f.rate}</b></span>
            <span class="stat-row"><span class="muted">${f.meta}</span><span class="delta num">${f.delta}</span></span>
            <span class="mini-bars">${f.bars.map((h) => `<i style="--h:${h}"></i>`).join("")}</span></button>`,
        )
        .join(""));
    renderSaved();
    $("#saved").addEventListener("click", (e) => {
      const b = e.target.closest(".saved-item");
      if (!b) return;
      active = +b.dataset.i;
      renderSaved();
      $("#funnel-title").textContent = d.saved[active].name;
    });

    $("#channels").innerHTML = d.channels
      .map(
        (c, i) =>
          `<button class="chip" aria-pressed="${i === 0}" data-k="${c.key}">${i ? `<span class="dot" style="--c:${c.color}"></span>` : ""}${c.name}</button>`,
      )
      .join("");

    const f = $("#funnel");
    f.innerHTML = d.steps
      .map(
        (s, i) => `<div class="f-col">
          <div class="f-head">${i + 1}. ${s}<span class="metric-sm num" data-n></span><span data-p></span></div>
          <button class="f-track" aria-pressed="${i === 1}" aria-label="${s}の詳細">
            <span class="f-bar" style="--v:0"></span><span class="f-prev" style="--v:0"></span>
          </button>
          ${i < d.steps.length - 1 ? `<span class="f-rate num" data-r></span>` : ""}
        </div>`,
      )
      .join("");

    const update = () => {
      const v = ch.values;
      f.dataset.tone = ch.tone;
      $$(".f-col", f).forEach((col, i) => {
        const share = v[i] / v[0];
        $("[data-n]", col).textContent = fmt(v[i]);
        $("[data-p]", col).textContent = `最初の ${(share * 100).toFixed(share < 0.1 ? 1 : 0)}%`;
        // 段が小さくなりすぎないよう、見た目の高さは最低 3%
        $(".f-bar", col).style.setProperty("--v", Math.max(share, 0.03));
        $(".f-prev", col).style.setProperty("--v", Math.min(1, Math.max(share * 1.08, 0.04)));
        const r = $("[data-r]", col);
        if (r) r.textContent = ((v[i + 1] / v[i]) * 100).toFixed(1) + "%";
      });
      $("#overall").textContent = ((v[v.length - 1] / v[0]) * 100).toFixed(2) + "%";
    };
    requestAnimationFrame(() => requestAnimationFrame(update));

    $("#channels").addEventListener("click", (e) => {
      const b = e.target.closest(".chip");
      if (!b) return;
      $$("#channels .chip").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      ch = d.channels.find((c) => c.key === b.dataset.k);
      update();
    });
    f.addEventListener("click", (e) => {
      const b = e.target.closest(".f-track");
      if (!b) return;
      $$(".f-track", f).forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    });
    $("#compare").addEventListener("change", (e) => (f.dataset.compare = String(e.target.checked)));
  },

  board(d) {
    d.board.forEach((col, ci) => col.cards.forEach((c, i) => (c.id ??= `c${ci}-${i}`)));
    const prog = (label, v, color) =>
      `<div class="prog"><span>${label}</span><span class="meter"><i style="--c:${color};--v:${v}"></i></span><b class="num">${Math.round(v * 100)}%</b></div>`;
    $("#board").innerHTML = d.board
      .map(
        (col, ci) => `<section class="col glass enter" style="--i:${ci + 1}" aria-label="${col.name}" data-col="${ci}">
          <div class="col-head"><span class="ic">${icon(col.icon, 16)}</span>${col.name}<span class="count">${col.cards.length}</span></div>
          <p class="col-empty"${col.cards.length ? " hidden" : ""}>まだありません。ここにカードを置けます</p>
          ${col.cards
            .map(
              (c) => `<article class="card" data-id="${c.id}" tabindex="0" aria-roledescription="動かせるカード" aria-pressed="false" aria-describedby="drag-help">
                <div class="card-kind">${icon(c.kindIcon, 15)}${c.kind}<button class="icon-btn" aria-label="${c.title}の操作">${icon("i-dots")}</button></div>
                <h3 class="card-title">${c.title}</h3>
                <div class="muted">${c.meta}</div>
                ${c.date ? `<div class="card-kind">${icon("i-calendar", 15)}${c.date}</div>` : ""}
                ${c.open != null ? prog("開封", c.open, "var(--s2)") + prog("クリック", c.click, "var(--s1)") : ""}
                <div class="card-foot"><span style="display:flex;align-items:center;gap:8px"><span class="avatar">${c.who}</span>${c.value ? `<b class="num" style="color:var(--ok);font-weight:500">${c.value}</b>` : ""}</span><span>${c.action}</span></div>
              </article>`,
            )
            .join("")}
        </section>`,
      )
      .join("");
    enableBoardDrag(d);
  },
};

/* ------------------------------------------------------------ ボード: カードを Drag で動かす
   ボード型の画面は、カードを列の間・列の中で動かせること（design.md §5）。3つの手段で同じ結果になる:
   - マウス: 押して 6px 動かすと持ち上がる
   - タッチ: 250ms 長押しで持ち上がる（すぐ指を動かしたらスクロールとして扱う）
   - キーボード: カードにフォーカスして Space / Enter で持つ → 矢印で移動 → Space / Enter で置く、Esc で元に戻す
   置いたら先に画面を変え、toast に「元に戻す」を出す（結果が予想できる操作は先に変える、§5） */
const live = document.createElement("div");
live.className = "sr-only";
live.setAttribute("aria-live", "assertive");
document.body.append(live);
const say = (t) => (live.textContent = t);

// ページ全体に1回だけ付ける: 持ち上げ中はタッチのスクロールを止め、Esc で取り消す
const boardDrag = { active: () => false, cancel: () => {} };
addEventListener(
  "touchmove",
  (e) => {
    if (boardDrag.active()) e.preventDefault();
  },
  { passive: false },
);
addEventListener("keydown", (e) => {
  if (e.key === "Escape" && boardDrag.active()) boardDrag.cancel();
});

function enableBoardDrag(d) {
  const board = $("#board");
  if (!board) return;
  const cols = () => $$(".col", board);
  const colName = (col) => d.board[+col.dataset.col].name;
  const cardsIn = (col) => $$(".card", col);

  // DOM の並びを正としてデータを合わせ、件数と「まだありません」を直す
  function sync() {
    const byId = new Map(d.board.flatMap((c) => c.cards).map((c) => [c.id, c]));
    cols().forEach((col) => {
      const list = cardsIn(col).map((el) => byId.get(el.dataset.id));
      d.board[+col.dataset.col].cards = list;
      $(".col-head .count", col).textContent = list.length;
      $(".col-empty", col).hidden = list.length > 0;
    });
  }
  const where = (card) => {
    const col = card.closest(".col");
    return { col, index: cardsIn(col).indexOf(card) };
  };
  function placeAt(card, col, index) {
    const list = cardsIn(col).filter((c) => c !== card);
    const before = list[index];
    if (before) col.insertBefore(card, before);
    else col.append(card);
  }

  // FLIP: 並びが変わったカードを、元の位置から滑らせる（画面の中の移動なので ease-in-out）
  function flip(mutate) {
    const els = $$(".card", board);
    const first = new Map(els.map((el) => [el, el.getBoundingClientRect()]));
    mutate();
    if (reduceMotion) return;
    els.forEach((el) => {
      const a = first.get(el);
      const b = el.getBoundingClientRect();
      const dx = a.left - b.left;
      const dy = a.top - b.top;
      if (!dx && !dy) return;
      el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], {
        duration: 200,
        easing: "cubic-bezier(0.77, 0, 0.175, 1)",
      });
    });
  }

  function committed(card, from) {
    const to = where(card);
    if (to.col === from.col && to.index === from.index) return;
    sync();
    const title = $(".card-title", card).textContent;
    const t = toast(
      `<svg class="i ok"><use href="#i-check"/></svg><span>「${title}」を${colName(to.col)}に移しました</span><button class="btn" data-undo>元に戻す</button>`,
    );
    $("[data-undo]", t).addEventListener("click", () => {
      flip(() => placeAt(card, from.col, from.index));
      sync();
      $("[data-undo]", t).disabled = true;
      t.classList.add("out");
      card.focus({ preventScroll: true });
      say(`「${title}」を${colName(from.col)}に戻しました`);
    });
  }

  /* ---- ポインター（マウス・タッチ・ペン） */
  let drag = null;

  board.addEventListener("pointerdown", (e) => {
    const card = e.target.closest(".card");
    if (!card || e.button !== 0 || e.target.closest("button, a, input")) return;
    const start = { x: e.clientX, y: e.clientY };
    const pending = { card, start, pointerId: e.pointerId, type: e.pointerType };
    if (e.pointerType === "touch") {
      pending.timer = setTimeout(() => begin(pending, start), 250);
    }
    const move = (ev) => {
      if (ev.pointerId !== pending.pointerId) return;
      const dist = Math.hypot(ev.clientX - start.x, ev.clientY - start.y);
      if (!drag) {
        if (pending.type === "touch") {
          if (dist > 8) cleanup(); // 長押しの前に動いた = スクロール
          return;
        }
        if (dist > 6) begin(pending, { x: ev.clientX, y: ev.clientY });
        else return;
      }
      follow(ev.clientX, ev.clientY);
    };
    const up = (ev) => {
      if (ev.pointerId !== pending.pointerId) return;
      if (drag) drop(ev.type === "pointercancel");
      cleanup();
    };
    const cleanup = () => {
      clearTimeout(pending.timer);
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", up);
      removeEventListener("pointercancel", up);
    };
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
    addEventListener("pointercancel", up);
  });

  function begin(p, at) {
    const card = p.card;
    const r = card.getBoundingClientRect();
    const ghost = card.cloneNode(true);
    ghost.classList.add("card-ghost");
    ghost.setAttribute("aria-hidden", "true");
    ghost.removeAttribute("tabindex");
    ghost.style.width = r.width + "px";
    ghost.style.height = r.height + "px";
    document.body.append(ghost);
    card.classList.add("card-placeholder");
    board.classList.add("is-dragging");
    drag = { card, ghost, from: where(card), offset: { x: at.x - r.left, y: at.y - r.top }, x: at.x, y: at.y };
    navigator.vibrate?.(10); // 持ち上げた瞬間だけ（対応端末のみ）
    follow(at.x, at.y);
    autoScroll();
  }

  function follow(x, y) {
    drag.x = x;
    drag.y = y;
    drag.ghost.style.translate = `${x - drag.offset.x}px ${y - drag.offset.y}px`;
    // 指の下の列と、入れる位置（カードの中心より上か下か）を決める
    // 列の下の空いた所でも、その列の幅の中なら置ける（短い列にも入れやすく）
    const el = document.elementFromPoint(x, y);
    const col =
      el?.closest(".col") ??
      cols().find((c) => {
        const r = c.getBoundingClientRect();
        return x >= r.left && x <= r.right && y >= r.top;
      });
    cols().forEach((c) => c.classList.toggle("drop-target", c === col));
    if (!col) return;
    const others = cardsIn(col).filter((c) => c !== drag.card);
    let index = others.findIndex((c) => {
      const r = c.getBoundingClientRect();
      return y < r.top + r.height / 2;
    });
    if (index < 0) index = others.length;
    const now = where(drag.card);
    if (now.col !== col || now.index !== index) flip(() => placeAt(drag.card, col, index));
  }

  // 画面の上下 64px に指が来たら、その方向へ流す（スマホでは列が縦に並ぶため）
  function autoScroll() {
    if (!drag) return;
    const edge = 64;
    const vy = drag.y < edge ? -(edge - drag.y) / 4 : drag.y > innerHeight - edge ? (drag.y - (innerHeight - edge)) / 4 : 0;
    if (vy) {
      scrollBy(0, vy);
      follow(drag.x, drag.y);
    }
    requestAnimationFrame(autoScroll);
  }

  function drop(cancel) {
    const { card, ghost, from } = drag;
    if (cancel) placeAt(card, from.col, from.index);
    const r = card.getBoundingClientRect();
    const settle = () => {
      ghost.remove();
      card.classList.remove("card-placeholder");
      board.classList.remove("is-dragging");
      cols().forEach((c) => c.classList.remove("drop-target"));
    };
    // 指を離したら置き場所へ吸い付く（ease-out、200ms）
    if (reduceMotion) settle();
    else
      ghost
        .animate([{ translate: ghost.style.translate }, { translate: `${r.left}px ${r.top}px` }], {
          duration: 200,
          easing: "cubic-bezier(0.23, 1, 0.32, 1)",
        })
        .finished.then(settle);
    drag = null;
    if (!cancel) committed(card, from);
  }

  boardDrag.cancel = () => drag && drop(true);
  boardDrag.active = () => !!drag;

  /* ---- キーボード */
  let held = null;
  let moving = false; // 並べ替えで一瞬フォーカスが外れても、置いたことにしない
  board.addEventListener("keydown", (e) => {
    const card = e.target.closest(".card");
    if (!card || e.target !== card) return;
    const title = $(".card-title", card).textContent;

    if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      if (!held) {
        held = { card, from: where(card) };
        card.classList.add("card-held");
        card.setAttribute("aria-pressed", "true");
        say(`「${title}」を持ち上げました。矢印キーで動かし、Space で置きます。Esc で元に戻します。`);
      } else {
        const from = held.from;
        release();
        say(`「${title}」を${colName(where(card).col)}の ${where(card).index + 1} 番目に置きました`);
        committed(card, from);
      }
      return;
    }
    if (e.key === "Escape" && held) {
      e.preventDefault();
      moving = true;
      flip(() => placeAt(card, held.from.col, held.from.index));
      release();
      card.focus();
      moving = false;
      say(`「${title}」を元の場所に戻しました`);
      return;
    }
    if (!held || !e.key.startsWith("Arrow")) return;
    e.preventDefault();
    const { col, index } = where(card);
    const list = cols();
    const ci = list.indexOf(col);
    let target = col;
    let ti = index;
    if (e.key === "ArrowLeft" && ci > 0) (target = list[ci - 1]), (ti = Math.min(index, cardsIn(target).length));
    if (e.key === "ArrowRight" && ci < list.length - 1) (target = list[ci + 1]), (ti = Math.min(index, cardsIn(target).length));
    if (e.key === "ArrowUp") ti = Math.max(0, index - 1);
    if (e.key === "ArrowDown") ti = Math.min(cardsIn(col).length - 1, index + 1);
    moving = true;
    flip(() => placeAt(card, target, ti));
    card.focus();
    moving = false;
    say(`${colName(target)}、${where(card).index + 1} 番目`);
  });
  function release() {
    held.card.classList.remove("card-held");
    held.card.setAttribute("aria-pressed", "false");
    held = null;
  }
  board.addEventListener("focusout", (e) => {
    if (!moving && held && e.target === held.card && !board.contains(e.relatedTarget)) {
      // フォーカスが外れたら置いたことにしない
      placeAt(held.card, held.from.col, held.from.index);
      release();
    }
  });
}

/* ------------------------------------------------------------ 説明（data-hint）
   補足の説明はマーク（i ? !）を置かず、対象そのものに付ける（design.md §8）。
   マウスは hover して 400ms、キーボードは focus、タッチは長押し 450ms（ボタンでないラベルはタップでも）。
   使い方: 要素に data-hint="説明" を付けるだけ。読み上げ用の文字と tabindex はここで足す */
const hint = $("#hint");
let hintFor = null;
let hintTimer = 0;
let hintSeq = 0;
function prepareHints(root = document) {
  $$("[data-hint]", root).forEach((el) => {
    if (el.dataset.hintReady) return;
    el.dataset.hintReady = "1";
    if (!el.matches("button, a, input, [tabindex]")) el.tabIndex = 0;
    const sr = document.createElement("span");
    sr.className = "sr-only";
    sr.id = `hint-text-${++hintSeq}`;
    sr.textContent = el.dataset.hint;
    el.after(sr);
    el.setAttribute("aria-describedby", sr.id);
  });
}
function showHint(el) {
  hintFor = el;
  hint.textContent = el.dataset.hint;
  hint.dataset.show = "true";
  const r = el.getBoundingClientRect();
  const w = hint.offsetWidth;
  const h = hint.offsetHeight;
  const left = Math.min(Math.max(8, r.left + r.width / 2 - w / 2), innerWidth - w - 8);
  const below = r.bottom + 8 + h < innerHeight;
  hint.style.left = left + "px";
  hint.style.top = (below ? r.bottom + 8 : r.top - h - 8) + "px";
  hint.style.transformOrigin = below ? "top center" : "bottom center";
}
function hideHint() {
  clearTimeout(hintTimer);
  hintFor = null;
  hint.dataset.show = "false";
}
addEventListener("pointerover", (e) => {
  if (e.pointerType !== "mouse") return;
  const el = e.target.closest("[data-hint]");
  if (!el || el === hintFor) return;
  clearTimeout(hintTimer);
  hintTimer = setTimeout(() => showHint(el), hintFor ? 0 : 400); // 1つ出ていれば次はすぐ
});
addEventListener("pointerout", (e) => {
  if (e.pointerType !== "mouse") return;
  const el = e.target.closest("[data-hint]");
  if (el && !el.contains(e.relatedTarget)) hideHint();
});
addEventListener("focusin", (e) => {
  const el = e.target.closest?.("[data-hint]");
  if (el && e.target.matches(":focus-visible")) showHint(el);
});
addEventListener("focusout", (e) => {
  if (e.target.closest?.("[data-hint]") === hintFor) hideHint();
});
let pressTimer = 0;
let pressShown = false;
addEventListener("pointerdown", (e) => {
  if (e.pointerType === "mouse") return;
  const el = e.target.closest("[data-hint]");
  if (!el) return hideHint();
  pressShown = false;
  pressTimer = setTimeout(() => {
    pressShown = true;
    showHint(el);
  }, 450);
});
addEventListener("pointerup", (e) => {
  if (e.pointerType === "mouse") return;
  clearTimeout(pressTimer);
  const el = e.target.closest("[data-hint]");
  // ボタンでないラベルは、短いタップでも出す（もう一度で閉じる）
  if (el && !pressShown && !el.closest("button, a")) el === hintFor ? hideHint() : showHint(el);
});
addEventListener("pointercancel", () => clearTimeout(pressTimer));
addEventListener("scroll", hideHint, { passive: true });
addEventListener("keydown", (e) => e.key === "Escape" && hideHint());

/* ------------------------------------------------------------ 面グラフ（SVG、依存なし） */
// viewBox を実際の幅に合わせて、目盛りの文字を常に 13px で出す（縮めると読めない）
let chartData = null;
function drawArea(d = chartData, { animate = false } = {}) {
  const box = $("#area-chart");
  if (!box || !d) return;
  chartData = d;
  chartObserver.observe(box);
  const W = Math.max(300, Math.round(box.clientWidth)), H = W < 560 ? 200 : 280, L = 44, B = 26, T = 8;
  const narrow = W < 560;
  const n = d.months.length;
  const stacked = d.months.map((_, i) => {
    let acc = 0;
    return d.series.map((s) => (acc += s.values[i]));
  });
  const max = Math.ceil(Math.max(...stacked.map((r) => r[r.length - 1])) / 10) * 10;
  const x = (i) => L + (i * (W - L)) / (n - 1);
  const y = (v) => T + (H - T - B) * (1 - v / max);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * max);

  let paths = "";
  d.series.forEach((s, si) => {
    const top = stacked.map((r, i) => `${x(i)},${y(r[si])}`);
    const base = stacked.map((r, i) => `${x(i)},${y(si ? r[si - 1] : 0)}`).reverse();
    paths += `<polygon class="area" fill="${s.color}" points="${top.join(" ")} ${base.join(" ")}"/>`;
    paths += `<polyline class="edge" stroke="${s.color}" points="${top.join(" ")}"/>`;
  });

  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="12か月の月間売上（プラン別に積み上げ）">
    ${ticks.map((t) => `<line class="grid-line" x1="${L}" x2="${W}" y1="${y(t)}" y2="${y(t)}"/><text class="axis" x="0" y="${y(t) + 4}">¥${t / 10}M</text>`).join("")}
    <g${animate && !reduceMotion ? ' class="reveal"' : ""}>${paths}</g>
    ${d.months.map((m, i) => (narrow && i % 2 ? "" : `<text class="axis" x="${x(i)}" y="${H - 4}" text-anchor="${i === n - 1 ? "end" : "middle"}">${m}</text>`)).join("")}
  </svg>`;
}

// サイドバーの開閉や画面幅で枠が変わったら描き直す
let resizeTimer;
const chartObserver = new ResizeObserver(() => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => current === "overview" && drawArea(), 120); // 描き直しでは動かさない
});

/* ------------------------------------------------------------ 開始 */
const start = location.hash.replace(/^#\/?/, "");
go($(`.nav-item[data-view="${start}"]`) ? start : "overview");
