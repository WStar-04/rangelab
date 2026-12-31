
// ===== Full hand (#12): play a whole hand, from before the flop to the river, against perfect play =====
// Before the flop you get any two cards; the decisions there use the preflop solve (RFI_FREQ, VS_FREQ) and the
// opponent answers by sampling the same charts. A line that reaches a solved flop goes on: flop and turn
// strategies are precomputed (solver/fullhand/pack.py -> fh/<SPOT>/<board>.json.gz, listed in fh/index.json);
// the river is solved live in a Web Worker (river/worker.js) from the ranges the flop and turn play left.
// The hand moves on by itself after each of your decisions; every decision is graded and explained at the end.
// var, not const/let: ui.js runs first and may ask for a hand before this part of the script has run
var FH = { index: null, cache: new Map(), worker: null, wid: 0, failed: "" };
var hand = null;
const cardStr = c => RANKS[c >> 2] + "shdc"[c & 3];
const handKey = c => { const [a, b] = comboCards(c); return a < b ? a + "," + b : b + "," + a; };
const RIVER_SIZES = [0.66], RIVER_ITERS = 150;
const STREET_NAME = { pre: "Preflop", flop: "Flop", turn: "Turn", river: "River" };
// what the seat label under a player shows; the keys stay English because the code tests them (/Raised|bet/, "Folded")
const ACT_HE = { Folded: "fold", Limped: "limp", Raised: "raise", Called: "call", Checked: "check", "3-bet": "3-bet", "4-bet": "4-bet", "5-bet": "5-bet" };
// a row of cards always reads left to right
const cardsLtr = (list, sep = "") => `<span dir="ltr">${list.map(cardInline).join(sep)}</span>`;

// random numbers for dealing and for the opponent's choices; today's hand uses a fixed seed, so everyone
// who makes the same plays gets the same hand
let handRng = Math.random;
const hr = () => handRng();
function seededRng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function fhInit() {
  fetch("fh/index.json").then(r => (r.ok ? r.json() : null)).then(ix => {
    if (!Array.isArray(ix) || !ix.length) throw new Error("no index");
    FH.index = ix;
    renderOffline();                                   // the "Play offline" list on the Progress tab gains the full-hand packs
    const spots = [...new Set(ix.map(x => x.s))].filter(s => !/_LR?$/.test(s));   // limped pots ride along with SB vs BB
    S.handSpots = (S.handSpots || []).filter(s => spots.includes(s));
    if (!S.handSpots.length) S.handSpots = spots.slice();
    if (document.querySelector('.view[data-view="train"]').classList.contains("picking")) renderPicker();
    if (S.mode === "hand" && !(spot && spot.daily)) { renderTop(); nextSpot(); }
  }).catch(() => {
    FH.failed = "完整手牌暂不可用。";
    if (S.mode === "hand") { S.mode = HAS_POST ? "post" : "rfi"; S.drill = ""; save(); showPicker(); }
  });
}

// the full-hand flops in the phone's data cache ("BTN_BB/Ks7h2d"), or null without caches
async function fhSaved() {
  try {
    if (!window.caches) return null;
    const c = await caches.open("rangelab-data"), out = new Set();
    for (const r of await c.keys()) { const m = /\/fh\/([^/]+)\/([^/]+)\.json\.gz$/.exec(r.url); if (m) out.add(m[1] + "/" + m[2]); }
    return out;
  } catch (e) { return null; }
}
// Full hands work offline: while online, keep a few flops of each spot on the phone (about 0.4 MB each), so a
// stage of 10 hands can be played with no connection. Once, quietly, after the first full hand starts.
let fhWarmed = false;
async function fhWarm() {
  if (fhWarmed || !window.caches || navigator.onLine === false || !FH.index || !/^http/.test(location.protocol)) return;
  fhWarmed = true;
  try {
    const saved = await fhSaved() || new Set(), c = await caches.open("rangelab-data");
    for (const sp of [...new Set(FH.index.map(x => x.s))]) {
      const list = FH.index.filter(x => x.s === sp), have = list.filter(x => saved.has(sp + "/" + x.b)).length;
      for (const x of list.filter(x => !saved.has(sp + "/" + x.b)).slice(0, Math.max(0, FH_WARM - have))) {
        const u = `fh/${x.s}/${x.b}.json.gz`, r = await fetch(u);
        if (r.ok) await c.put(new URL(u, location.href).href, r);
      }
    }
  } catch (e) {}
}
const FH_WARM = 4;
async function fhLoad(s, b) {
  const key = s + "/" + b;
  if (FH.cache.has(key)) return FH.cache.get(key);
  const r = await fetch(`fh/${s}/${b}.json.gz`);
  if (!r.ok) throw new Error("HTTP " + r.status);
  const buf = new Uint8Array(await r.arrayBuffer());
  // stored gzipped; a server may already have unpacked it (Content-Encoding), so check the gzip magic bytes
  const text = buf[0] === 0x1f && buf[1] === 0x8b
    ? await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))).text()
    : new TextDecoder().decode(buf);
  const raw = JSON.parse(text), lists = raw.H.map(h => h.match(/..../g));
  const node = n => {
    const hands = lists[n.h], k = n.a.length, s = {}, e = n.e ? {} : null;
    hands.forEach((c, j) => {
      s[c] = n.s.slice(j * k, j * k + k);
      if (e) { const l = n.e.slice(j * k, j * k + k); e[c] = l[0] < 0 ? null : l.map(x => -x / 100); }
    });
    return { a: n.a, p: n.p, s, e };
  };
  const f = { b: raw.b, spot: raw.spot, pot: raw.pot, stack: raw.stack, R: raw.R, exploit: raw.exploit, n: {} };
  for (const p in raw.n) f.n[p] = node(raw.n[p]);
  f.turn = (line, card, path) => { const n = ((raw.t[line] || {})[card] || {})[path]; return n ? node(n) : null; };
  FH.cache.set(key, f);
  if (FH.cache.size > 4) FH.cache.delete(FH.cache.keys().next().value);
  return f;
}

// ---- before the flop ----
// Each line: who opens, the preflop chart ids along the way, and the solved flop spot each ending leads to.
const PRE_LINES = {
  BTN: { opener: "BTN", open: "BB_vs_BTN", re: "BTN_vs_BB_3B", re4: "BB_vs_BTN_4B", flat: "BTN_BB", three: "BTN_BB_3B" },
  CO:  { opener: "CO",  open: "BB_vs_CO",  re: "CO_vs_BB_3B",  re4: "BB_vs_CO_4B",  flat: "CO_BB",  three: "" },
  SB:  { opener: "SB",  open: "BB_vs_SB",  re: "SB_vs_BB_3B",  re4: "BB_vs_SB_4B",  flat: "SB_BB",  three: "",
         limp: "SB_BB_L", limpR: "SB_BB_LR" },   // the Small Blind limps; the Big Blind checks (L) or raises and is called (LR)
};
const lineOfSpot = s => Object.keys(PRE_LINES).find(k => [PRE_LINES[k].flat, PRE_LINES[k].three, PRE_LINES[k].limp, PRE_LINES[k].limpR].includes(s));
const hasFlops = s => !!s && FH.index.some(x => x.s === s);
const openTo = pos => (PRE_SOLVED && PRE_DATA.rfi[pos] && PRE_DATA.rfi[pos].open) || (pos === "SB" ? 3 : 2.5);
// how often perfect play takes each action with a hand: [raise, limp, fold] when opening, [raise, call, fold] otherwise
const openFreq = (pos, k) => RFI_FREQ[pos] ? RFI_FREQ[pos][k] : ({ R: [100, 0, 0], M: [50, 0, 50], F: [0, 0, 100] })[actionOf(pos, k)];
// after the Small Blind's limp (PREFLOP.limp, solver/preflop/to_app.py): BB [raise, check, 0],
// SB_vs_R the limper facing a raise and BB_vs_RR the Big Blind facing the re-raise, both [raise, call, fold]
const LIMP = () => (PRE_SOLVED && PRE_DATA.limp && PRE_DATA.limp.BB && PRE_DATA.limp.SB_vs_R) ? PRE_DATA.limp : null;
const limpFreq = (t, k) => (LIMP() && LIMP()[t] && LIMP()[t].hands[k]) || (t === "BB" ? [0, 100, 0] : [0, 0, 100]);
const limpTo = t => LIMP()[t].raiseTo;
function vsFreq(id, k) {
  if (!VS[id]) return null;
  if (VS_FREQ[id] && VS_FREQ[id][k]) return VS_FREQ[id][k];
  const a = vsAction(id, k);
  return ["3", "C", "F"].map(x => a.includes(x) ? Math.round(100 / a.length) : 0);
}
// the opponent's answer: pick an action in proportion to how much of its range takes it
function rangeAction(weight, freq) {
  const s = [0, 0, 0];
  for (const k of ALL_KEYS) { const w = combosOf(k) * weight(k); if (!w) continue; const f = freq(k); if (f) f.forEach((x, i) => s[i] += w * x); }
  const tot = s[0] + s[1] + s[2];
  if (!tot) return 2;
  let x = hr() * tot, i = 0;
  while (i < 2 && (x -= s[i]) > 0) i++;
  return i;
}

function handLoading(text) {
  $("#table").innerHTML = `<div class="oval"></div>`;
  $("#situation").textContent = text;
  $("#actionsWrap").hidden = true; $("#result").hidden = true; $("#tip").hidden = true; $("#reviewTag").hidden = true;
}
function handNew(opts = {}) {
  const daily = !!opts.daily;
  spot = { hand: true, daily }; answered = false; hand = null;
  if (!FH || !FH.index) { handLoading((FH && FH.failed) || "正在加载完整手牌…"); renderTop(); return; }
  handRng = daily ? seededRng(+dayStr().replace(/-/g, "") * 31 + 7) : Math.random;
  const spots = daily ? [...new Set(FH.index.map(x => x.s))] : S.handSpots;
  const lines = [...new Set(spots.map(lineOfSpot).filter(Boolean))].filter(k => hasFlops(PRE_LINES[k].flat) || hasFlops(PRE_LINES[k].three));
  const lk = lines.length ? lines[Math.floor(hr() * lines.length)] : "BTN", L = PRE_LINES[lk];
  const heroSeat = hr() < 0.5 ? L.opener : "BB", vilSeat = heroSeat === "BB" ? L.opener : "BB";
  const hc = []; while (hc.length < 2) { const c = Math.floor(hr() * 52); if (!hc.includes(c)) hc.push(c); }
  hand = { pre: true, daily, L, heroSeat, vilSeat, hc, key: comboKey(cardStr(hc[0]) + cardStr(hc[1])), used: new Set(hc),
    pc: { SB: 0.5, BB: 1 }, acted: {}, preLog: [], story: [], decisions: [], over: false, finished: false, mark: "" };
  spot = { hand: true, daily, key: hand.key, pos: heroSeat };
  const hi = SEATS.indexOf(heroSeat), oi = SEATS.indexOf(L.opener);
  SEATS.forEach((s, i) => { if (i < oi) hand.acted[s] = "Folded"; });
  if (heroSeat === L.opener) {
    hand.stage = "open";
    hand.preLog.push(hi === 0 ? `你在 ${seatWord(heroSeat)} 第一个行动。` : `前面全 fold，轮到你在 ${seatWord(heroSeat)} 行动。`);
  } else if (L.limp && LIMP() && hasFlops(L.limp) && rangeAction(() => 1, k => { const f = openFreq(L.opener, k); return [f[0], f[1], 0]; }) === 1) {
    hand.pc[L.opener] = 1; hand.acted[L.opener] = "Limped";
    hand.stage = "vsLimp";
    hand.preLog.push(`你在 BB。${seatWord(L.opener)} limp（call 1bb）。`);
  } else {
    hand.pc[L.opener] = openTo(L.opener); hand.acted[L.opener] = "Raised";
    SEATS.forEach((s, i) => { if (i > oi && s !== "BB") hand.acted[s] = "Folded"; });
    hand.stage = "vsOpen";
    hand.preLog.push(`你在 BB。${seatWord(L.opener)} open 到 ${openTo(L.opener)}bb${L.opener === "SB" ? "" : "，其余玩家全 fold"}。`);
  }
  renderTop();
  preShow();
}
// the choices at the current preflop stage: [{ id, name, sub, color, f }] with f = how often perfect play does it
function preOptions() {
  const h = hand, L = h.L, k = h.key, opn = openTo(L.opener);
  if (h.stage === "open") {
    const f = openFreq(h.heroSeat, k);
    return [{ id: "F", name: "fold", color: "--fold", f: f[2] }]
      .concat(limpsFrom(h.heroSeat) ? [{ id: "L", name: "limp", sub: "1bb", color: "--call", f: f[1] }] : [])
      .concat([{ id: "R", name: "raise", sub: `到 ${opn}bb`, color: "--raise", f: f[0] }]);
  }
  if (h.stage === "vsLimp") {
    const f = limpFreq("BB", k);
    return [{ id: "K", name: "check", sub: "看 flop", color: "--call", f: f[1] }, { id: "3", name: "raise", sub: `到 ${limpTo("BB")}bb`, color: "--raise", f: f[0] }];
  }
  if (h.stage === "limpR" || h.stage === "limpRR") {
    const t = h.stage === "limpR" ? "SB_vs_R" : "BB_vs_RR", f = limpFreq(t, k), facing = LIMP()[t].facing;
    return [{ id: "F", name: "fold", color: "--fold", f: f[2] },
      { id: "C", name: "call", sub: `再补 ${+(facing - h.pc[h.heroSeat]).toFixed(2)}bb`, color: "--call", f: f[1] },
      { id: "3", name: "raise", sub: `到 ${limpTo(t)}bb`, color: "--raise", f: f[0] }];
  }
  const id = h.stage === "vsOpen" ? L.open : h.stage === "vs3" ? L.re : L.re4, f = vsFreq(id, k), sp = VS[id];
  const mine = h.pc[h.heroSeat], facing = h.stage === "vsOpen" ? opn : sp.facing;
  const up = h.stage === "vsOpen" ? "3-bet" : h.stage === "vs3" ? "4-bet" : "5-bet";
  const raiseTo = h.stage === "vsOpen" ? sp.threeTo : sp.threeTo;
  return [{ id: "F", name: "fold", color: "--fold", f: f[2] },
    { id: "C", name: "call", sub: `再补 ${+(facing - mine).toFixed(2)}bb`, color: "--call", f: f[1] },
    { id: "3", name: raiseTo >= 99 ? "all-in" : up, sub: `到 ${raiseTo}bb`, color: "--raise", f: f[0] }];
}
function preShow() {
  const h = hand, opts = preOptions();
  h.opts = opts; h.ord = opts.map((_, i) => i); h.node = null; answered = false;
  $("#table").innerHTML = handPreTableHTML();
  $("#tip").innerHTML = handStoryHTML(); $("#tip").hidden = false; $("#reviewTag").hidden = true;
  setSituation("Preflop，轮到你了。");
  $("#actions").className = "actions" + (opts.length === 3 ? " three" : "");
  $("#actions").innerHTML = opts.map((o, i) => {
    const cls = o.color === "--fold" ? "fold" : o.color === "--call" ? "call" : "raise";
    return `<button class="act ${cls}" data-a="${i}">${o.name}${o.sub ? `<small>${o.sub}</small>` : ""}</button>`;
  }).join("");
  $("#keysHint").textContent = "快捷键：" + opts.map((o, i) => `${i + 1} ${o.name}`).join("，");
  $("#result").hidden = true; $("#actionsWrap").hidden = false;
}
function preWhy(o, opts) {
  const h = hand, top = opts.reduce((a, b) => (b.f > a.f ? b : a)), mix = opts.filter(x => x.f >= PRE_MIX);
  const k = h.key, where = `在 ${seatWord(h.heroSeat)}`;
  if (h.stage === "open") {
    const st = rangeStats(h.heroSeat), pct = Math.round(st.pct);
    if (mix.length > 1) return `${k} ${where} 处于边缘：完美策略会混合 ${mix.map(x => `${x.name} ${x.f}%`).join(" 和 ")}。该位置大约用 ${pct}% 的手牌 open。`;
    return top.id === "R" ? `${where} 完美策略约用 ${pct}% 的手牌 open，${k} 是其中之一。`
      : top.id === "L" ? `${k} ${where} 选择 limp：希望以便宜的价格对抗 BB 看 flop。`
      : `${where} 完美策略只用约 ${pct}% 的手牌 open，${k} 还不够强。`;
  }
  if (h.stage === "vsLimp" && mix.length < 2 && top.id === "K") return `${k} 不够强，不适合在对手 limp 后 raise：完美策略 check 免费看 flop。`;
  const what = h.stage === "vsLimp" ? "面对 SB limp" : h.stage === "limpR" ? "limp 后面对 BB raise"
    : h.stage === "limpRR" ? "面对 SB re-raise" : h.stage === "vsOpen" ? `面对 ${seatWord(h.L.opener)} open` : h.stage === "vs3" ? "面对 3-bet" : "面对 4-bet";
  if (mix.length > 1) return `${k} ${what} 处于边缘：完美策略会混合 ${mix.map(x => `${x.name} ${x.f}%`).join(" 和 ")}。`;
  return top.id === "F" ? `${k} ${what} 太弱，无法继续。`
    : top.id === "C" ? `${k} ${what} 足够强可以继续，但不适合再 raise：完美策略选择 call。`
    : `${k} ${what} 足够强可以再次 raise：完美策略选择 ${top.name}。`;
}
function preAnswer(i) {
  const h = hand, opts = h.opts, o = opts[i], f = opts.map(x => x.f), top = opts.reduce((a, b) => (b.f > a.f ? b : a));
  const grade = o.f >= PRE_MIX || o.f === top.f ? "good" : "bad";
  const mix = opts.filter(x => x.f >= PRE_MIX);
  record({ street: "pre", play: o.name, grade, rows: opts.map(x => [x.name, x.f, x.color]), chosen: i, top: `${top.name} (${top.f}%)`,
    best: top.name, facts: mix.length > 1 ? `<b>混合：</b>${mix.map(x => `${x.name} ${x.f}%`).join(" / ")}` : "",
    line: preWhy(o, opts), why: "", loss: null });
  const L = h.L, hero = h.heroSeat, vil = h.vilSeat;
  const fold = () => { h.acted[hero] = "Folded"; h.preLog.push("你 fold 了。"); preEnd("fold"); };
  if (o.id === "F") return fold();
  if (h.stage === "open") {
    if (o.id === "L") {
      h.pc[hero] = 1; h.acted[hero] = "Limped"; h.preLog.push("你 limp 了。");
      SEATS.forEach(s => { if (!h.acted[s] && s !== hero && s !== "BB") h.acted[s] = "Folded"; });
      if (!L.limp || !LIMP() || !hasFlops(L.limp)) return preEnd("nodata", "Limp 底池暂未包含在手牌数据中。");
      if (rangeAction(() => 1, k => limpFreq("BB", k)) === 1) { h.acted.BB = "Checked"; h.preLog.push("BB check。"); return goFlop(L.limp); }
      h.pc.BB = limpTo("BB"); h.acted.BB = "Raised"; h.preLog.push(`BB raise 到 ${limpTo("BB")}bb。`);
      h.stage = "limpR"; return preShow();
    }
    h.pc[hero] = openTo(hero); h.acted[hero] = "Raised"; h.preLog.push(`你 open 到 ${openTo(hero)}bb。`);
    SEATS.forEach(s => { if (!h.acted[s] && s !== hero && s !== "BB") h.acted[s] = "Folded"; });
    const a = rangeAction(() => 1, k => vsFreq(L.open, k));
    if (a === 2) { h.acted.BB = "Folded"; h.preLog.push("BB fold。"); return preEnd("won"); }
    if (a === 1) { h.pc.BB = openTo(hero); h.acted.BB = "Called"; h.preLog.push("BB call。"); return goFlop(L.flat); }
    if (!VS[L.re]) { h.pc.BB = VS[L.open].threeTo; h.acted.BB = "3-bet"; h.preLog.push(`BB 3-bet 到 ${VS[L.open].threeTo}bb。`); return preEnd("nodata", "暂未包含面对此 3-bet 的图表。"); }
    h.pc.BB = VS[L.re].facing; h.acted.BB = "3-bet"; h.preLog.push(`BB 3-bet 到 ${VS[L.re].facing}bb。`);
    h.stage = "vs3"; return preShow();
  }
  if (h.stage === "vsOpen") {
    if (o.id === "C") { h.pc.BB = openTo(vil); h.acted.BB = "Called"; h.preLog.push("你 call 了。"); return goFlop(L.flat); }
    const to = VS[L.open].threeTo; h.pc.BB = to; h.acted.BB = "3-bet"; h.preLog.push(`你 3-bet 到 ${to}bb。`);
    if (!VS[L.re]) return preEnd("nodata", "暂未包含 open 者面对 3-bet 的图表。");
    const a = rangeAction(k => openFreq(vil, k)[0] / 100, k => vsFreq(L.re, k));
    if (a === 2) { h.acted[vil] = "Folded"; h.preLog.push(`${seatWord(vil)} fold。`); return preEnd("won"); }
    if (a === 1) {
      h.pc[vil] = to; h.acted[vil] = "Called"; h.preLog.push(`${seatWord(vil)} call。`);
      return hasFlops(L.three) ? goFlop(L.three) : preEnd("nodata", `对抗 ${seatWord(vil)} 的 3-bet 底池暂未包含在数据中。`);
    }
    const four = VS[L.re].threeTo; h.pc[vil] = four; h.acted[vil] = "4-bet"; h.preLog.push(`${seatWord(vil)} 4-bet 到 ${four}bb。`);
    if (!VS[L.re4]) return preEnd("nodata", "4-bet 底池暂未包含在数据中。");
    h.stage = "vs4"; return preShow();
  }
  if (h.stage === "vsLimp") {                           // you are the Big Blind, the Small Blind limped
    if (o.id === "K") { h.acted.BB = "Checked"; h.preLog.push("你 check 了。"); return goFlop(L.limp); }
    h.pc.BB = limpTo("BB"); h.acted.BB = "Raised"; h.preLog.push(`你 raise 到 ${limpTo("BB")}bb。`);
    const a = rangeAction(k => openFreq(vil, k)[1] / 100, k => limpFreq("SB_vs_R", k));
    if (a === 2) { h.acted[vil] = "Folded"; h.preLog.push(`${seatWord(vil)} fold。`); return preEnd("won"); }
    if (a === 1) { h.pc[vil] = LIMP().SB_vs_R.facing; h.acted[vil] = "Called"; h.preLog.push(`${seatWord(vil)} call。`); return limpRaisedFlop(); }
    h.pc[vil] = limpTo("SB_vs_R"); h.acted[vil] = "Raised"; h.preLog.push(`${seatWord(vil)} re-raise 到 ${limpTo("SB_vs_R")}bb。`);
    h.stage = "limpRR"; return preShow();
  }
  if (h.stage === "limpR") {                            // you limped from the Small Blind and the Big Blind raised
    if (o.id === "C") { h.pc[hero] = LIMP().SB_vs_R.facing; h.acted[hero] = "Called"; h.preLog.push("你 call 了。"); return limpRaisedFlop(); }
    h.pc[hero] = limpTo("SB_vs_R"); h.acted[hero] = "Raised"; h.preLog.push(`你 re-raise 到 ${limpTo("SB_vs_R")}bb。`);
    const a = rangeAction(k => limpFreq("BB", k)[0] / 100, k => limpFreq("BB_vs_RR", k));
    if (a === 2) { h.acted.BB = "Folded"; h.preLog.push("BB fold。"); return preEnd("won"); }
    if (a === 1) { h.pc.BB = LIMP().BB_vs_RR.facing; h.acted.BB = "Called"; h.preLog.push("BB call。"); }
    else { h.pc.BB = limpTo("BB_vs_RR"); h.acted.BB = "Raised"; h.preLog.push(`BB 再次 raise 到 ${limpTo("BB_vs_RR")}bb。`); }
    return preEnd("nodata", "Limp 后再加注的底池暂未包含在数据中。");
  }
  if (h.stage === "limpRR") {                           // you raised the limp and the Small Blind re-raised
    h.acted[hero] = o.id === "C" ? "Called" : "Raised";
    h.preLog.push(o.id === "C" ? "你 call 了。" : `你再次 raise 到 ${limpTo("BB_vs_RR")}bb。`);
    return preEnd("nodata", "Limp 后再加注的底池暂未包含在数据中。");
  }
  if (h.stage === "vs3") {
    if (o.id === "C") {
      h.pc[hero] = VS[L.re].facing; h.acted[hero] = "Called"; h.preLog.push("你 call 了。");
      return hasFlops(L.three) ? goFlop(L.three) : preEnd("nodata", `${seatWord(hero)} 的 3-bet 底池暂未包含在数据中。`);
    }
    h.pc[hero] = VS[L.re].threeTo; h.acted[hero] = "4-bet"; h.preLog.push(`你 4-bet 到 ${VS[L.re].threeTo}bb。`);
    return preEnd("nodata", "4-bet 底池暂未包含在数据中。");
  }
  // facing a 4-bet
  h.preLog.push(o.id === "C" ? "你 call 了。" : `你加注到 ${VS[L.re4].threeTo}bb。`);
  h.acted[hero] = o.id === "C" ? "Called" : "5-bet";
  return preEnd("nodata", "4-bet 底池暂未包含在数据中。");
}
const limpRaisedFlop = () => hasFlops(hand.L.limpR) ? goFlop(hand.L.limpR) : preEnd("nodata", "BB 在 limp 后 raise 的底池暂未包含在数据中。");
function preEnd(how, note) {
  const h = hand; h.preResult = how; h.preNote = note || ""; h.over = true;
  handEnd();
}
// a line reached a solved flop: pick a board that fits the cards, deal the opponent a hand from its range there
async function goFlop(s) {
  const h = hand, me = h;
  handLoading("正在发 flop…");
  $("#table").innerHTML = handPreTableHTML();
  const fits = FH.index.filter(x => x.s === s && !boardCards(x.b).some(c => h.used.has(c)));
  // offline: only the flops already on the phone (played before, or saved on the Progress tab)
  const saved = await fhSaved();
  const boards = navigator.onLine === false && saved ? fits.filter(x => saved.has(x.s + "/" + x.b)) : fits;
  let f = null;
  for (let tries = 0; tries < 3 && !f && boards.length; tries++) {
    const pick = boards[Math.floor(hr() * boards.length)];
    try { f = await fhLoad(pick.s, pick.b); } catch (e) { f = null; }
  }
  if (!f && saved) for (const x of fits.filter(x => saved.has(x.s + "/" + x.b))) {   // the connection dropped: a saved flop
    try { f = await fhLoad(x.s, x.b); break; } catch (e) { f = null; }
  }
  if (hand !== me || !spot || !spot.hand) return;      // you moved on while it loaded
  if (!f) { h.broken = true; return preEnd("nodata", "无法加载 flop 数据，请检查网络后重试。"); }
  setTimeout(fhWarm, 3000);
  const rangeOf = p => { const nd = Object.values(f.n).find(n => n.p === p); return nd ? Object.keys(nd.s) : []; };
  const W = [0, 1].map(p => Object.fromEntries(rangeOf(p).map(c => [c, f.R && f.R[p][comboKey(c)] !== undefined ? f.R[p][comboKey(c)] : 1])));
  const m = spotMeta(f), hero = m.ip === h.heroSeat ? 0 : 1, board = boardCards(f.b);
  board.forEach(c => h.used.add(c));
  const mine = [cardStr(h.hc[0]) + cardStr(h.hc[1]), cardStr(h.hc[1]) + cardStr(h.hc[0])].find(c => W[hero][c] > 0);
  if (!mine) return preEnd("nodata", `完美策略不会用 ${h.key} 以这种方式到达这个 flop，因此没有该手牌的 flop 数据。`);
  let tot = 0; const list = [];
  for (const c in W[1 - hero]) { if (W[1 - hero][c] <= 0 || comboCards(c).some(x => h.used.has(x))) continue; tot += W[1 - hero][c]; list.push([c, tot]); }
  if (!list.length) return preEnd("nodata", "这个 flop 上对手没有剩余可能的手牌。");
  const x = hr() * tot, vil = (list.find(l => l[1] >= x) || list[0])[0];
  comboCards(vil).forEach(c => h.used.add(c));
  const combos = []; combos[hero] = mine; combos[1 - hero] = vil;
  Object.assign(h, { pre: false, f, hero, combos, W, board, street: "flop", path: "", tok: "", line: null, turnCard: null,
    streetPot: f.pot, streetStack: f.stack, riv: null, solving: false });
  handAdvance();
}

// ---- walking the tree after the flop ----
const handCtx = () => ({ pot: hand.streetPot, stack: hand.streetStack, spot: hand.f.spot });
function riverNode() {
  const h = hand, key = h.tok || "root";
  for (let pl = 0; pl < 2; pl++) {                      // solver player 0 acts first = out of position (our p 1)
    const prof = h.riv.players[pl].profile[key];
    if (!prof) continue;
    const p = pl === 0 ? 1 : 0, c = streetCommits(h.path), toCall = Math.max(0, c[1 - p] - c[p]);
    const a = prof.actions.map(t => t === "f" ? "FOLD" : t === "c" ? (toCall > 0 ? "CALL" : "CHECK")
      : t[0] === "b" ? `BET ${+(+t.slice(1) / 100).toFixed(1)}` : `RAISE ${+(c[1 - p] + +t.slice(1) / 100).toFixed(1)}`);
    const s = {};
    h.riv.players[pl].hands.forEach((hs, i) => { s[handKey(hs)] = prof.strategy[i].map(x => Math.round(x * 100)); });
    return { a, p, s, tokens: prof.actions, river: true };
  }
  return null;
}
function curNode() {
  const h = hand;
  if (h.street === "flop") return h.f.n[h.path] || null;
  if (h.street === "turn") return h.f.turn(h.line, h.turnCard, h.path);
  return riverNode();
}
const stratOf = (node, combo) => node.river ? node.s[handKey(combo)] : node.s[combo];
function handAdvance() {
  const h = hand;
  for (let guard = 0; guard < 30; guard++) {
    if (h.over) { handEnd(); return; }
    if (h.street === "river" && !h.riv) { solveRiver(); return; }
    const node = curNode();
    if (!node) {
      // single-action nodes are not stored: the only one is the out-of-position player's forced check
      if (h.path === "" && h.street !== "river") { handApply(1, "CHECK", null, 0); continue; }
      h.over = true; h.broken = true; continue;
    }
    const fr = stratOf(node, h.combos[node.p]);
    if (!fr) { h.over = true; h.broken = true; continue; }
    if (node.p === h.hero) { handShowDecision(node); return; }
    let x = hr() * fr.reduce((a, b) => a + b, 0), ai = 0;
    while (ai < fr.length - 1 && (x -= fr[ai]) > 0) ai++;
    handApply(node.p, node.a[ai], node, ai);
  }
}
function dealCard() {
  const h = hand; let c;
  do c = Math.floor(hr() * 52); while (h.used.has(c));
  h.used.add(c); h.board.push(c); return c;
}
function handApply(p, a, node, ai) {
  const h = hand, w0 = a.split(" ")[0], prev = h.path;
  if (node) {                                           // narrow the actor's range by what this action says
    // a play perfect play never makes with any hand says nothing about the range: keep it as it was
    // (otherwise the range is empty and the river can't be solved)
    const w = h.W[p], nw = {};
    let any = false;
    for (const c in w) { const fr = stratOf(node, c); nw[c] = fr ? w[c] * fr[ai] / 100 : 0; if (nw[c] > 0) any = true; }
    if (any) Object.assign(w, nw);
  }
  h.path = prev ? prev + "/" + a : a;
  if (node && node.river) h.tok = h.tok ? h.tok + "/" + node.tokens[ai] : node.tokens[ai];
  if (w0 === "FOLD") { h.over = true; h.winner = 1 - p; h.foldBy = p; return; }
  if (w0 === "CALL" || (w0 === "CHECK" && prev !== "")) handEndStreet();
}
function streetStory(h) {
  const m = spotMeta(h.f), seats = [m.ip, m.oop], out = []; let actor = 1;
  for (const a of pathActs(h.path)) {
    const w = a.split(" ")[0], you = actor === h.hero, who = you ? "你" : seatWord(seats[actor]);
    out.push(w === "CHECK" ? `${who} check` : w === "BET" ? `${who} bet ${amtOf(a)}bb` : w === "RAISE" ? `${who} raise 到 ${amtOf(a)}bb`
      : w === "CALL" ? `${who} call` : `${who} fold`);
    actor = 1 - actor;
  }
  return out.join("，");
}
function handEndStreet() {
  const h = hand, c = streetCommits(h.path);
  h.story.push(`<b>${STREET_NAME[h.street]}</b> ${cardsLtr(streetCards(h))}: ${streetStory(h)}.`);
  h.streetPot += c[0] + c[1]; h.streetStack -= Math.max(c[0], c[1]);
  if (h.street === "flop") { h.line = h.path; h.turnCard = cardStr(dealCard()); h.street = "turn"; }
  else if (h.street === "turn") { dealCard(); h.street = "river"; h.riv = null; }
  else { h.over = true; h.showdown = true; }
  h.path = ""; h.tok = "";
  if (!h.over && h.streetStack <= 0.01) {               // all in: run out the board
    while (h.board.length < 5) dealCard();
    h.over = true; h.showdown = true;
  }
}
const streetCards = h => h.street === "flop" ? h.board.slice(0, 3) : h.street === "turn" ? h.board.slice(3, 4) : h.board.slice(4, 5);
const cardInline = c => `<span class="ci ${SUIT_CLS[c & 3]}">${RANKS[c >> 2] === "T" ? "10" : RANKS[c >> 2]}${SUIT_CH[c & 3]}</span>`;

// ---- the river, solved in the browser ----
function solveRiver() {
  const h = hand;
  h.solving = true;
  handRender();
  setSituation("River 已发出，正在计算完美策略…");
  $("#actionsWrap").hidden = true; $("#result").hidden = true;
  const blocked = new Set(h.board);
  const players = [1, 0].map(p => {                     // solver order: out of position first
    const w = h.W[p], keep = [];
    let max = 0;
    for (const c in w) if (!comboCards(c).some(x => blocked.has(x))) { keep.push(c); max = Math.max(max, w[c]); }
    const hands = [], weights = [];
    for (const c of keep) {
      let x = w[c];
      if (c === h.combos[p]) x = Math.max(x, max * 0.001); // your cards stay in, even after a play the solver never makes
      if (x < max * 0.002 && c !== h.combos[p]) continue;
      hands.push(c); weights.push(+x.toPrecision(4));
    }
    return { hands, weights };
  });
  const config = { board: h.board.map(cardStr), pot: Math.round(h.streetPot * 100), stack: Math.round(h.streetStack * 100),
    bet_sizes: RIVER_SIZES, include_all_in: true, max_raises: 2, players };
  if (!FH.worker) FH.worker = new Worker("river/worker.js", { type: "module" });
  const id = ++FH.wid, me = h;
  FH.worker.onmessage = e => {
    if (e.data.id !== FH.wid || hand !== me || !spot || !spot.hand) return;
    h.solving = false;
    if (e.data.error) { h.over = true; h.broken = true; h.riverError = e.data.error; handAdvance(); return; }
    h.riv = e.data; h.riverMs = e.data.ms;
    handAdvance();
  };
  FH.worker.postMessage({ id, config, iters: RIVER_ITERS });
}

// ---- why: your chance to win against the hands the opponent can still have ----
function equityVsRange(hc, board, w, n = 500) {
  const dead = new Set([...hc, ...board]), list = []; let tot = 0;
  for (const c in w) { if (!(w[c] > 0)) continue; const cc = comboCards(c); if (cc.some(x => dead.has(x))) continue; tot += w[c]; list.push([cc, tot]); }
  if (!list.length) return null;
  let win = 0;
  for (let it = 0; it < n; it++) {
    const x = Math.random() * tot; let lo = 0, hi = list.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (list[mid][1] >= x) hi = mid; else lo = mid + 1; }
    const vc = list[lo][0], b = board.slice(), used = new Set([...dead, ...vc]);
    while (b.length < 5) { const c = Math.floor(Math.random() * 52); if (!used.has(c)) { used.add(c); b.push(c); } }
    const a = eval7([...hc, ...b]), v = eval7([...vc, ...b]);
    win += a > v ? 1 : a === v ? 0.5 : 0;
  }
  return Math.round(win / n * 100);
}
// the explanation in parts: facts (hand, pot odds needed), line (one practical sentence on the best
// play), yours (what was wrong with your play, when it was) and full (the longer reasoning)
function handTier(words) {
  const hasFlushDraw = /同花听牌/.test(words);
  const hasOESD = /两头顺听牌/.test(words);
  const hasGutshot = /卡顺听牌/.test(words);
  const hasDraw = hasFlushDraw || hasOESD || hasGutshot;
  const strongMade = /四条|葫芦|同花|顺子|set|三条|两对|超对/.test(words);
  const topPair = /顶对/.test(words);
  const midLowPair = /第二对|底对|低于顶牌的口袋对/.test(words);
  const overcards = /两张高牌/.test(words);
  return { hasFlushDraw, hasOESD, hasGutshot, hasDraw, strongMade, topPair, midLowPair, overcards };
}
function postWhy(node, fr, top, ctx, mine) {
  const full = postWhyFull(node, fr, top, ctx), h = hand, river = h.street === "river";
  const words = full.words, w = node.a[top].split(" ")[0], u = node.a[mine].split(" ")[0];
  const c = streetCommits(h.path), call = Math.max(0, c[1 - node.p] - c[node.p]), pot = h.streetPot + c[0] + c[1];
  const need = call > 0 ? Math.round(call / (pot + call) * 100) : null;
  const t = handTier(words), draw = t.hasDraw && !river;
  const out = { facts: `<b>${words[0].toUpperCase() + words.slice(1)}</b>`, line: "", yours: "", full: full.text };
  if (need !== null) out.facts += ` · 底池赔率需约 <b>${need}%</b>`;
  const bet = x => x === "BET" || x === "RAISE";
  const betRatio = pot > 0 && call > 0 ? call / Math.max(1, pot - call) : 0;
  const bigBet = betRatio >= 0.7;
  out.line = need !== null
    ? (w === "FOLD"
      ? (t.hasGutshot ? "卡顺补牌太少，面对这个下注赔率不划算。"
        : t.midLowPair || t.overcards ? (bigBet ? "重注压缩了可防守范围，边缘牌难以扛住后续压力。" : "面对下注常被更好的牌压制，放弃这手边缘牌。")
        : "牌力和发展空间都不足以支撑跟注成本。")
      : w === "CALL"
      ? (draw ? (river ? "边缘牌力，这里做抓诈唬跟注。" : "听牌有不错的补牌和后续隐含赔率，适合看下一张。")
        : t.strongMade ? "强成牌慢打跟注，留住对手的诈唬和弱价值牌。"
        : "抓诈唬牌力：面对这个尺度可以控制底池并防守。")
      : t.strongMade ? "强成牌主动加注做大底池，让更弱的牌支付。"
      : draw ? "强听牌半诈唬加注：既能直接拿下底池，被跟也能击中。"
      : "作为诈唬加注，借牌面和位置压力逼退更好的牌。")
    : (bet(w)
      ? (t.strongMade ? "强牌拿价值，让对手更弱的对子和听牌支付。"
        : t.topPair ? "顶对通常值得下注拿价值并保护自己。"
        : draw ? "带听牌主动施压：能直接赢池，被跟也有发展空间。"
        : t.midLowPair ? "中等牌力做保护性下注或薄价值。"
        : "用弱牌诈唬，希望逼退对手没有成牌或弱对子。")
      : t.strongMade ? "强牌过牌保护自己的 check 范围，诱捕对手诈唬。"
      : t.topPair || t.midLowPair ? "过牌控制底池：下注后跟注的大多是更好的牌。"
      : "弱牌没必要投入筹码，直接过牌放弃或看免费牌。");
  if (u !== w && !(bet(u) && bet(w))) {
    const y = u === "FOLD" ? (t.strongMade || t.topPair || (draw && !river) ? "这里弃牌偏紧，浪费了本可以防守或发展的牌力。" : "")
      : u === "CALL" ? (t.strongMade ? "跟注没大问题，但加注通常能从更弱的牌拿到更多价值。"
        : w === "FOLD" ? "面对这个下注尺度，跟注很容易在后续继续失血。" : "这手牌更适合主动加注施压。")
      : bet(u) ? (t.strongMade ? "这里下注/加注容易逼走对手的弱牌，慢打往往更赚。"
        : t.midLowPair ? "下注容易把底池做大，跟注下来的大多是比你强的牌。" : "这手牌缺乏足够的牌力或阻断效果来投入筹码。")
      : bet(w) ? (t.strongMade || t.topPair ? "过牌错失了向更弱牌收取价值的机会。" : "过牌放弃了用下注直接拿下底池的机会。") : "";
    if (y) out.yours = `<em>你的动作：</em>${y}`;
  }
  return out;
}
// Practical, table-usable reasoning from hand category, pot odds, draw outs, and action line
// (shared by full hands and the After the flop drill)
function whyFromEq({ words, eq, w, call, pot, river }) {
  const t = handTier(words), draw = t.hasDraw && !river;
  const outsHint = river ? "" : t.hasFlushDraw && t.hasOESD ? "（双抽约 15 个 outs，2/4 法则下发展潜力极大）"
    : t.hasFlushDraw ? "（同花听牌约 9 个 outs，下一张约 18%~20%，到河牌约 36%）"
    : t.hasOESD ? "（两头顺约 8 个 outs，下一张约 16%，到河牌约 32%）"
    : t.hasGutshot ? "（卡顺只有约 4 个 outs，下一张仅约 8%，需要好赔率或隐含赔率）" : "";
  let r = `你持有${words}。`;
  if (river) {
    if (call > 0) {
      const need = Math.round(call / (pot + call) * 100);
      const betSize = pot > call ? call / (pot - call) : 0;
      const sizeNote = betSize >= 0.9 ? "重注" : betSize >= 0.55 ? "中等偏大下注" : "小注";
      if (w === "FOLD") {
        r += `河牌面对${sizeNote}（底池赔率约需 ${need}%）。你的牌力在对手的价值范围面前处于劣势，抓诈唬收益不够：直接 fold。`;
      } else if (w === "CALL") {
        if (t.strongMade) r += `河牌面对${sizeNote}（约需 ${need}%）。成牌很强，这里选择 call 抓住对手的诈唬和较弱价值牌。`;
        else r += `河牌面对${sizeNote}（底池赔率约需 ${need}%）。这手牌有一定摊牌价值，结合下注尺度适合作为抓诈唬牌 call。`;
      } else {
        if (t.strongMade) r += `河牌已定型，你的成牌极强，直接 raise 打价值，争取让对手更弱的成牌支付。`;
        else r += `河牌没有摊牌价值，这里选择 raise 纯诈唬，利用阻断效果和下注压力逼退对手更好的中等牌。`;
      }
    } else if (w === "BET" || w === "RAISE") {
      if (t.strongMade) r += `河牌你的成牌明显领先，打价值 bet，争取让对手的顶对、两对或较弱成牌跟注支付。`;
      else if (t.topPair) r += `河牌顶对可以打薄价值 bet，瞄准对手范围里更弱的对子或抓诈唬牌。`;
      else if (t.midLowPair) r += `河牌中等对子打薄价值 bet，希望拿到对手更弱对子的跟注。`;
      else r += `河牌已经没有摊牌价值，这里 bet 作为纯诈唬，目标是逼退对手更好的中等成牌。`;
    } else {
      if (t.strongMade) r += `河牌强成牌选择 check 慢打，保护过牌范围并诱捕对手诈唬。`;
      else if (t.topPair || t.midLowPair) r += `河牌这手牌有一定摊牌价值，主动 bet 后跟注的大多是更好的牌，直接 check 摊牌。`;
      else r += `河牌牌力较弱，主动 bet 很难打走对手更好的牌，直接 check 放弃。`;
    }
    return { text: r, words, eq };
  }
  if (call > 0) {
    const need = Math.round(call / (pot + call) * 100);
    const betSize = pot > call ? call / (pot - call) : 0;
    const sizeNote = betSize >= 0.9 ? "重注" : betSize >= 0.55 ? "中等偏大下注" : "小注";
    if (w === "FOLD") {
      r += `面对${sizeNote}（粗算需要约 ${need}% 赢率才能回本）。`;
      if (t.hasGutshot) r += `弱听牌${outsHint}，直接赔率明显不够，且后续还有下注压力：适合直接 fold。`;
      else if (t.midLowPair || t.overcards) r += `牌力处于边缘，打到大底池常被对手的更强成牌压制；无需硬守每手边缘牌，稳健 fold。`;
      else r += `既没有足够摊牌价值，也没有强听牌发展空间，继续投入筹码长期亏损：直接 fold。`;
    } else if (w === "CALL") {
      r += `面对${sizeNote}（底池赔率约需 ${need}%）。`;
      if (draw && !river) r += `作为听牌${outsHint}，结合隐含赔率和直接赢池的可能，call 看下一张牌很划算。`;
      else if (t.strongMade) r += `成牌足够强，这里选择 call 慢打，保留对手范围里的诈唬和更弱成牌。`;
      else if (t.topPair) r += `顶对是很好的防守牌力，在面对这个尺度时适合 call 抓诈唬并控制底池。`;
      else if (t.midLowPair) r += `虽然不是强成牌，但面对合理尺度可以作为抓诈唬牌偶尔防守，避免被对手轻易偷池。`;
      else r += `当前底池赔率尚可，这手牌在你的防守范围内适合跟注继续。`;
    } else {
      if (t.strongMade) r += `你已经拥有很强的成牌，面对下注直接 raise 做大底池，向对手的顶对和听牌拿价值。`;
      else if (draw && !river) r += `带听牌 raise 属于半诈唬${outsHint}：对手弃牌你直接赢下底池，被跟注也仍有机会击中大牌。`;
      else r += `这里 raise 偏重诈唬：利用对手范围偏弱或牌面压力，争取直接逼退对手更好的中等牌。`;
    }
  } else {
    if (w === "BET" || w === "RAISE") {
      if (t.strongMade) r += `你的成牌明显领先，主动 bet 让对手的弱对子、顶对和听牌支付，尽快做大底池。`;
      else if (t.topPair) r += `顶对适合主动 bet 拿价值，同时让对手的高牌和听牌付出代价看下一张。`;
      else if (draw && !river) r += `带听牌主动 bet 是经典的半诈唬${outsHint}：既可以直接收池，被跟注也有机会中牌反超。`;
      else if (t.midLowPair) r += `中等牌力 bet 可以做保护性下注，拒绝对手高牌免费反超，偶尔也能收到更弱对子的跟注。`;
      else r += `这手牌摊牌价值不高，这里 bet 作为诈唬，目标是让对手比你稍好一点的高牌或弱牌弃牌。`;
    } else {
      if (t.strongMade) r += `强成牌选择 check 可以保护自己的过牌范围，防止被对手趁虚偷池，也能诱捕对手诈唬。`;
      else if (t.topPair || t.midLowPair) r += `中等成牌优先 check 控制底池：一旦主动 bet，跟注下来的大多数是比你更强的牌，容易赢小输大。`;
      else r += `牌力较弱且没有好听牌，主动 bet 很难打走更好的牌：check 控制成本，能看免费牌就看。`;
    }
  }
  return { text: r, words, eq };
}
function postWhyFull(node, fr, top, ctx) {
  const h = hand, hc = comboCards(h.combos[h.hero]), river = h.street === "river";
  // on the river there is nothing left to draw to
  const words = river ? (describeHand(hc, h.board, true)
    || `${RANK_NAME[RANKS[Math.max(...hc.map(x => x >> 2))]]} 高牌`) : describeHand(hc, h.board);
  const eq = equityVsRange(hc, h.board, h.W[1 - h.hero]), w = node.a[top].split(" ")[0];
  const c = streetCommits(h.path), call = Math.max(0, c[1 - node.p] - c[node.p]), pot = h.streetPot + c[0] + c[1];
  return whyFromEq({ words, eq, w, call, pot, river });
}

// ---- screen ----
function setSituation(text) {
  const h = hand;
  $("#situation").innerHTML = (h && h.mark ? h.mark : "") + text;
}
function handPreTableHTML() {
  const h = hand, hi = SEATS.indexOf(h.heroSeat);
  let html = `<div class="oval"></div>`, pot = 0;
  SEATS.forEach((s, i) => {
    const slot = SLOTS[(i - hi + 6) % 6], isHero = s === h.heroSeat, lab = h.acted[s] || "", bet = h.pc[s] || 0;
    const aggr = /Raised|bet/.test(lab), folded = lab === "Folded";
    const state = isHero ? "hero" : folded ? "folded" : aggr ? "opener" : "";
    html += `<div class="seat ${state}" style="left:${slot[0]}%;top:${slot[1]}%"><div class="disc"><b>${s}</b><small>${+(100 - bet).toFixed(2)}bb</small></div><span class="st">${isHero ? "你" : ACT_HE[lab] || lab}</span></div>`;
    if (bet) { pot += bet; const p = chipPos(slot); html += `<div class="bet ${aggr ? "raise" : ""}" style="left:${p[0]}%;top:${p[1]}%"><i></i>${bet}</div>`; }
    if (s === "BTN") html += dealerHTML(slot);
  });
  html += `<div class="pot">底池<b>${+pot.toFixed(2)}bb</b></div>`;
  html += `<div class="herocards" dir="ltr">${h.hc.map(cardHTML).join("")}</div>`;
  return html;
}
function handTableHTML() {
  const h = hand, f = h.f, m = spotMeta(f), hi = SEATS.indexOf(seatOf(f, h.hero)), c = streetCommits(h.path);
  const last = [null, null]; let actor = 1;
  for (const a of pathActs(h.path)) { last[actor] = a.split(" ")[0]; actor = 1 - actor; }
  let html = `<div class="oval"></div>`;
  SEATS.forEach((s, i) => {
    const slot = SLOTS[(i - hi + 6) % 6], isHero = i === hi, pl = s === m.ip ? 0 : s === m.oop ? 1 : -1, active = pl >= 0;
    const w = active ? last[pl] : null, aggr = w === "BET" || w === "RAISE";
    const folded = !active || (h.over && h.foldBy === pl);
    const state = isHero ? "hero" : folded ? "folded" : aggr ? "opener" : "";
    const label = isHero ? "你" : !active ? "fold" : h.foldBy === pl ? "fold" : w === "CHECK" ? "check" : w === "BET" ? "bet" : w === "RAISE" ? "raise" : w === "CALL" ? "call" : "";
    const stack = active ? +(h.streetStack - c[pl]).toFixed(2) : 100;
    // at showdown the opponent's cards go face up under its seat, in place of its last action
    const shown = h.over && h.showdown && !isHero && pl === 1 - h.hero;
    const under = shown ? `<span class="vcards" dir="ltr">${comboCards(h.combos[pl]).map(cardHTML).join("")}</span>` : `<span class="st">${label}</span>`;
    html += `<div class="seat ${state}" style="left:${slot[0]}%;top:${slot[1]}%"><div class="disc"><b>${s}</b><small>${stack}bb</small></div>${under}</div>`;
    if (s === "BTN") html += dealerHTML(slot);
    if (active && c[pl] > 0) { const p = chipPos(slot); html += `<div class="bet ${aggr ? "raise" : ""}" style="left:${p[0]}%;top:${p[1]}%"><i></i>${+c[pl].toFixed(2)}</div>`; }
  });
  html += `<div class="pot post">底池<b>${+h.streetPot.toFixed(2)}bb</b></div>`;
  html += `<div class="board${h.board.length > 3 ? " wide" : ""}" dir="ltr">${h.board.map(cardHTML).join("")}</div>`;
  html += `<div class="herocards post-hero" dir="ltr">${comboCards(h.combos[h.hero]).map(cardHTML).join("")}</div>`;
  return html;
}
function handStoryHTML() {
  const h = hand;
  return [`<b>Preflop</b>：${h.preLog.join(" ")}`].concat(h.story).map(l => `<p>${l}</p>`).join("");
}
function handRender() {
  $("#table").innerHTML = hand.pre ? handPreTableHTML() : handTableHTML();
  $("#tip").innerHTML = handStoryHTML(); $("#tip").hidden = false;
  $("#reviewTag").hidden = true;
}
function handShowDecision(node) {
  const h = hand, ord = postOrder(node.a), ctx = handCtx();
  h.node = node; h.ord = ord; answered = false;
  handRender();
  const t = streetStory(h);
  setSituation(`${STREET_NAME[h.street]}：${t ? t + "。" : ""}轮到你了。`);
  $("#actions").className = "actions" + (node.a.length === 3 ? " three" : node.a.length >= 4 ? " four" : "");
  $("#actions").innerHTML = ord.map(i => {
    const [label, sub, color] = actLabel(node.a[i], ctx, h.path, node.p);
    const cls = color === "--fold" ? "fold" : color === "--call" ? "call" : color === "--close" ? "small" : "raise";
    return `<button class="act ${cls}" data-a="${i}">${label}${sub ? `<small>${sub}</small>` : ""}</button>`;
  }).join("");
  // flop and turn data come from the simple tree (no raises), so facing a bet you can only call or fold: say why
  const noRaise = h.street !== "river" && node.a.some(a => a.startsWith("CALL")) && !node.a.some(a => a.startsWith("RAISE"));
  $("#keysHint").innerHTML = (noRaise ? `<span class="noraise">此处无 raise 选项：flop 和 turn 数据暂不包含加注（river 有）。</span>` : "")
    + "快捷键：" + ord.map((i, n) => `${n + 1} ${actLabel(node.a[i], ctx, h.path, node.p)[0]}`).join("，");
  $("#result").hidden = true; $("#actionsWrap").hidden = false;
  renderTop();
}
const GRADE_WORD = { good: "正确", close: "还不错", bad: "失误" }, GRADE_ICON = { good: "✓", close: "≈", bad: "✕" };
// one graded decision: counted in the stats, shown as a short line while the hand goes on, explained at the end
function record(d) {
  const h = hand, ok = d.grade !== "bad";
  h.decisions.push(d);
  const hs = S.stats.handStreet = S.stats.handStreet || {};
  bump(session, ok); bump(S.stats.pre, ok); bump(S.stats.hand, ok); bump(hs[d.street] = hs[d.street] || { n: 0, c: 0 }, ok); save();
  h.mark = `<span class="hmark g-${d.grade}">${GRADE_ICON[d.grade]} ${STREET_NAME[d.street]}：${d.play}，${GRADE_WORD[d.grade]}${costTxt(d)}${d.grade === "good" ? "" : `。最佳：${d.top}`}</span>`;
}
function handAnswer(i) {
  const h = hand;
  if (h.pre) { preAnswer(i); return; }
  const node = h.node, combo = h.combos[h.hero], fr = stratOf(node, combo), ctx = handCtx();
  const ev = !node.river && node.e ? node.e[combo] : null, hasEv = !!evOf(ev);
  const grade = postGrade(fr, i, hasEv ? ev : null);
  const label = a => actLabel(a, ctx, h.path, node.p)[0];
  const top = fr.indexOf(Math.max(...fr)), loss = hasEv ? Math.max(...ev) - ev[i] : null;
  const w = postWhy(node, fr, top, ctx, i), why = { facts: w.facts, line: w.line, yours: w.yours, why: w.full };
  record({ street: h.street, play: label(node.a[i]), grade, chosen: postOrder(node.a).indexOf(i),
    rows: postOrder(node.a).map(j => [label(node.a[j]), fr[j], actLabel(node.a[j], ctx, h.path, node.p)[2]]),
    top: `${label(node.a[top])} (${fr[top]}%)`, best: label(node.a[top]), ...why, loss, river: !!node.river });
  handApply(h.hero, node.a[i], node, i);
  handAdvance();
}
// what a play cost on average, when the solver knows it: " · −1.26bb"
const costTxt = d => d.loss !== null && d.loss !== undefined && d.grade !== "good" ? ` · <span dir="ltr">−${d.loss < 0.005 ? "0.00" : d.loss.toFixed(2)}bb</span>` : "";
// one decision: a correct one is a single line (details behind "Why"); a worse one leads with the best play,
// the numbers that decide it, one sentence, and what was wrong with yours
function reviewHTML(d) {
  const rows = d.rows.map(([name, f, color], j) => `<div class="srow ${j === d.chosen ? "you" : ""}"><span>${name}</span><div class="sbar"><i style="width:${f}%;background:var(${color})"></i></div><em>${f}%</em></div>`).join("");
  const head = `<div class="drev-h"><b>${STREET_NAME[d.street]}: ${d.play}</b><em class="g-${d.grade}">${GRADE_ICON[d.grade]} ${GRADE_WORD[d.grade]}${costTxt(d)}</em></div>`;
  const more = (txt, extra) => txt || extra ? `<details class="dwhy"><summary>为什么</summary>${txt ? `<p>${txt}</p>` : ""}${extra || ""}</details>` : "";
  if (d.grade === "good") return `<div class="drev ok">${head}<p class="dsum">${d.facts || d.line}</p>${more(d.why || (d.facts ? d.line : ""), rows)}</div>`;
  return `<div class="drev">${head}<p class="dbest"><b>最佳：${d.best}</b></p>${d.facts ? `<p class="dfacts">${d.facts}</p>` : ""}`
    + `${d.line ? `<p>${d.line}</p>` : ""}${d.yours ? `<p>${d.yours}</p>` : ""}${rows}${more(d.why)}</div>`;
}
function handEnd() {
  const h = hand; h.finished = true; answered = true; h.mark = "";
  let title, sub, cls;
  if (h.pre) {
    const pot = +Object.values(h.pc).reduce((a, b) => a + b, 0).toFixed(2);
    if (h.preResult === "fold") { title = "你 fold 了"; sub = "在 preflop。"; cls = "close"; }
    else if (h.preResult === "won") { title = `赢下 ${pot}bb 底池`; sub = `${h.preLog[h.preLog.length - 1]} 没人跟注你的 raise，直接收池。`; cls = "good"; }
    else { title = "手牌提前结束"; sub = `${h.preNote} 训练器在数据边界处停止，你的决策仍会记录。`; cls = "close"; }
    $("#table").innerHTML = handPreTableHTML();
  } else {
    if (h.path && !h.showdown) h.story.push(`<b>${STREET_NAME[h.street]}</b> ${cardsLtr(streetCards(h))}：${streetStory(h)}。`);
    const c = streetCommits(h.path), pot = +(h.streetPot + (h.showdown ? 0 : 2 * Math.min(c[0], c[1]))).toFixed(2);
    const vil = 1 - h.hero, vc = comboCards(h.combos[vil]), hc = comboCards(h.combos[h.hero]);
    if (h.broken) { title = "手牌提前结束"; sub = (h.riverError ? "River solver 在当前设备上运行失败。" : "该路线暂未包含在训练器数据中。") + " 你之前的决策仍会记录。"; cls = "close"; }
    else if (!h.showdown) { const won = h.winner === h.hero; title = won ? `赢下 ${pot}bb 底池` : "你 fold 了"; sub = won ? `${seatWord(spotMeta(h.f)[vil === 0 ? "ip" : "oop"])} fold 了，无需摊牌直接收池。` : `底池为 ${pot}bb。`; cls = won ? "good" : "close"; }
    else {
      while (h.board.length < 5) dealCard();
      const a = eval7([...hc, ...h.board]), b = eval7([...vc, ...h.board]);
      title = a > b ? `赢下 ${pot}bb 底池` : a < b ? `输掉 ${pot}bb 底池` : `平分底池（${pot}bb）`;
      sub = `摊牌：对手持有 ${cardsLtr(vc)}。`; cls = a > b ? "good" : a < b ? "bad" : "close";
    }
    handRender();
  }
  $("#tip").hidden = true;
  $("#situation").textContent = "本手牌结束。";
  const good = h.decisions.filter(d => d.grade !== "bad").length, n = h.decisions.length;
  // the card's color grades your decisions, not the pot: a correct fold is green, a lucky win after a mistake is red
  if (n) cls = h.decisions.some(d => d.grade === "bad") ? "bad" : h.decisions.some(d => d.grade === "close") ? "close" : "good";
  $("#result").className = "result " + cls;
  $("#vIcon").textContent = cls === "good" ? "✓" : cls === "bad" ? "✕" : "•";
  $("#vTitle").textContent = title;
  $("#vSub").innerHTML = sub; kstats([]);
  const bad = h.decisions.filter(d => d.grade === "bad"), lost = bad.reduce((t, d) => t + (d.loss || 0), 0);
  $("#reason").innerHTML = n ? `<b>${good}/${n} 正确</b>${bad.length ? ` · ${bad.length} 处失误（${bad.map(d => STREET_NAME[d.street]).join("、")}${lost ? `，<span dir="ltr">−${lost.toFixed(2)}bb</span>` : ""}）` : ""}。输赢受运气影响，真正衡量的是决策质量。` : "这手牌中你没有做决策。";
  $("#strat").innerHTML = h.decisions.map(reviewHTML).join("");
  $("#evline").hidden = false; $("#evline").innerHTML = `<div class="story">${handStoryHTML()}</div>`;
  $("#chartToggle").hidden = true; $("#fbChart").hidden = true;
  $("#nextBtn").textContent = "下一手";
  $("#actionsWrap").hidden = true; $("#result").hidden = false;
  const handOk = n > 0 && h.decisions.every(d => d.grade !== "bad");
  if (n) { S.stats.hands = S.stats.hands || { n: 0, c: 0 }; bump(S.stats.hands, handOk); drillTick(handOk); }   // a hand counts once, right if no mistakes
  renderTop(); save();
  $("#nextBtn").focus({ preventScroll: true });
  showResult();
}
fhInit();
