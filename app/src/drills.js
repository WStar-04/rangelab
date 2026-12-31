
// ===== Train: the drill picker =====
// Train opens on the last drill you played (S.drill); new players, and anyone who taps "‹ Drills", see the picker:
// one card per drill in a suggested order, with your accuracy. Inside a drill the filter chips sit behind Options.
var DRILLS = [
  { id: "rfi", group: "Preflop", name: "无人 open", blurb: "前面全 fold 到你：open raise、limp 或 fold。", lesson: "raise-first" },
  { id: "vs", group: "Preflop", name: "面对 raise", blurb: "有人已经 open：3-bet、call 或 fold。", lesson: "three-or-fold" },
  { id: "vs3", group: "Preflop", name: "面对 3-bet", blurb: "你 open 后遭到再加注：4-bet、call 或 fold。", lesson: "facing-3bet" },
  { id: "vs4", group: "Preflop", name: "面对 4-bet", blurb: "你 3-bet 后对方再次加注：5-bet、call 或 fold。", lesson: "facing-3bet" },
  { id: "sqz", group: "Preflop", name: "多人 Squeeze", blurb: "有人 open 且前面有人 call：Squeeze、call 或 fold（多人参考）。", lesson: "three-or-fold" },
  { id: "pf", group: "Preflop", name: "短筹码", blurb: "15bb 或更少：all-in 或 fold，精确 Nash 解。", lesson: "push-fold" },
  { id: "cbet", group: "Flop 后", name: "Flop 后：率先下注", blurb: "作为进攻方或对手 check 后：决定 c-bet 还是 check。", mode: "post", kinds: ["first", "vsCheck"], lesson: "cbet" },
  { id: "defend", group: "Flop 后", name: "Flop 后：面对下注", blurb: "对手率先下注：call、raise 还是 fold。", mode: "post", kinds: ["vsBet"], lesson: "defend" },
  { id: "vsRaise", group: "Flop 后", name: "Flop 后：面对加注", blurb: "你下注后遭到 raise：call、3-bet 还是 fold。", mode: "post", kinds: ["vsRaise"], lesson: "check-raise" },
  { id: "post", group: "Flop 后", name: "Flop 后：综合练习", blurb: "混合全部 solver flop 场景：check、bet、call 或 raise。", mode: "post", lesson: "cbet" },
  { id: "hand", group: "Flop 后", name: "完整手牌", blurb: "完整打完一手牌，从翻前两张底牌直到 river。", lesson: "full-hand" },
  { id: "eq", group: "数学", name: "胜率估算", blurb: "双方 all-in 时，估算你的牌赢下的概率。", mathMode: "eq", lesson: "pot-odds" },
  { id: "odds", group: "数学", name: "底池赔率", blurb: "根据底池与下注额快速心算所需胜率。", mathMode: "odds", lesson: "pot-odds" },
  { id: "dec", group: "数学", name: "call 或 fold", blurb: "拿听牌面对下注，结合 outs 与底池赔率做决定。", mathMode: "dec", lesson: "ev" },
];
const trainView = () => document.querySelector('.view[data-view="train"]');
function drillAvailable(id) {
  if (id === "pre" || id === "weak" || id === "eq" || id === "odds" || id === "dec") return true;
  if (id === "post") return HAS_POST;
  if (id === "cbet") return HAS_POST && POST_KINDS_PRESENT.some(k => k === "first" || k === "vsCheck");
  if (id === "defend") return HAS_POST && POST_KINDS_PRESENT.includes("vsBet");
  if (id === "vsRaise") return HAS_POST && POST_KINDS_PRESENT.includes("vsRaise");
  if (id === "hand") return !!(window.FH && FH.index);
  if (id === "vs3") return reIds().length > 0;
  if (id === "vs4") return re4Ids().length > 0;
  return true;
}
// hands played and right in a drill, from the saved stats
function drillStats(id) {
  const st = S.stats, sum = list => list.reduce((a, b) => ({ n: a.n + (b ? b.n : 0), c: a.c + (b ? b.c : 0) }), { n: 0, c: 0 });
  const postKinds = ks => sum(Object.keys(st.post || {}).filter(k => ks.includes(k.split(":")[1])).map(k => st.post[k]));
  if (id === "rfi") return sum(POSITIONS.map(p => st.pos[p]));
  if (id === "vs") return sum(openIds().map(i => st.vs[i]));
  if (id === "vs3") return sum(reIds().map(i => st.vs[i]));
  if (id === "vs4") return sum(re4Ids().map(i => st.vs[i]));
  if (id === "sqz") return sum(sqzIds().map(i => (st.sqz || {})[i]));
  if (id === "pf") return sum(PF_STACKS.map(x => st.pf[x]));
  if (id === "cbet") return postKinds(["first", "vsCheck"]);
  if (id === "defend") return postKinds(["vsBet"]);
  if (id === "vsRaise") return postKinds(["vsRaise"]);
  if (id === "post") return sum(Object.values(st.post || {}));
  if (id === "eq") return st.eq || { n: 0, c: 0 };
  if (id === "odds") return st.odds || { n: 0, c: 0 };
  if (id === "dec") return st.dec || { n: 0, c: 0 };
  return st.hands || { n: 0, c: 0 };                     // full hands played (right = no mistakes)
}
const drillPct = s => (s.n ? Math.round(s.c / s.n * 100) : null);
// the first drill you haven't settled yet: under 20 hands, or under 80% right
const recommendedDrill = () => (DRILLS.find(d => drillAvailable(d.id) && (drillStats(d.id).n < 20 || drillPct(drillStats(d.id)) < 80)) || {}).id;

function renderPicker() {
  const rec = recommendedDrill();
  let h = "", group = "";
  DRILLS.filter(d => drillAvailable(d.id)).forEach((d, i) => {
    if (d.group !== group) { group = d.group; h += `<h3 class="dgroup">${group}</h3>`; }
    const s = drillStats(d.id), pct = drillPct(s);
    h += `<button class="drill${d.id === rec ? " rec" : ""}" data-d="${d.id}"><span class="dn">${i + 1}</span>`
      + `<span class="dt"><b>${d.name}</b><small>${d.blurb}</small></span>`
      + `<span class="ds">${d.id === rec ? `<em>推荐</em>` : ""}${s.n ? `${pct}% · ${s.n} 手` : "未开始"}</span></button>`;
  });
  $("#drillList").innerHTML = h;
}
function showPicker() {
  trainView().classList.add("picking");
  trainView().classList.remove("opts-open");
  const ob = $("#optsBtn"); if (ob) ob.setAttribute("aria-expanded", "false");
  renderPicker();
  const qp = $("#quickPost"); if (qp) qp.hidden = !HAS_POST;
  try { window.scrollTo(0, 0); } catch (e) {}
}
function leavePicker() { trainView().classList.remove("picking"); }
function applyWeakStage(st) {
  if (!st) { S.mode = "rfi"; return; }
  S.mode = st.drill;
  if (st.drill === "post" && HAS_POST) {
    S.postKinds = st.kinds ? st.kinds.filter(k => POST_KINDS_PRESENT.includes(k)) : POST_KINDS_PRESENT.slice();
    if (!S.postKinds.length) S.postKinds = POST_KINDS_PRESENT.slice();
    S.postSpots = POST_SPOTS_PRESENT.slice();
  }
}
function startDrill(id) {
  const def = DRILLS.find(d => d.id === id);
  if (def && def.mathMode) {
    S.mathMode = def.mathMode; save();
    location.hash = "#math";
    if (typeof renderMath === "function") renderMath();
    try { window.scrollTo(0, 0); } catch (e) {}
    return;
  }
  if (!drillAvailable(id)) id = "rfi";
  if (id === "pre") {
    S.positions = POSITIONS.slice(); S.vsSpots = openIds(); S.vs3Spots = reIds(); S.sqzSpots = sqzIds();
    S.drill = "pre";
    const pool = ["rfi", "vs", "vs3", "sqz"].filter(drillAvailable);
    S.mode = pool[Math.floor(Math.random() * pool.length)] || "rfi";
  } else if (id === "weak") {
    S.positions = POSITIONS.slice(); S.vsSpots = openIds(); S.vs3Spots = reIds();
    S.pfRoles = ["push", "call"]; S.pfStacks = PF_STACKS.slice();
    S.drill = "weak";
    const st = window.PATH_READY ? pickWeightedWeakStage(S.path, pathStages(), Math.random) : null;
    applyWeakStage(st);
  } else if (def && def.mode === "post") {
    const ks = def.kinds ? def.kinds.filter(k => POST_KINDS_PRESENT.includes(k)) : POST_KINDS_PRESENT.slice();
    S.postKinds = ks.length ? ks : POST_KINDS_PRESENT.slice();
    S.postSpots = POST_SPOTS_PRESENT.slice();
    S.drill = id; S.mode = "post";
  } else {
    S.drill = id; S.mode = id;
  }
  save();
  Object.assign(run, { drill: id, n: 0, c: 0, shown: false });
  leavePicker(); trainView().classList.remove("opts-open");
  const ob = $("#optsBtn"); if (ob) ob.setAttribute("aria-expanded", "false");
  renderTop(); nextSpot();
  try { window.scrollTo(0, 0); } catch (e) {}
}
// After 20 hands in a drill: 80%+ right suggests the next drill, under 60% the drill's lesson. Once per run.
var run = { drill: "", n: 0, c: 0, shown: false };
const SUGGEST_AT = 20;
function drillTick(ok) {
  const curDrill = S.drill === "pre" ? "pre" : S.drill === "weak" ? "weak" : (S.drill && DRILLS.some(d => d.id === S.drill) ? S.drill : S.mode);
  if (run.drill !== curDrill) Object.assign(run, { drill: curDrill, n: 0, c: 0, shown: false });
  run.n++; if (ok) run.c++;
  const box = $("#suggest"); box.hidden = true;
  // a drill that is a path stage: the path's messages (stage passed, weakness drill over, done for today) replace the suggestion
  const pr = window.PATH_READY ? pathRecord(S.mode, ok) : { stage: null, msg: "" };
  if (pr.msg) { box.innerHTML = pr.msg; box.hidden = false; return; }
  if (S.drill === "pre" || S.drill === "weak") return;
  if (run.n !== SUGGEST_AT || run.shown) return;
  const pct = Math.round(run.c / run.n * 100), i = DRILLS.findIndex(d => d.id === curDrill), d = DRILLS[i];
  if (pct >= 80 && pr.stage) return;                   // a path stage moves on by its own bar (path.js)
  if (pct >= 80) {
    const next = DRILLS.slice(i + 1).find(x => drillAvailable(x.id));
    if (!next) return;
    box.innerHTML = `<b>${SUGGEST_AT} 手内正确率 ${pct}%。</b>准备好进入下一个练习了吗？<span class="sbtns"><button class="primary" data-switch="${next.id}">尝试：${next.name} ›</button><button class="ghost" data-keep>继续这里</button></span>`;
  } else if (pct < 60 && d && window.LESSONS) {
    const l = LESSONS.find(x => x.id === d.lesson);
    if (!l) return;
    box.innerHTML = `<b>${SUGGEST_AT} 手内正确率 ${pct}%。</b>这个练习有点难，对应课程会解释答案背后的思路。<br><a href="#learn/${l.id}">阅读：${l.title} ›</a>`;
  } else return;
  run.shown = true; box.hidden = false;
}
$("#suggest").addEventListener("click", e => {
  const s = e.target.closest("[data-switch]");
  if (s) { startDrill(s.dataset.switch); return; }
  if (e.target.closest("[data-keep]")) $("#suggest").hidden = true;
});
$("#drillList").addEventListener("click", e => { const b = e.target.closest("[data-d]"); if (b) startDrill(b.dataset.d); });
$("#quickWeak").onclick = () => { if (location.hash !== "#train" && location.hash !== "") location.hash = "#train"; startDrill("weak"); };
$("#quickPre").onclick = () => { if (location.hash !== "#train" && location.hash !== "") location.hash = "#train"; startDrill("pre"); };
$("#quickPost").onclick = () => {
  if (location.hash !== "#train" && location.hash !== "") location.hash = "#train";
  S.postKinds = POST_KINDS_PRESENT.slice(); S.postSpots = POST_SPOTS_PRESENT.slice();
  startDrill("post");
};
$("#drillBack").onclick = showPicker;
$("#optsBtn").onclick = () => {
  const open = trainView().classList.toggle("opts-open");
  $("#optsBtn").setAttribute("aria-expanded", open);
};
if (!S.drill) showPicker();   // new players land on the learning path card (path.js); returning ones resume their drill
if (S.drill) renderTop();   // the drill name in the header needs DRILLS, defined just above
