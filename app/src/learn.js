
// ===== Learn: short lessons with worked hands =====
// Every number in a lesson is read from the app's solver data when the lesson opens, so the lessons always
// agree with the drills. Each lesson ends with a button that opens the matching drill.
const fq = n => `${Math.round(n)}%`;
const PRE = () => (PRE_SOLVED ? PRE_DATA : null);
const rfiF = p => (PRE() && PRE().rfi[p] ? PRE().rfi[p].freq : { raise: rangeStats(p).pct, limp: 0 });
const vsF = id => (PRE() && PRE().vs[id] ? PRE().vs[id].freq : null);
const vs3F = id => (PRE() && PRE().vs3[id] ? PRE().vs3[id].freq : null);
const seatWord = p => SEAT_NAME[p].replace(/ \(.*\)/, "");
// the re-raise's name in Hebrew (the English name comes from reName in ui.js)
const reHe = id => (VS[id] && VS[id].re4 ? "5-bet" : VS[id] && VS[id].re ? "4-bet" : "3-bet");

// one worked hand: cards, the spot in words, the solver's mix as bars, then the explanation
function exHTML({ title, cards, spotText, rows, explain }) {
  const bars = rows.map(([name, color, v]) => `<div class="srow"><span>${name}</span><div class="sbar"><i style="width:${v}%;background:var(${color})"></i></div><em>${Math.round(v)}%</em></div>`).join("");
  return `<div class="ex"><div class="ex-head"><div class="ex-cards">${cards.map(cardHTML).join("")}</div><div><b>${title}</b><small>${spotText}</small></div></div>
    <div class="strat">${bars}</div><p>${explain}</p></div>`;
}
function rfiEx(pos, key, explain) {
  const f = RFI_FREQ[pos] ? RFI_FREQ[pos][key] : [actionOf(pos, key) === "R" ? 100 : 0, 0, actionOf(pos, key) === "R" ? 0 : 100];
  const rows = [["raise", "--raise", f[0]]].concat(limpsFrom(pos) ? [["limp", "--call", f[1]]] : []).concat([["fold", "--fold", f[2]]]);
  return exHTML({ title: `${pos} 位 ${key}`, cards: cardsForKey(key), spotText: SEATS.indexOf(pos) === 0 ? "你第一个行动。" : "前面所有人都 fold 了。", rows, explain });
}
function vsEx(id, key, explain) {
  const sp = VS[id], f = VS_FREQ[id] ? VS_FREQ[id][key] : null;
  if (!sp || !f) return "";
  const spotText = sp.re ? `你 open 到 ${sp.openTo}bb；${sp.opener} 3-bet 到 ${sp.facing}bb。` : `${sp.opener} open 到 2.5bb。`;
  return exHTML({ title: `${sp.hero} 位 ${key}`, cards: cardsForKey(key), spotText,
    rows: [[reHe(id), "--raise", f[0]], ["call", "--call", f[1]], ["fold", "--fold", f[2]]], explain });
}
// a flop for a lesson, even when the drill is already loading it (loadFlop gives null while a load is running)
function lessonFlop(i) {
  if (POST[i]) return Promise.resolve(POST[i]);
  if (POST[i] === undefined) return loadFlop(i).then(f => f || POST[i]);
  return new Promise(res => { let n = 0; const t = setInterval(() => { if (POST[i] || ++n > 100) { clearInterval(t); res(POST[i] || null); } }, 100); });
}
// postflop examples load their flop file first; the box fills in when it arrives
function flopEx(spot, board, path, explain, opts = {}) {
  const id = "fx" + Math.random().toString(36).slice(2, 8);
  const i = POST_LIST.findIndex(x => x.s === spot && x.b === board);
  if (i < 0) return "";
  lessonFlop(i).then(f => {
    const el = document.getElementById(id); if (!el || !f || !f.n[path]) return;
    const node = f.n[path], sh = rangeShares(f, node), ord = postOrder(node.a);
    const rows = ord.map(j => { const [name, , color] = actLabel(node.a[j], f, path, node.p); return [name, color, sh[j]]; });
    const m = spotMeta(f), who = seatOf(f, node.p);
    el.outerHTML = exHTML({ title: `${m.name}，flop ${boardCards(f.b).map(c => RANKS[c >> 2] + SUIT_CH[c & 3]).join(" ")}`,
      cards: boardCards(f.b), spotText: `${narrate(f, path, -1) || "率先行动。"} ${who} 整体 range 策略：`, rows, explain: explain(sh, node, f) });
  });
  return `<div class="ex" id="${id}"><p class="note">正在加载 solver flop 数据…</p></div>`;
}
// one specific hand on a solved flop: the hand's own mix, not the whole range
function flopHandEx(spot, board, path, combo, explain) {
  const id = "fh" + Math.random().toString(36).slice(2, 8);
  const i = POST_LIST.findIndex(x => x.s === spot && x.b === board);
  if (i < 0) return "";
  lessonFlop(i).then(f => {
    const el = document.getElementById(id); if (!el || !f || !f.n[path]) return;
    const node = f.n[path], want = comboCards(combo).sort().join();
    const key = Object.keys(node.s).find(c => comboCards(c).sort().join() === want);
    if (!key) { el.remove(); return; }
    const fr = node.s[key], rows = postOrder(node.a).map(j => { const [name, , color] = actLabel(node.a[j], f, path, node.p); return [name, color, fr[j]]; });
    const bd = boardCards(f.b).map(c => RANKS[c >> 2] + SUIT_CH[c & 3]).join(" ");
    el.outerHTML = exHTML({ title: `${comboCards(key).map(c => RANKS[c >> 2] + SUIT_CH[c & 3]).join(" ")} 在 ${bd}`, cards: comboCards(key),
      spotText: `${spotMeta(f).name}。${narrate(f, path, -1) || "率先行动。"} 你持有${describeHand(comboCards(key), boardCards(f.b))}。`, rows, explain });
  });
  return `<div class="ex" id="${id}"><p class="note">正在加载 solver flop 数据…</p></div>`;
}
// how often a player bets the turn, card by card, after the flop was checked through (full-hand data);
// each hand is weighted by its preflop weight and by how often it took the flop line
function turnEx(spot, board, path, cards, title, explain) {
  const id = "tx" + Math.random().toString(36).slice(2, 8);
  // the full-hand list loads after the page; wait for it (up to 8 s) before deciding the example exists
  const ready = new Promise((res, rej) => { let n = 0; const t = setInterval(() => {
    if (window.FH && FH.index) { clearInterval(t); FH.index.some(x => x.s === spot && x.b === board) ? res() : rej(); }
    else if ((window.FH && FH.failed) || ++n > 80) { clearInterval(t); rej(); } }, 100); });
  ready.then(() => fhLoad(spot, board)).then(f => {
    const el = document.getElementById(id); if (!el) return;
    const flop = f.n.CHECK, ci = flop ? flop.a.indexOf("CHECK") : -1;
    const rows = cards.map(card => {
      const n = f.turn("CHECK/CHECK", card, path); if (!n) return null;
      let W = 0, B = 0;
      for (const c in n.s) {
        let w = f.R && f.R[n.p][comboKey(c)] !== undefined ? f.R[n.p][comboKey(c)] : 1;
        if (n.p === 0) { const fr = flop && flop.s[c]; w *= fr ? fr[ci] / 100 : 0; }
        W += w; n.a.forEach((a, i) => { if (a.startsWith("BET")) B += w * n.s[c][i]; });
      }
      return [`turn ${RANKS.indexOf(card[0]) >= 0 ? (card[0] === "T" ? "10" : card[0]) : card[0]}${SUIT_CH["shdc".indexOf(card[1])]}`, "--raise", W ? B / W : 0];
    }).filter(Boolean);
    el.outerHTML = exHTML({ title, cards: boardCards(f.b), spotText: "Flop 双方都 check。按 turn 牌面看下注频率：", rows, explain: explain(rows) });
  }).catch(() => { const el = document.getElementById(id); if (el) el.remove(); });
  return `<div class="ex" id="${id}"><p class="note">正在加载 solver turn 数据…</p></div>`;
}
const practice = (label, set) => `<button class="primary practice" data-set='${JSON.stringify(set)}'>${label}</button>`;

// ----- pictures for lessons: rules of thumb, numbers as bars, specific hands as cards -----
// The voice (listen.js) reads paragraphs and list items only, so the pictures below carry nothing the text doesn't say.
const thumb = t => `<p class="thumb"><b>经验法则：</b>${t}</p>`;
// numbers as bars: rows of [label, value 0-100, shown text (optional)]
const numBars = (rows, color = "--raise") => `<div class="pbars nbars">${rows.map(([l, v, t]) => `<div class="bar"><span>${l}</span><div class="track"><div class="fill" style="width:${Math.max(0, Math.min(100, v))}%;background:var(${color})"></div></div><b>${t || fq(v)}</b></div>`).join("")}</div>`;
// pot odds as one bar: what is in the middle, and the part you add
const potPic = (inPot, call) => { const tot = inPot + call, need = call / tot * 100;
  return `<div class="potpic"><div class="pp-bar"><i style="width:${100 - need}%">底池 ${+inPot.toFixed(1)}bb</i><b style="width:${need}%">你 ${+call.toFixed(1)}</b></div><small>总底池 ${+tot.toFixed(1)}bb 中你要补 ${+call.toFixed(1)}bb，因此需要胜率 <b>${fq(need)}</b></small></div>`; };
// EV as two bars: the money you win when you win, against the money you lose when you lose
const evPic = (pWin, win, lose) => { const a = pWin * win, b = (1 - pWin) * lose, m = Math.max(a, b);
  return `<div class="pbars nbars"><div class="bar"><span>赢 ${fq(pWin * 100)} × ${win}</span><div class="track"><div class="fill" style="width:${a / m * 100}%;background:var(--good)"></div></div><b>+${a.toFixed(2)}</b></div>`
    + `<div class="bar"><span>输 ${fq((1 - pWin) * 100)} × ${lose}</span><div class="track"><div class="fill" style="width:${b / m * 100}%;background:var(--bad)"></div></div><b>−${b.toFixed(2)}</b></div></div>`; };
// specific hands as cards, each with what perfect play does most with it
const topIdx = f => f.reduce((j, v, i) => (v > f[j] ? i : j), 0);
const chipsHTML = (items, label) => `<div class="hrow">${label ? `<span class="hlab">${label}</span>` : ""}${items.map(([k, name, p, c]) =>
  `<span class="hchip"><span class="ex-cards inline">${cardsForKey(k).map(cardHTML).join("")}</span><b>${k}</b><em style="background:var(${c})">${name}${p < 99.5 ? " " + fq(p) : ""}</em></span>`).join("")}</div>`;
function rfiRow(pos, keys, label) {
  return chipsHTML(keys.map(k => { const f = RFI_FREQ[pos] ? RFI_FREQ[pos][k] : [actionOf(pos, k) === "R" ? 100 : 0, 0, actionOf(pos, k) === "R" ? 0 : 100], j = topIdx(f);
    return [k, ["raise", "limp", "fold"][j], f[j], ["--raise", "--call", "--fold"][j]]; }), label);
}
function vsRow(id, keys, label) {
  const F = VS_FREQ[id]; if (!F) return "";
  return chipsHTML(keys.filter(k => F[k]).map(k => { const f = F[k], j = topIdx(f); return [k, [reHe(id), "call", "fold"][j], f[j], ["--raise", "--call", "--fold"][j]]; }), label);
}
const pfRow = (st, keys, label) => chipsHTML(keys.map(k => { const p = pfEV("push", st, k) > 0; return [k, p ? "all-in" : "fold", 100, p ? "--raise" : "--fold"]; }), label);

var LESSONS = [   // var: ui.js may route to #learn before this part of the script has run

  { id: "basics", title: "扑克基础术语", blurb: "位置、盲注、起手牌记号以及可选动作。新手前两分钟必看。",
    body: () => {
      const hand = k => `<span class="ex-cards inline">${cardsForKey(k).map(cardHTML).join("")}</span>`;
      return `<p>RangeLab 中会反复用到一些简短术语。这里集中介绍一次。随时可以点击带虚线下划线的词语查看解释，或点右上角 ? 查看完整术语表。</p>
      <h3>牌桌与位置</h3>
      <p>6-max 牌桌有 6 名玩家。按 preflop 行动顺序，各位置简称分别是：
      ${T("UTG")}、${T("HJ")}、${T("CO")}、${T("BTN", "BTN")}（庄位 Button）、${T("SB")} 和 ${T("BB")}（两个盲注位 blinds）。
      BTN 在 flop 后最后行动，是最有利的位置。</p>
      <h3>盲注与 bb</h3>
      <p>发牌前，SB 投入 0.5bb、BB 投入 1bb，让底池有值得争夺的筹码。
      这里所有下注和筹码都用 ${T("bb")}（大盲）表示：“raise 到 2.5bb”就是 2.5 个大盲。所有人初始都是 ${T("100bb")}：这就是你的 ${T("stack", "筹码量 (stack)")}。</p>
      <h3>起手牌记号</h3>
      <p>两张底牌有简写：高牌在前，同花色加 <b>s</b>（${T("suited", "suited")}），不同花色加 <b>o</b>（${T("offsuit", "offsuit")}）。
      ${T("T")} 代表 10。</p>
      <ul class="basics-hands">
        <li>${hand("AKs")}<span><b>AKs</b>：同花 A 和 K</span></li>
        <li>${hand("AKo")}<span><b>AKo</b>：杂色 A 和 K</span></li>
        <li>${hand("88")}<span><b>88</b>：口袋对 8（对子不需要 s/o）</span></li>
      </ul>
      <h3>可选动作</h3>
      <ul>
        <li><b>${T("fold", "fold（弃牌）")}</b>：放弃这手牌。</li>
        <li><b>check（过牌）</b>：无人下注时直接跳过行动。</li>
        <li><b>${T("call", "call（跟注）")}</b>：投入与当前下注相等的筹码。</li>
        <li><b>bet / raise（下注 / 加注）</b>：投入更多筹码。第一次 preflop 加注叫 ${T("open", "open")}；再加注叫 ${T("3-bet", "3-bet")}。</li>
      </ul>
      <h3>四条街</h3>
      <p>${T("preflop", "preflop")}（只有两张底牌），然后是 flop（3 张公共牌）、turn（第 4 张）和 river（第 5 张）。每一轮下注叫一条 ${T("street", "街 (street)")}。
      我们从 preflop 开始，再一步步推进到 flop 后。</p>
      <h3>Solver 与 range</h3>
      <p>RangeLab 的答案来自 ${T("solver", "solver")}：计算理论最优打法的程序。它不会去猜对手的具体两张牌，而是思考对手的 ${T("range", "range")}——即按当前行动他可能持有的全部手牌。</p>`;
    } },

  { id: "raise-first", title: "用 raise open，而不是 limp", blurb: "为什么 solver 在 SB 以外的所有位置都只用 raise 或 fold。",
    body: () => {
      const seats = ["UTG", "HJ", "CO", "BTN"].map(p => `${p} ${fq(rfiF(p).raise)}`).join("、"), sb = rfiF("SB");
      return `<p>前面所有人都 fold 到你。你可以 fold、${T("limp", "limp")}（只补齐 1bb）或 raise。
      ${(() => { const m = Math.max(...["UTG", "HJ", "CO", "BTN"].map(p => rfiF(p).limp)); return m < 1 ? "在前四个位置，solver <b>从不 limp</b>，只做 raise 或 fold。" : `在前四个位置，solver <b>几乎从不 limp</b>（最多 ${fq(m)}，${PRE().meta.rake_pct ? "有" : "无"}抽水），基本都是 raise 或 fold。`; })()} 各位置 open 频率：${seats}。</p>
      ${rfiRow("CO", ["AA", "AJo", "KTo", "76s", "Q8o", "J4o"], "CO 位：")}
      <h3>为什么 raise 优于 limp</h3>
      <ul>
        <li><b>可以直接赢下底池。</b>raise 到 2.5bb 经常逼走所有对手，直接收下 1.5bb 盲注；limp 几乎做不到。</li>
        <li><b>掌握主动权。</b>Flop 后，加注者的小额 ${T("c-bet", "c-bet")} 能赢下大量底池。</li>
        <li><b>不给对手便宜看 flop。</b>limp 会让身后玩家便宜入池，或者直接 raise 逼你弃牌。</li>
        <li><b>拿好牌做大底池。</b>你愿意玩的牌平均质量高于随机牌，当然希望底池更大。</li>
      </ul>
      ${thumb("无人 open？直接 raise 或 fold。除了 SB 之外，不要 limp。")}
      <h3>唯一例外：SB</h3>
      <p>SB 后只剩 BB，而且 BB ${T("closes the action", "关闭行动")}。你已经投入 0.5bb，limp 只需要再补 0.5bb。
      因此在这里 solver 约 ${fq(sb.limp)} limp、约 ${fq(sb.raise)} raise。</p>
      ${rfiRow("SB", ["AA", "KTo", "Q5s", "J7o", "93o"], "SB 位：")}
      ${rfiEx("UTG", "A9o", `身后还有 5 名玩家，所以 solver 对 A9o 混合处理：主要是 raise，偶尔 fold。弱 A 容易被 ${T("dominated", "压制 (dominated)")}：双方都中 A 时踢脚更大的赢。`)}
      ${rfiEx("BTN", "Q5s", "BTN 只剩两个盲注，且 flop 后最后行动，连 Q5s 都可以 open raise。")}
      ${rfiEx("SB", "KTo", "单挑 BB 时，KTo 经常选择 limp：够好看 flop，但面对 BB 可能 3-bet 时不太想 raise。")}
      ${practice("练习：无人 open", { mode: "rfi" })}`;
    } },
  { id: "position", title: "位置优势：为什么 BTN 玩得最宽", blurb: "越靠后行动的位置，可以 open 的手牌越多。",
    body: () => `<p>${T("position", "位置 (position)")} 指在对手之后行动。BTN 在 flop 后每条 ${T("street", "街")} 都最后行动，能先看对手动作再做决定。
      这个优势非常大，因此 solver 在 BTN open 的 ${T("range", "range")} 远宽于 UTG：</p>
      <div class="pbars">${["UTG", "HJ", "CO", "BTN", "SB"].map(p => `<div class="bar"><span>${p}</span><div class="track"><div class="fill" style="width:${rfiF(p).raise + rfiF(p).limp}%"></div></div><b>${fq(rfiF(p).raise + rfiF(p).limp)}</b></div>`).join("")}</div>
      <p>同时，身后剩余玩家更少，碰到强牌的概率也更低。</p>
      <p>同样的手牌，两个位置：</p>
      ${rfiRow("UTG", ["A5s", "KTo", "Q9s", "76s", "A8o"], "UTG：")}
      ${rfiRow("BTN", ["A5s", "KTo", "Q9s", "76s", "A8o"], "BTN：")}
      ${thumb(`位置越靠后，open 越宽：UTG 约 ${fq(rfiF("UTG").raise)}，BTN 约 ${fq(rfiF("BTN").raise)}。`)}
      ${rfiEx("UTG", "KTo", "身后还有 5 名玩家。一旦遭遇 raise，KTo 常常输给更大的 K 或 A，因此 fold。")}
      ${rfiEx("CO", "KTo", "往后移两个位置，同一手牌就是明确 raise：身后玩家更少，且经常有位置优势。")}
      ${practice("练习：各位置 open", { mode: "rfi" })}` },
  { id: "three-or-fold", title: "面对 raise：3-bet 或 fold", blurb: "为什么不在盲注位时，solver 面对 open 几乎从不只 call。",
    body: () => {
      const btn = vsF("BTN_vs_CO"), bb = vsF("BB_vs_BTN"), sb = vsF("SB_vs_BTN");
      return `<p>有人 open 了，你在 HJ、CO 或 BTN。solver 几乎从不在这里 call。
      BTN 面对 CO open 时，大约 ${btn ? fq(btn.threebet) : "10%"} 做 ${T("3-bet", "3-bet")}，${btn && btn.call < 0.5 ? "从不 call" : `仅约 ${btn ? fq(btn.call) : "极少"} call`}。</p>
      ${vsRow("BTN_vs_CO", ["AA", "AQs", "A5s", "77", "98s", "KJo"], "BTN：")}
      <h3>为什么不 call？</h3>
      <ul>
        <li><b>盲注位还在身后。</b>他们可以 ${T("squeeze", "squeeze")}，让你的 call 白白浪费。</li>
        <li><b>3-bet 可以直接收池。</b>open 者面对 3-bet 会 fold 掉很多牌。</li>
        <li><b>${T("rake", "抽水 (rake)")}。</b>平台从底池抽水（5%，封顶 3bb），会把边缘的 call 变成亏损。</li>
        <li><b>保持主动权</b>，被 call 时翻后依然好打。</li>
      </ul>
      ${thumb("不在盲注位面对 open？优先 3-bet 或 fold。call 主要留给 BB。")}
      <h3>盲注位不同</h3>
      <p>BB 已经投入 1bb，而且 ${T("closes the action", "关闭行动")}：赔率好，身后没人能 squeeze。
      面对 BTN open，BB 约 ${bb ? fq(bb.call) : "很多"} call，约 ${bb ? fq(bb.threebet) : "部分"} 3-bet。
      而 SB 只 call 约 ${sb ? fq(sb.call) : "很少"}，因为 BB 在身后还能 squeeze。</p>
      ${vsRow("BB_vs_BTN", ["AQs", "K9o", "76s", "A2o", "J4s", "83o"], "BB：")}
      ${vsEx("BTN_vs_CO", "77", "BTN 的中等口袋对。call 会给盲注位 squeeze 机会；3-bet 经常直接赢下底池。")}
      ${vsEx("BTN_vs_CO", "98s", "可玩性不错，但拿来 3-bet 太弱，这里又几乎不 call，所以 fold。")}
      ${vsEx("BB_vs_BTN", "K9o", "在 BB 同类手牌就是轻松 call：你已投入 1bb 且关闭行动。")}
      ${practice("练习：面对 raise", { mode: "vs" })}`;
    } },
  { id: "pot-odds", title: "pot odds：需要赢多少", blurb: "call 的价格，以及为什么 BB 防守这么宽。",
    body: () => `<p>${T("pot odds", "pot odds")} 回答一个问题：我至少需要赢多少次，这个 call 才划算？
      <b>你的 call ÷ call 后的总底池。</b></p>
      <h3>例子：BB 面对 BTN open</h3>
      <p>BTN open 到 2.5bb，SB fold。当前底池：2.5 + 0.5 + 1 = 4bb。你再补 1.5bb，总底池变成 5.5bb。
      所需胜率：1.5 ÷ 5.5 = <b>27%</b>。</p>
      ${potPic(4, 1.5)}
      <p>面对宽的 BTN ${T("range", "range")}，绝大多数手牌都有超过 27% 的 ${T("equity", "equity")}，所以 BB 防守很宽。
      极弱的牌依然要 fold：翻后不利位置让它们的实际胜率打折。</p>
      ${vsRow("BB_vs_BTN", ["A2o", "K5s", "T7o", "J4s", "72o"], "BB：")}
      <h3>例子：flop 后下注</h3>
      <p>底池 24bb，对手下注 16bb（2/3 底池）。池中现有 40bb。你补 16bb，总底池变成 56bb。需要 16 ÷ 56 = <b>29%</b>。</p>
      ${potPic(40, 16)}
      <h3>按押注比例记赔率</h3>
      <p>决定赔率的只有下注与底池的比例，与底池绝对大小无关。半池需要 25%，2/3 池需要 29%，满池需要 33%：</p>
      ${numBars([["¼ 底池", 17], ["⅓ 底池", 20], ["½ 底池", 25], ["⅔ 底池", 29], ["¾ 底池", 30], ["满池", 33], ["2× 底池", 40]], "--call")}
      ${thumb("下注越大，赔率越贵：半池 4 次赢 1 次回本，满池 3 次赢 1 次回本。")}
      ${vsEx("BB_vs_BTN", "A2o", "虽然是弱 A，但面对宽 BTN range 胜率高于 27%，选择 call。")}
      ${vsEx("BB_vs_BTN", "J4s", "即使价格不错，J4s 胜率依然太低，solver 大多 fold。")}
      ${practice("练习：pot odds 测验", { tab: "math", mathMode: "odds" })}` },
  { id: "quick-math", title: "速算：拿听牌 call 还是 fold", blurb: "数 outs、用 4-2 法则，然后与底池赔率比较。",
    body: () => `<p>你拿着 ${T("draw", "听牌 (draw)")} 面对下注，只需比较两个数字：你<b>中牌概率</b> vs 你<b>所需胜率</b>。
      中牌概率更高就 call，否则 fold。</p>
      <h3>1. 数 outs</h3>
      <p>${T("outs", "outs")} 是能让你成牌的剩余牌张。例如 8♠7♠ 在 9♠6♦2♠ 上有同花听牌（黑桃）和顺子听牌（10 或 5）。</p>
      <ul>
        <li>${T("gutshot", "卡顺 (gutshot)")}（如 9-8-6-5 需要 7）：<b>4</b> outs</li>
        <li>${T("open-ended", "两头顺 (open-ended)")}（如 9-8-7-6）：<b>8</b> outs</li>
        <li>同花听牌（flush draw）：<b>9</b> outs</li>
        <li>同花听牌 + 两头顺双听牌：<b>15</b> outs</li>
      </ul>
      <h3>2. 从 outs 算中牌概率</h3>
      <p>${T("rule of 4 and 2", "4-2 法则")}：剩 1 张牌时 outs × <b>2</b>；剩 2 张牌且保证全看到时 outs × <b>4</b>。</p>
      ${numBars([["卡顺 4", 8, "8% · 16%"], ["两头顺 8", 16, "16% · 32%"], ["同花 9", 18, "18% · 36%"], ["双听牌 15", 30, "30% · 60%"]], "--good")}
      <p>只有确定能看到<i>两张</i>牌（例如对手 all-in）时才能乘 4。如果 turn 上对手还能继续下注，就只能乘 2。</p>
      <h3>3. 底池赔率</h3>
      <p>回顾上一课：半池需要 25%，2/3 池需要 29%，满池需要 33%。</p>
      <h3>例子</h3>
      <ul>
        <li><b>Flop 同花听牌，面对半池下注。</b>需要 25%，实际 9 × 2 = 18%。纯按赔率应该 fold。</li>
        <li><b>同上，但对手 all-in。</b>两张牌全发出：9 × 4 = 36% &gt; 25%，call。</li>
        <li><b>Turn 同花听牌，面对 1/4 池下注。</b>需要 17%，实际 18%，call。</li>
        <li><b>卡顺听牌面对 2/3 池下注。</b>8% vs 29%，fold。</li>
      </ul>
      <p>击中后还可能赢下后续下注，这叫 ${T("implied odds", "潜在赔率 (implied odds)")}，因此 solver 有时会用差一点赔率的听牌 call。</p>
      ${thumb("outs × 2 对比底池赔率。剩 1 张牌时，同花听牌大约能跟 1/4 池；面对更大的下注需要潜在赔率或 all-in。")}
      ${practice("练习：call 还是 fold", { tab: "math", mathMode: "dec" })}` },
  { id: "ev", title: "期望值 (EV)", blurb: "概率乘以结果再相加：这个 call 平均下来划算吗？",
    body: () => `<p>${T("EV", "EV（期望值）")} 是一个动作的<i>平均</i>收益。把每种结果的“概率 × 赢/输金额”相加即可。
      大于 0 长期盈利，小于 0 长期亏损。</p>
      <h3>例子：同花听牌，剩 1 张牌</h3>
      <p>底池 16bb，对手下注 8bb，你 call 8bb。大约 18% 击中（9 outs × 2）赢下 24bb（16 + 8）；82% 没中输掉 8bb。</p>
      ${evPic(0.18, 24, 8)}
      <p><b>EV = 0.18 × 24 − 0.82 × 8 = 4.32 − 6.56 = −2.24bb。</b>红条更长：纯按赔率应该 fold。（${T("implied odds", "潜在赔率")}可能改变结论。）</p>
      <h3>同样的听牌，对手 all-in</h3>
      <p>现在保证看两张牌，中牌率约 36%。<b>EV = 0.36 × 24 − 0.64 × 8 = 8.64 − 5.12 = +3.52bb。</b>call。</p>
      ${evPic(0.36, 24, 8)}
      <h3>EV 和 pot odds 是一回事</h3>
      <p>盈亏平衡就是 EV = 0：概率 × 24 = (1 − 概率) × 8，解得 8 ÷ 32 = <b>25%</b>，正好是我们熟悉的 ${T("pot odds", "pot odds")}。
      实际胜率高于这个数就是 +EV。</p>
      <h3>诈唬的 EV</h3>
      <p>你在 12bb 底池里下注 8bb。对手 fold 你赢 12；对手 call 你输 8。<b>EV = 弃牌率 × 12 − (1 − 弃牌率) × 8。</b>
      对手 fold 8 ÷ 20 = <b>40%</b> 时收支平衡。通用公式：在底池 P 里下注 B，需要对手弃牌率 B ÷ (P + B)。后面的“面对 c-bet 防守”就是从对手角度使用同一公式。</p>
      <h3>+EV 还是输了？</h3>
      <p>把上面的 all-in call 重复 100 次：赢 36 次共 +864bb，输 64 次共 −512bb，合计 <b>+352bb（每手 +3.52bb）。</b>单手结果有波动，长期看的是平均值。</p>
      <h3>RangeLab 中的 EV</h3>
      <p>Flop 后应用会显示<b>相比最佳动作的 EV 损失</b>。−0.40bb 表示你的动作平均比最佳动作少赢 0.40bb；0 代表完美。</p>
      ${thumb("评判决策质量，而不是单手输赢。好 call 输掉了依然是好 call。")}
      ${practice("练习：call 还是 fold", { tab: "math", mathMode: "dec" })}` },
  { id: "facing-3bet", title: "当你 open 后遭到 3-bet", blurb: "Open 后被再加注，什么时候 4-bet、call 或 fold。",
    body: () => {
      const a = vs3F("UTG_vs_BTN"), b = vs3F("BTN_vs_BB");
      return `<p>你 open 后，身后的玩家做了 3-bet。solver 大约会用一半左右的 open range 继续：
      UTG 面对 BTN 3-bet 时，约 ${a ? fq(a.fourbet) : "~15%"} 做 ${T("4-bet", "4-bet")}，约 ${a ? fq(a.call) : "~50%"} 做 call。</p>
      ${vsRow("UTG_vs_BTN_3B", ["AA", "KK", "AKs", "QQ", "AKo", "TT", "A5s", "76s", "AJo", "KJo"], "UTG：")}
      <ul>
        <li><b>4-bet</b> 最强的牌：AA、KK，偶尔 QQ 和 AKs，想做大底池。</li>
        <li><b>call</b> Flop 后可玩性好的牌：同花 A、${T("suited connectors", "同花连张")}（如 76s）、中等口袋对。你已投入 2.5bb，赔率不错。</li>
        <li><b>fold</b> 容易被压制的弱杂色高牌，如 AJo 和 KJo。它们常常 ${T("dominated", "被压制 (dominated)")}：对手 3-bet range 里经常有 AQ、AK。</li>
      </ul>
      <p>BTN 面对 BB 3-bet 时会 call 很多牌，因为翻后有位置优势。</p>
      ${thumb("面对 3-bet：最强牌 4-bet，同花连张和对子 call，弱杂色高牌 fold。")}
      ${vsEx("UTG_vs_BTN_3B", "AKo", "虽然强，但 UTG 面对 3-bet 时 solver 大多 call AKo，只用部分频率 4-bet，从而保护跟注 range。")}
      ${vsEx("UTG_vs_BTN_3B", "AJo", "很好的 open 牌，但面对 3-bet 很难打：对手常有 AQ 或 AK。直接 fold。")}
      ${vsEx("BTN_vs_BB_3B", "76s", "翻后全程有利位置，同花连张是很舒服的 call，击中顺子或同花能赢大底池。")}
      ${practice("练习：面对 3-bet", { mode: "vs3" })}`;
    } },
  { id: "mixing", title: "为什么 solver 会混合打法", blurb: "有些牌会用两种方式处理，RangeLab 如何给它们评分。",
    body: () => `<p>${T("solver", "solver")} 有时会对同一手牌使用两种动作，比如 65% raise、35% fold。
      这就是 ${T("mixed", "混合策略 (mixed strategy)")}：当两个动作 EV 几乎相同，且只用一种会容易被对手剥削时就会出现。</p>
      <p>对你来说，这意味着<b>两种动作都算对</b>。Preflop 只要 solver 使用频率 ≥ ${PRE_MIX}% 就判正确。真正的失误出现在 solver 几乎从不选的动作上。</p>
      <p>Flop 后，频率 ≥ ${IN_MIX}% 或最高频动作判“正确”；较罕见的动作如果损失 ≤ ${EV_CLOSE}bb 判“还不错”，否则判“失误”。</p>
      ${thumb(`只要完美策略使用频率 ≥ ${PRE_MIX}%，都可以放心使用。把精力放在避免那些“从不做”的失误上。`)}
      ${rfiEx("UTG", "76s", "Solver 在 UTG 约三分之二时间用 76s raise，其余 fold。两个动作都算正确。")}
      ${rfiEx("UTG", "KTo", "这里几乎全是 fold。在 UTG 用 KTo open 才是真正的失误。")}
      ${practice("练习：无人 open", { mode: "rfi" })}` },
  { id: "push-fold", title: "短筹码：push/fold", blurb: "15bb 或更少时，最佳打法往往是直接 all-in 或 fold。",
    body: () => `<p>当 ${T("stack", "筹码量")} 很短时，普通加注就已经投入了大量筹码。直接 ${T("all-in", "all-in")} 能给对手最大压力，而且翻后不会被诈唬。
      这里的图表是精确的 ${T("Nash", "Nash")} 均衡：SB 单挑 BB，前面全 fold。</p>
      <div class="pbars">${[5, 10, 15, 20].map(st => `<div class="bar"><span>${st}bb</span><div class="track"><div class="fill" style="width:${pfPct("push", st)}%"></div></div><b>${fq(pfPct("push", st))}</b></div>`).join("")}</div>
      <p>这是不同筹码深度下 SB 直接 all-in 的比例。筹码越短推得越宽：5bb 时盲注相对于筹码非常值钱。</p>
      ${pfRow(10, ["A2o", "K7o", "Q9o", "J8s", "T8o", "65s", "22", "93o"], "10bb：")}
      <p>BB 的 call range 比 SB 的 push range 紧得多：跟注方要冒全部筹码的风险，而且不能直接抢走盲注。</p>
      ${thumb(`SB 持有 10bb 时，大约用 ${fq(pfPct("push", 10))} 的手牌 all-in（几乎所有对子、A 和 K）；BB 面对 10bb all-in 只 call 约 ${fq(pfPct("call", 10))}。`)}
      ${practice("练习：短筹码", { mode: "pf" })}` },
  { id: "cbet", title: "Flop c-bet：何时下注与尺度", blurb: "干燥面高频小注，连张湿润面更多 check 和大注。",
    body: () => `<p>Preflop 的加注者在 flop 上继续下注称为 ${T("c-bet", "c-bet")}。下注频率和尺度取决于 ${T("flop texture", "牌面结构")}。</p>
      <h3>高牌干燥面：高频小注</h3>
      <p>在 K♠7♥2♦ 上，加注者拥有比 BB 多得多的 K 和大对子（BB 翻前会用最强牌 3-bet）。一个很小的下注就足以逼走大量弱牌。</p>
      ${flopEx("BTN_BB", "Ks7h2d", "CHECK", (sh, node) => `BTN 在这里大约用 ${fq(node.a.reduce((t, a, j) => t + (a.startsWith("BET") ? sh[j] : 0), 0))} 的 range 下注，主要用小注。`)}
      <h3>中等连张面：更多 check，下注更大</h3>
      <p>在 9♠8♥7♦ 上，BB 的防守 range 击中非常多：顺子、两对和各种听牌。加注者需要大幅增加 check，只有在极强牌和好听牌时才下大注。</p>
      ${flopEx("BTN_BB", "9s8h7d", "CHECK", (sh, node) => `在这里 BTN 大约 check ${fq(sh[node.a.indexOf("CHECK")])} 的 range，和上面的 K 面形成鲜明对比。`)}
      ${thumb("高牌干燥面：高频小注。低中连张面：多 check，下注就打大。")}
      ${practice("练习：flop 后", { mode: "post" })}` },
  { id: "defend", title: "面对 c-bet：防守多少", blurb: "弃牌太多会让对手任意两张牌都盈利。最小防守频率（MDF）解析。", body: null },
  { id: "bet-size", title: "下注尺度：打小还是打大？", blurb: "为什么 solver 在某些牌面下 1/3 底池，在另一些牌面下 3/4 底池。",
    body: () => `<p>Flop 练习中加注者通常有两个尺度：约 1/3 底池和约 3/4 底池。选择取决于整个 range 领先的程度。</p>
      <ul>
        <li><b>小注</b>：当你的整体 range 明显领先时，用很多手牌便宜下注。常见于高牌、干燥、公对面（K-7-2、K-K-5）。</li>
        <li><b>大注</b>：当你的 range ${T("polarized", "两极化 (polarized)")} 时，极强牌和听牌下注，中等牌 check。常见于中等连张面（8-7-4、9-8-5）。</li>
      </ul>
      ${flopEx("BTN_BB", "KsKh5s", "CHECK", (sh, node) => `在 K-K-5 上，BTN 大约下注 ${fq(node.a.reduce((t, a, j) => t + (a.startsWith("BET") ? sh[j] : 0), 0))} 的 range，基本全用小注：BB 在这里很少有 K。`)}
      ${flopEx("BTN_BB", "8s7h4d", "CHECK", (sh, node) => { const b = node.a.map((a, j) => [a, sh[j]]).filter(x => x[0].startsWith("BET")); return `在 8-7-4 上 BTN 约 ${fq(sh[node.a.indexOf("CHECK")])} 选择 check，下注时则偏好大注：${fq(b.length > 1 ? b[1][1] : 0)} 大注，${fq(b[0] ? b[0][1] : 0)} 小注。`; })}
      ${thumb("很多牌都要下注：用小注。少数极强牌/听牌下注：用大注。")}
      ${practice("练习：面对 check", { mode: "post", postKinds: ["vsCheck"] })}` },
  { id: "which-hands", title: "哪些牌该下注：价值、诈唬与 check", blurb: "同一个牌面，四手不同的牌，四种不同的理由。",
    body: () => `<p>下注 range 里主要有两类牌：${T("value bet", "价值下注")}希望更弱的牌 call；${T("bluff", "诈唬")}希望更好的牌 fold。
      最好的诈唬是带听牌的 ${T("semi-bluff", "半诈唬")}：即使被 call 仍有机会改进。中等牌力大多 check。</p>
      ${flopHandEx("BTN_BB", "Ks7h2d", "CHECK", "KdQd", `顶对带好 ${T("kicker", "kicker")}（Q）。更弱的 K 和 7 会 call，因此做价值下注，主要用小注。`)}
      ${flopHandEx("BTN_BB", "Ks7h2d", "CHECK", "JsTs", `没成对，但有两张 ${T("overcard", "高牌")} 压过 7、${T("backdoor draw", "后门")}顺子和（借助牌面 K♠）后门同花听牌。它几乎总是下注：能继续改进的优质诈唬。`)}
      ${flopHandEx("BTN_BB", "Ks7h2d", "CHECK", "AcQc", `A 高牌本身就领先很多会弃牌的弱牌。完美策略一半多一点时间 check 保留 ${T("showdown", "摊牌")} 价值，其余时间下小注。`)}
      ${flopHandEx("BTN_BB", "Ks7h2d", "CHECK", "5c4c", "摊牌赢率很低，也没有什么后门听牌，直接 check 放弃。诈唬应该留给像 J♠T♠ 这样有发展空间的牌。")}
      ${thumb("想被跟注的牌和有发展空间的听牌下注；乐意免费看牌摊牌的中等牌 check。")}
      ${practice("练习：面对 check", { mode: "post", postKinds: ["vsCheck"] })}` },
  { id: "check-raise", title: "BB 的 check-raise", blurb: "防守方多久反击一次，以及在哪些牌面上。",
    body: () => `<p>BB 在 flop 后先行动。他 check，加注者下注，此时 BB 可以 fold、call 或 ${T("check-raise", "check-raise")}。
      强牌和好听牌的加注会阻止加注者随意用任意两张牌下注。</p>
      <p>BB 在<b>低牌连张面</b>上 check-raise 最多（非常契合他的宽防守 range：两对、set、顺子听牌）；在<b>高牌面</b>上最少（加注者拥有更多大对子和高牌）。</p>
      ${flopEx("BTN_BB", "6s5h2h", "CHECK/BET 2.000000", (sh, node) => `在 6-5-2 上，BB 面对小注约有 ${fq(sh[node.a.findIndex(a => a.startsWith("RAISE"))] || 0)} 的 range 选择 check-raise。`)}
      ${flopEx("BTN_BB", "AsKh6d", "CHECK/BET 2.000000", (sh, node) => `在 A-K-6 上他只有约 ${fq(sh[node.a.findIndex(a => a.startsWith("RAISE"))] || 0)} 选择加注：BTN 拥有绝大多数 A 和 K。`)}
      ${thumb("低牌连张面多 check-raise；A/K 高牌面主要 call 或 fold。")}
      ${practice("练习：面对 bet", { mode: "post", postKinds: ["vsBet"] })}` },
  { id: "three-bet-pots", title: "3-bet 底池：3-bet 方掌握主动", blurb: "当 BB 3-bet 被 BTN call 后，BB 通常率先高频 c-bet。",
    body: () => `<p>Preflop 最后加注的一方通常拥有更强的 range，即使处于不利位置。BB 3-bet BTN 被 call 后，flop 上 BB 经常率先下注。</p>
      <p>此时底池相对筹码已经很大：池中约 22bb，双方后手约 89bb ${T("stack", "筹码")}，一个小注就能制造巨大压力。</p>
      ${numBars([["底池", 22 / 111 * 100, "22bb"], ["双方后手", 89 / 111 * 100, "89bb"]], "--fold")}
      ${flopEx("BTN_BB_3B", "Ks7h3s", "", (sh, node) => `在 K-7-3 上，BB 大约用 ${fq(node.a.reduce((t, a, j) => t + (a.startsWith("BET") ? sh[j] : 0), 0))} 的 range 下注。`)}
      ${flopEx("BTN_BB_3B", "9s8h5d", "", (sh, node) => `即使在更利好跟注方的 9-8-5 上，他依然下注约 ${fq(node.a.reduce((t, a, j) => t + (a.startsWith("BET") ? sh[j] : 0), 0))}，且更常使用大尺度。`)}
      ${thumb("你是 preflop 最后加注者？你掌握主动：通常率先且高频下注。")}
      ${practice("练习：3-bet 底池", { mode: "post", postSpots: ["BTN_BB_3B"] })}` },
  { id: "textures", title: "公对面与单色面", blurb: "两种显著改变 c-bet 策略的牌面结构。",
    body: () => `<p><b>公对面（带对子的 flop）</b>很少击中任何一方，所以加注者保持主动并下小注。像 K-K-5 这种高对子面下注很频；像 9-9-2 这种更利好 BB 的中对子面下注会少很多。</p>
      <p><b>单色面（三张同花色）</b>：任何拿同花色的手牌都有听牌，部分人已经成了同花。双方 range 差距缩小，加注者会更多 check。</p>
      ${flopEx("BTN_BB", "9s9h2s", "CHECK", (sh, node) => `在 9-9-2 上 BTN 下注约 ${fq(node.a.reduce((t, a, j) => t + (a.startsWith("BET") ? sh[j] : 0), 0))}，几乎全是小注。`)}
      ${flopEx("BTN_BB", "Js9s3s", "CHECK", (sh, node) => `在单色 J-9-3 上，BTN 大约有 ${fq(sh[node.a.indexOf("CHECK")])} 选择 check。`)}
      ${thumb("公对面：高频小注。单色面：更多 check。")}
      ${practice("练习：flop 后", { mode: "post" })}` },
  { id: "slowplay", title: "慢打 (slowplay)：什么时候隐藏强牌", blurb: "拿到 AA 应该只 call 诱捕对手吗？看看完美策略怎么做。",
    body: () => `<p>${T("slowplay", "慢打 (slowplay)")} 是用强牌示弱（limp、call、check），希望对手入池或替你下注。
      这听起来很聪明，但往往亏钱：拿最好牌时少打进底池的筹码，就是少赢的筹码。</p>
      <h3>Preflop：几乎从不慢打</h3>
      <p>除了 SB 之外，完美策略在所有位置拿到 AA 和 KK 都会永远 raise。raise 依然会被弱牌 call、被后面的人再加注，而且如果你只 limp AA，老手很容易看穿。</p>
      ${rfiEx("UTG", "AA", "永远 raise。你是第一个行动，身后有 5 名玩家，拿最好的牌当然想做大底池。")}
      <p>唯一例外是无人 open 时的 SB：你的 limp range 里也需要包含一些强牌保护自己，否则 BB 会对你的每一次 limp 都 raise。</p>
      ${rfiEx("SB", "AA", "这里完美策略约一半时间选择 limp 来保护 limp range：如果 BB raise，AA 很乐意再加注。")}
      <h3>Flop 后：干燥面拿极强牌也要下注</h3>
      <p>在 K♠7♥2♦ 这种干燥面上似乎没什么牌能追上你，但对手也很少有牌会主动替你下注，所以完美策略会用 ${T("set", "set")} 直接下注。</p>
      ${flopHandEx("BTN_BB", "Ks7h2d", "CHECK", "7s7d", "77 set：BTN 每次都会下注，弱 K 和 7 都会支付。")}
      ${flopHandEx("BTN_BB", "Ks7h2d", "CHECK/BET 2.000000", "2s2c", "在 BB 面对小注，set 不只是 call，而是直接 raise 做大底池。")}
      <p><b>什么时候适合慢打：</b>面对过度激进、爱替你下注的对手时。即使在 GTO 中慢打也只是小比例使用。</p>
      ${thumb("拿到强牌？bet 或 raise。只在面对爱替你下注的对手时考虑慢打。")}
      ${practice("练习：flop 后", { mode: "post" })}` },
  { id: "weak-players", title: "对抗较弱的玩家", blurb: "完美策略是安全的默认选项，当牌桌出现明显漏洞时该如何剥削。",
    body: () => `<p>RangeLab 默认对手也打 GTO，这是最安全的基准——没人能长期击败它。
      但实战牌桌上有很多重复犯错的玩家，最大的盈利往往来自针对性调整。以下建议<b>不是</b> solver 结果，而是实战经验；只在确认对手反复犯某种错误时使用。</p>
      <ul>
        <li><b>过度跟注（${T("calling station", "跟注站")}）：</b>停止诈唬。强牌下注更大、更频繁，顶对可以打三条街价值。</li>
        <li><b>过度弃牌：</b>多诈唬，在干燥面多用小 c-bet；遇到反击果断放弃。</li>
        <li><b>过度激进/爱加注：</b>拿强牌多 check 诱捕让他下注；用更多中等牌（如中对）跟注到摊牌。</li>
        <li><b>Preflop 玩太松：</b>拿强牌 open 更大（3bb 或 4bb），少用投机小同花跟他打多人池。</li>
        <li><b>Preflop 太紧：</b>更频繁地偷盲；一旦他终于 raise，果断弃掉边缘牌。</li>
      </ul>
      ${thumb("以 GTO 为基准，每次只针对一个明显漏洞做调整。不确定时就回到 GTO。")}` },
  { id: "turn-cards", title: "Turn：哪张牌利好哪一方", blurb: "每发出一张新牌都会改变双方的范围优势，下注频率也随之变化。",
    body: () => `<p>Flop 双方都 check 后，两边的 range 依然很宽。Turn 牌决定了谁更占优势：A 和 K 主要利好 preflop 加注者；低中牌以及成顺、成花的牌则更利好防守方（他有更多小对子、${T("suited connectors", "同花连张")}和听牌）。</p>
      <p>完美策略会顺应这一点：谁被 turn 牌帮助得更多，谁就下注更频繁。</p>
      ${turnEx("BTN_BB", "Ks7h3s", "", ["Ts", "9s", "5h", "Kd", "Ad"], "BB 在 K♠ 7♥ 3♠ turn 上领打频率", rows => `BB 在 10♠ 上约下注 ${fq(rows[0][2])}，但在 A♦ 上仅约 ${fq(rows[rows.length - 1][2])}：A 和 K 更属于 BTN。`)}
      ${turnEx("BTN_BB", "Ks7h3s", "CHECK", ["Kh", "As", "5h", "7s"], "BB check 后 BTN 在 turn 上下注频率", rows => `再发一张 K 时 BTN 约下注 ${fq(rows[0][2])}，公对 7 时约下注 ${fq(rows[rows.length - 1][2])}。`)}
      ${thumb("每张 turn 牌发出来，先问“这张牌帮到了谁的 range？”，再看自己的底牌。")}
      ${practice("去玩一手完整手牌", { mode: "hand" })}` },
  { id: "full-hand", title: "Turn 与 River：range 不断收缩", blurb: "每个动作都在传递信息，以及完整手牌模式的运作方式。",
    body: () => `<p>每一次行动都会缩小 range。call 了 flop 下注的玩家很少完全空气；连续 check 两次的玩家也很少拿超强牌。</p>
      <ul>
        <li><b>Turn：</b>完成听牌的牌利好跟注方；高牌通常利好 preflop 加注者。</li>
        <li><b>River：</b>不再发牌，听牌要么成了要么破产。下注变得高度 ${T("polarized", "两极化")}：极强牌和诈唬下注，中等牌力 check。</li>
      </ul>
      ${thumb("River 拿到中等牌力，优先 check；拿到极强牌或毫无摊牌价值的空气牌，再考虑下注。")}
      <p>在<b>完整手牌</b>模式中，flop 和 turn 来自预计算的 solver 数据，river 则在发出瞬间由你的设备实时求解。对手会按照 solver 的方式打自己的真实手牌。</p>
      ${practice("去玩一手完整手牌", { mode: "hand" })}` },
];
LESSONS.find(l => l.id === "defend").body = () => `<p>如果弃牌太多，对手就可以用任意两张牌下注获利。在底池 P 里下注 B，当弃牌率高于 B ÷ (P + B) 时诈唬就盈利。</p>
      <p>例如面对 5.5bb 底池下注 4bb（73% 池），诈唬需要 4 ÷ 9.5 = 42% 弃牌率。因此你至少要继续（call 或 raise）约 <b>58%</b> 的 range——这就是 ${T("minimum defense", "最小防守频率 (MDF)")}。不同尺度如下：</p>
      ${numBars([["⅓ 底池", 75], ["½ 底池", 67], ["¾ 底池", 57], ["满池", 50], ["2× 底池", 33]], "--call")}
      <p>这只是起点而非死规定。BB 的 range 整体偏弱（最强牌翻前 3-bet 了），所以 solver 会多弃一点。
      更重要的是<i>用哪些牌继续</i>：对子、听牌、带${T("backdoor draw", "后门听牌")}的${T("overcard", "高牌")}，而不是毫无关联的垃圾高牌。</p>
      ${thumb("面对半池至少防守约 2/3 的 range，面对满池防守约一半。优先保留能赢或能改进的牌。")}
      ${flopEx("BTN_BB", "Ks7h2d", "CHECK/BET 4.000000", (sh, node) => { const fi = node.a.indexOf("FOLD"); return `在这个干燥 K 高牌面面对大注，BB 大约会 fold 掉 ${fq(fi >= 0 ? sh[fi] : 0)} 的 range，其余继续防守。`; })}
      ${flopEx("BTN_BB", "9s8h7d", "CHECK/BET 4.000000", (sh, node) => { const fi = node.a.indexOf("FOLD"); return `在 9-8-7 上他只 fold 约 ${fq(fi >= 0 ? sh[fi] : 0)}，因为大量防守牌是顺子、两对和顺子听牌，所以他也会更频繁加注。`; })}
      ${practice("练习：面对 bet", { mode: "post", postKinds: ["vsBet"] })}`;

function renderLearn() {
  const id = location.hash.split("/")[1], lesson = LESSONS.find(l => l.id === id), box = $("#learnBody");
  document.querySelectorAll("#learnSeg button").forEach(b => b.setAttribute("aria-pressed", b.dataset.m === "lessons"));
  if (id === "hands" && HANDS.length) { if (window.RP_READY) renderHands(location.hash.split("/")[2]); return; }   // replay.js, loaded after this file
  if (!lesson) {
    $("#learnTitle").textContent = "学习"; $("#learnSub").hidden = false;
    box.innerHTML = (HANDS.length ? `<a class="handscard" href="#learn/hands"><b>例手回放</b><small>逐街查看经典手牌与教学例手：每个玩家的底牌、胜率以及完美策略。</small></a>` : "")
      + `<ol class="lessons">${LESSONS.map((l, i) => `<li><a href="#learn/${l.id}"><span class="ln">${i + 1}</span><span><b>${l.title}</b><small>${l.blurb}</small></span></a></li>`).join("")}</ol>`;
    return;
  }
  const i = LESSONS.indexOf(lesson), next = LESSONS[i + 1];
  $("#learnTitle").textContent = lesson.title; $("#learnSub").hidden = true;
  box.innerHTML = `<a class="back" href="#learn">‹ 全部课程</a><article class="lesson">${lesson.body()}</article>`
    + (next ? `<a class="nextlesson" href="#learn/${next.id}">下一课：${next.title} ›</a>` : "");
}
$("#learnBody").addEventListener("click", e => {
  const b = e.target.closest(".practice"); if (!b) return;
  const set = JSON.parse(b.dataset.set);
  if (set.tab) { if (set.mathMode) S.mathMode = set.mathMode; save(); location.hash = "#" + set.tab; return; }
  if (set.mode === "hand" && !(window.FH && FH.index)) set.mode = "post";
  if (set.postKinds) S.postKinds = set.postKinds.filter(k => POST_KINDS_PRESENT.includes(k));
  if (set.postSpots) S.postSpots = set.postSpots.filter(k => POST_SPOTS_PRESENT.includes(k));
  if (!S.postSpots.length) S.postSpots = POST_SPOTS_PRESENT.slice();
  if (!S.postKinds.length) S.postKinds = POST_KINDS_PRESENT.slice();
  location.hash = "#train"; startDrill(set.mode);
});
$("#learnSeg").addEventListener("click", e => { const b = e.target.closest("[data-m]"); if (b && b.dataset.m === "charts") location.hash = "#charts"; else if (b) location.hash = "#learn"; });
$("#chartsSeg").addEventListener("click", e => { const b = e.target.closest("[data-m]"); if (b && b.dataset.m === "lessons") location.hash = "#learn"; });
if ((location.hash.slice(1).split("/")[0]) === "learn") renderLearn();
