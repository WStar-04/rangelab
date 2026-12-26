
// ===== Train: the drill picker =====
// Train opens on the last drill you played (S.drill); new players, and anyone who taps "‹ Drills", see the picker:
// one card per drill in a suggested order, with your accuracy. Inside a drill the filter chips sit behind Options.
var DRILLS = [
  { id: "rfi", group: "Preflop", name: "无人 open", blurb: "前面全 fold 到你：open raise、limp 或 fold。", lesson: "raise-first" },
  { id: "vs", group: "Preflop", name: "面对 raise", blurb: "有人已经 open：3-bet、call 或 fold。", lesson: "three-or-fold" },
  { id: "vs3", group: "Preflop", name: "面对 3-bet", blurb: "你 open 后遭到再加注：4-bet、call 或 fold。", lesson: "facing-3bet" },
  { id: "vs4", group: "Preflop", name: "面对 4-bet", blurb: "你 3-bet 后对方再次加注：5-bet、call 或 fold。", lesson: "facing-3bet" },
  { id: "pf", group: "Preflop", name: "短筹码", blurb: "15bb 或更少：all-in 或 fold，精确 Nash 解。", lesson: "push-fold" },
  { id: "post", group: "Flop 后", name: "Flop 后", blurb: "来自 solver 的 flop 场景：check、bet、call 或 raise。", lesson: "cbet" },
  { id: "hand", group: "Flop 后", name: "完整手牌", blurb: "完整打完一手牌，从翻前两张底牌直到 river。", lesson: "full-hand" },
];
const trainView = () => document.querySelector('.view[data-view="train"]');
function drillAvailable(id) {
  return id === "pre" ? true : id === "post" ? HAS_POST : id === "hand" ? !!(window.FH && FH.index) : id === "vs3" ? reIds().length > 0 : id === "vs4" ? re4Ids().length > 0 : true;
}
// hands played and right in a drill, from the saved stats
function drillStats(id) {
  const st = S.stats, sum = list => list.reduce((a, b) => ({ n: a.n + (b ? b.n : 0), c: a.c + (b ? b.c : 0) }), { n: 0, c: 0 });
  if (id === "rfi") return sum(POSITIONS.map(p => st.pos[p]));
  if (id === "vs") return sum(openIds().map(i => st.vs[i]));
  if (id === "vs3") return sum(reIds().map(i => st.vs[i]));
  if (id === "vs4") return sum(re4Ids().map(i => st.vs[i]));
  if (id === "pf") return sum(PF_STACKS.map(x => st.pf[x]));
  if (id === "post") return sum(Object.values(st.post || {}));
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
  renderPicker();
  const qp = $("#quickPost"); if (qp) qp.hidden = !HAS_POST;
  try { window.scrollTo(0, 0); } catch (e) {}
}
function leavePicker() { trainView().classList.remove("picking"); }
function startDrill(id) {
  if (!drillAvailable(id)) id = "rfi";
  if (id === "pre") {
    S.positions = POSITIONS.slice(); S.vsSpots = openIds(); S.vs3Spots = reIds();
    S.drill = "pre";
    const pool = ["rfi", "vs", "vs3"].filter(drillAvailable);
    S.mode = pool[Math.floor(Math.random() * pool.length)] || "rfi";
  } else {
    S.drill = id; S.mode = id;
  }
  save();
  Object.assign(run, { drill: id, n: 0, c: 0, shown: false });
  leavePicker(); trainView().classList.remove("opts-open");
  renderTop(); nextSpot();
  try { window.scrollTo(0, 0); } catch (e) {}
}
// After 20 hands in a drill: 80%+ right suggests the next drill, under 60% the drill's lesson. Once per run.
var run = { drill: "", n: 0, c: 0, shown: false };
const SUGGEST_AT = 20;
function drillTick(ok) {
  const curDrill = S.drill === "pre" ? "pre" : S.mode;
  if (run.drill !== curDrill) Object.assign(run, { drill: curDrill, n: 0, c: 0, shown: false });
  run.n++; if (ok) run.c++;
  const box = $("#suggest"); box.hidden = true;
  // a drill that is a path stage: the path's messages (stage passed, weakness drill over, done for today) replace the suggestion
  const pr = window.PATH_READY ? pathRecord(S.mode, ok) : { stage: null, msg: "" };
  if (pr.msg) { box.innerHTML = pr.msg; box.hidden = false; return; }
  if (S.drill === "pre") return;
  if (run.n !== SUGGEST_AT || run.shown) return;
  const pct = Math.round(run.c / run.n * 100), i = DRILLS.findIndex(d => d.id === S.mode), d = DRILLS[i];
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
