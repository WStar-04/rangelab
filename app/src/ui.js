// ===== Solver preflop (GTOpen) =====
// With app/src/preflop_data.js embedded, its frequencies replace the hand-written charts (core.js applyPreflop).
// Two solves can be embedded: with 5% rake (PREFLOP) and without (PREFLOP_NORAKE); the player picks in Options.
const PRE_SETS = { "5": typeof PREFLOP !== "undefined" ? PREFLOP : null, "0": typeof PREFLOP_NORAKE !== "undefined" ? PREFLOP_NORAKE : null };
const savedRake = (() => { try { return JSON.parse(localStorage.getItem("rangelab.v1") || "{}").rake; } catch (e) { return null; } })();
let PRE_DATA = PRE_SETS[savedRake] || PRE_SETS["5"];
const PRE_SOLVED = !!PRE_DATA && applyPreflop(PRE_DATA);
function setRake(r) {
  if (!PRE_SETS[r] || PRE_DATA === PRE_SETS[r]) return;
  PRE_DATA = PRE_SETS[r]; S.rake = r; applyPreflop(PRE_DATA); save();
}
const limpsFrom = pos => !!RFI_FREQ[pos] && ALL_KEYS.some(k => RFI_FREQ[pos][k][1] >= PRE_MIX);
// the spot in words, no numbers (the bars show the shares; handWhy says why for this hand)
const seatWho = pos => `${pos} 玩家`;
const vsContext = id => { const sp = VS[id], who = seatWho(sp.opener);
  if (VS_REASON[id]) return VS_REASON[id];
  if (sp.re4) return `你 3-bet 了，${who} 4-bet 回击。现在只有非常强的牌能继续。`;
  if (sp.re) return `你 open 后，${who} re-raise 了。保留最强的牌和 flop 后可玩性好的牌，其余 fold。`;
  return sp.hero === "BB" ? `${who} open 了。在 BB 你已经投入 1bb 且关闭行动，因此防守很多手牌。`
    : `${who} open 了。你后面还有玩家可能 raise，因此很少 call：大多数牌选择 3-bet 或 fold。`; };
// spot texts for facing-a-raise spots without a hand-written explanation
const vsReason = id => VS_REASON[id] || (() => { const sp = VS[id], st = vsStats(id);
  const who = seatWho(sp.opener);
  if (sp.re4) {                                         // shares of the hands the hero 3-bet
    const b3 = VS_FREQ[sp.hero + "_vs_" + sp.opener] || {};
    let o = 0, five = 0, call = 0;
    ALL_KEYS.forEach(k => { const w = combosOf(k) * ((b3[k] || [0])[0]) / 100, f = VS_FREQ[id][k]; o += w; five += w * f[0] / 100; call += w * f[1] / 100; });
    const pc = x => Math.round(o ? x / o * 100 : 0);
    return `${who} open 到 ${sp.openTo}bb，你 3-bet 到 ${sp.heroTo}bb，他 4-bet 到 ${sp.facing}bb。在你这里用来 3-bet 的手牌中，完美策略大约 ${pc(five)}% 做 5-bet，${pc(call)}% 做 call，其余 fold。`;
  }
  if (sp.re) {                                          // shares of the hands the opener actually opened
    let o = 0, four = 0, call = 0;
    ALL_KEYS.forEach(k => { const w = combosOf(k) * ((RFI_FREQ[sp.hero] || {})[k] || [100])[0] / 100, f = VS_FREQ[id][k]; o += w; four += w * f[0] / 100; call += w * f[1] / 100; });
    const pc = x => Math.round(o ? x / o * 100 : 0);
    return `你 open 到 ${sp.openTo}bb，${who} 3-bet 到 ${sp.facing}bb。在你这里会 open 的手牌中，完美策略大约 ${pc(four)}% 做 4-bet，${pc(call)}% 做 call，其余 fold。`;
  }
  return `${who} open 了。你防守约 ${Math.round(st.defend)}% 的手牌：3-bet 约 ${Math.round(st.three)}%，call 约 ${Math.round(st.call)}%。`; })();

// ===== Short-stack data (heads-up Nash, SB vs BB, no antes) =====
const PF_STACKS = [5, 8, 10, 12, 15, 20];
const PF_CLOSE = 0.08; // bb; closer than this, both plays count as fine
const pfEV = (role, st, key) => NASH[st][role][ALL_KEYS.indexOf(key)];
// where a borderline hand stops being borderline: "65o is right on the edge at 8bb: a clear fold at 12bb or more."
function pfEdge(role, st, key) {
  const act = role === "push" ? "all-in" : "call", evs = PF_STACKS.map(x => [x, pfEV(role, x, key)]);
  const yes = evs.filter(([, e]) => e >= PF_CLOSE).map(([x]) => x), no = evs.filter(([, e]) => e <= -PF_CLOSE).map(([x]) => x), parts = []; // same line as grading: within PF_CLOSE is "either"
  if (yes.length) parts.push(`${Math.max(...yes)}bb 或更少时明确 ${act}`);
  if (no.length) parts.push(`${Math.min(...no)}bb 或更多时明确 fold`);
  return `${key} 在 ${st}bb 恰好处于临界点` + (parts.length ? `：${parts.join("，")}。` : "。");
}
function pfPct(role, st) { let c = 0; ALL_KEYS.forEach(k => { if (pfEV(role, st, k) > 0) c += combosOf(k); }); return c / 1326 * 100; }
function samplePf(roles, stacks) {
  const role = roles[Math.floor(Math.random() * roles.length)], st = stacks[Math.floor(Math.random() * stacks.length)];
  const near = ALL_KEYS.filter(k => Math.abs(pfEV(role, st, k)) < 0.6);
  const key = Math.random() < 0.6 && near.length ? weightedKey(near) : weightedKey(ALL_KEYS);
  return { role, stack: st, key };
}
function withSeed(seed, fn) {
  const orig = Math.random; let a = seed >>> 0;
  Math.random = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  try { return fn(); } finally { Math.random = orig; }
}
const dayStr = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

// ===== Storage =====
const STORE_KEY = "rangelab.v1";
const TIP_HANDS = 15;
function freshStats() {
  return { pre: { n: 0, c: 0 }, eq: { n: 0, c: 0 }, odds: { n: 0, c: 0 }, dec: { n: 0, c: 0 },
    pos: Object.fromEntries(POSITIONS.map(p => [p, { n: 0, c: 0 }])),
    vs: Object.fromEntries(VS_SPOTS.map(x => [x.id, { n: 0, c: 0 }])),
    pf: Object.fromEntries(PF_STACKS.map(x => [x, { n: 0, c: 0 }])),
    post: {}, miss: {}, hand: { n: 0, c: 0 } };   // post: "SPOT:kind" -> {n, c}, created as decisions are played
}
function freshState() {
  return { mode: "rfi", positions: POSITIONS.slice(), vsSpots: VS_SPOTS.map(x => x.id), chartMode: "rfi", chartPos: "BTN", chartVs: "BB_vs_BTN",
    welcomed: false, tips: true, tipCount: 0, vsTips: true, vsTipCount: 0, pfTips: true, pfTipCount: 0, postTips: true, postTipCount: 0,
    postKinds: [], postSpots: [], handSpots: [],   // filled from the data on load
    pfRoles: ["push", "call"], pfStacks: PF_STACKS.slice(), chartPf: "push", chartStack: 10,
    buildMode: "rfi", buildPos: "BTN", buildVs: "BB_vs_BTN", buildBest: {}, mathMode: "eq", mathMem: { recent: [], right: {} },
    daily: { last: "", streak: 0, best: 0 }, stats: freshStats() };
}
// A save can come from a link (#move=, shell.html), an old version or the cloud: drop every key or text that could
// carry markup, so nothing in it can reach innerHTML as HTML. Real saves hold only ids, dates and numbers.
function cleanSave(v) {
  const bad = x => /[<>"'`&]/.test(x);
  if (typeof v === "string") return bad(v) ? undefined : v;
  if (Array.isArray(v)) return v.map(cleanSave).filter(x => x !== undefined);
  if (v && typeof v === "object") {
    const o = {};
    for (const k of Object.keys(v)) { if (bad(k) || k === "__proto__") continue; const x = cleanSave(v[k]); if (x !== undefined) o[k] = x; }
    return o;
  }
  return typeof v === "number" || typeof v === "boolean" || v === null ? v : undefined;
}
let S = freshState();
try {
  const raw = localStorage.getItem(STORE_KEY);
  if (raw) {
    const d = cleanSave(JSON.parse(raw)); S = Object.assign(freshState(), d);
    if (!("drill" in d) && d.mode) S.drill = d.mode;   // saves from before the drill picker (no "drill" key) keep their drill
    S.stats = Object.assign(freshStats(), d.stats || {});
    S.stats.vs = Object.assign(freshStats().vs, S.stats.vs || {});
    S.stats.pos = Object.assign(freshStats().pos, S.stats.pos || {});
    S.stats.pf = Object.assign(freshStats().pf, S.stats.pf || {});
    S.stats.post = Object.fromEntries(Object.entries(S.stats.post || {}).filter(([k, v]) => k.includes(":") && v && typeof v.n === "number"));
  }
} catch (e) {}
function sanitizeState() {
  const vsIds = VS_SPOTS.map(x => x.id);
  const keep = (list, valid) => { const v = Array.isArray(list) ? list.filter(x => valid.includes(x)) : []; return v.length ? v : valid.slice(); };
  const one = (v, valid, def) => valid.includes(v) ? v : def;
  S.positions = keep(S.positions, POSITIONS);
  const open = vsIds.filter(x => !x.endsWith("_3B") && !x.endsWith("_4B")), re = vsIds.filter(x => x.endsWith("_3B")), re4 = vsIds.filter(x => x.endsWith("_4B"));
  S.vsSpots = keep(S.vsSpots, open);                    // facing an open raise
  S.vs3Spots = keep(S.vs3Spots, re);                    // facing a 3-bet after your open (own drill)
  S.vs4Spots = keep(S.vs4Spots, re4);                   // facing a 4-bet after your 3-bet (own drill)
  delete S.seen3B;
  S.pfRoles = keep(S.pfRoles, ["push", "call"]);
  S.pfStacks = keep(S.pfStacks, PF_STACKS);
  delete S.postRoles;   // replaced by postKinds / postSpots
  S.mode = one(S.mode, ["rfi", "vs", "vs3", "vs4", "pf", "post", "hand"], "rfi");
  S.drill = one(S.drill, ["rfi", "vs", "vs3", "vs4", "pf", "post", "hand"], "");
  S.chartMode = one(S.chartMode, ["rfi", "vs", "pf"], "rfi");
  S.chartPos = one(S.chartPos, POSITIONS, "BTN");
  S.chartVs = one(S.chartVs, vsIds, "BB_vs_BTN");
  S.chartPf = one(S.chartPf, ["push", "call"], "push");
  S.chartStack = one(S.chartStack, PF_STACKS, 10);
  S.buildMode = one(S.buildMode, ["rfi", "vs"], "rfi");
  S.buildPos = one(S.buildPos, POSITIONS, "BTN");
  S.buildVs = one(S.buildVs, vsIds.filter(x => !x.endsWith("_3B") && !x.endsWith("_4B")), "BB_vs_BTN");
  S.mathMode = one(S.mathMode, ["eq", "odds", "dec"], "eq");
  S.theme = one(S.theme, ["light", "dark"], "");
  S.audioRate = one(S.audioRate, [1, 1.25, 1.5], 1);
  if (!S.daily || typeof S.daily !== "object") S.daily = freshState().daily;
  const num = x => (typeof x === "number" && isFinite(x) && x >= 0 ? x : 0);
  S.daily.streak = num(S.daily.streak); S.daily.best = num(S.daily.best);
  if (typeof S.daily.last !== "string" || !/^\d{4}-\d\d-\d\d$/.test(S.daily.last)) S.daily.last = "";
  if (!S.buildBest || typeof S.buildBest !== "object") S.buildBest = {};
  // most-missed list: keep only entries whose spot still exists (POST entries are checked when shown)
  const miss = S.stats.miss && typeof S.stats.miss === "object" ? S.stats.miss : {};
  S.stats.miss = Object.fromEntries(Object.entries(miss).filter(([k]) => {
    const [p, h] = k.split("|");
    if (!h) return false;
    if (p.startsWith("POST")) return true;
    if (p.startsWith("PF")) return ["push", "call"].includes(p.slice(2, 6)) && PF_STACKS.includes(+p.slice(6)) && ALL_KEYS.includes(h);
    return (POSITIONS.includes(p) || vsIds.includes(p)) && ALL_KEYS.includes(h);
  }));
}
sanitizeState();
function save() { S.savedAt = Date.now(); try { localStorage.setItem(STORE_KEY, JSON.stringify(S)); } catch (e) {} if (typeof syncSoon === "function") syncSoon(); }
function bump(b, ok) { b.n++; if (ok) b.c++; }

const $ = s => document.querySelector(s);
const SUIT_CH = ["♠", "♥", "♦", "♣"], SUIT_CLS = ["sp", "he", "di", "cl"];
function cardHTML(c) {
  const r = RANKS[c >> 2], s = c & 3;
  return `<div class="card ${SUIT_CLS[s]}" dir="ltr"><span class="cr">${r === "T" ? "10" : r}</span><span class="cs">${SUIT_CH[s]}</span></div>`;
}
// the button shows the glossary heading without its English in brackets: "סי-בט (c-bet)" -> "סי-בט"
const termLabel = id => { const g = GLOSSARY.find(x => x[2] === id); return g ? g[0].replace(/\s*\(.*\)\s*$/, "") : id; };
const T = (id, label) => `<button class="term" data-t="${id}">${label || termLabel(id)}</button>`;

// ===== Plain words =====
const RANK_NAME = { A: "A", K: "K", Q: "Q", J: "J", T: "10", 9: "9", 8: "8", 7: "7", 6: "6", 5: "5", 4: "4", 3: "3", 2: "2" };
const RANK_PLURAL = { A: "A", K: "K", Q: "Q", J: "J", T: "10", 9: "9", 8: "8", 7: "7", 6: "6", 5: "5", 4: "4", 3: "3", 2: "2" };
function handWords(key) {
  if (key.length === 2) return `口袋对 ${key}`;
  return `${RANK_NAME[key[0]]} 和 ${RANK_NAME[key[1]]}，${key[2] === "s" ? "同花（suited）" : "杂色（offsuit）"}`;
}
const SEAT_NAME = { UTG: "枪口位 (UTG)", HJ: "劫持位 (HJ)", CO: "关煞位 (CO)", BTN: "庄位 (BTN)", SB: "小盲位 (SB)", BB: "大盲位 (BB)" };
const SEAT_TIP = {
  UTG: "翻前第一个行动。后面还有 5 名玩家，因此只玩强牌。",
  HJ: "后面还有 4 名玩家，依然需要打得比较紧。",
  CO: "后面还有 3 名玩家，可以 open 更多手牌。",
  BTN: "庄家位。Flop 后最后一个行动，这里可以 open 最宽的 range。",
  SB: "已投入 0.5bb。Flop 后第一个行动，处于不利位置。",
  BB: "已投入 1bb，因此 call 价格便宜。"
};
const VS_REASON = {
  BTN_vs_UTG: "UTG 只玩强牌，而且盲注位在你后面还能 squeeze。完美策略几乎从不在这里 call：最强牌和少量诈唬做 3-bet，其余 fold。",
  BTN_vs_CO: "call 会给盲注位 squeeze 的机会，而 3-bet 常常能直接收下底池。因此完美策略几乎不 call：要么 3-bet，要么 fold。",
  SB_vs_BTN: "Flop 后你要先行动，而且 BB 在后面还能再 raise。因此完美策略大多数时候选择 3-bet 或 fold，只 call 一小部分手牌。",
  BB_vs_UTG: "虽然 call 便宜，但 UTG 只玩强牌，只用不错的牌防守。",
  BB_vs_BTN: "call 只需要再补 1.5bb，而且 BTN 会 open 很多弱牌，因此防守很宽的 range。"
};
const spotLabel = id => id.endsWith("_4B") ? `${VS[id] ? VS[id].hero : id.split("_")[0]} 面对 ${VS[id] ? VS[id].opener : ""} 4-bet` : id.endsWith("_3B") ? `${VS[id] ? VS[id].hero : id.split("_")[0]} 面对 ${VS[id] ? VS[id].opener : ""} 3-bet` : id.replace("_vs_", " vs ");
const reName = id => VS[id] && VS[id].re4 ? "5-bet" : VS[id] && VS[id].re ? "4-bet" : "3-bet";   // the re-raise in a facing-a-raise spot
const isRe = id => !!(VS[id] && VS[id].re);
const isRe4 = id => !!(VS[id] && VS[id].re4);
const openIds = () => VS_SPOTS.filter(x => !x.re && !x.re4).map(x => x.id), reIds = () => VS_SPOTS.filter(x => x.re).map(x => x.id), re4Ids = () => VS_SPOTS.filter(x => x.re4).map(x => x.id);

// ===== Word list =====
// [heading shown, definition, English key]: the key is what data-t buttons (T("call")) and openGlossary() look up
const GLOSSARY = [
  ["位置", null],
  ["UTG", "UTG（Under the Gun，枪口位）：Preflop 第一个行动的位置，紧挨着 BB。这里打得最紧。", "UTG"],
  ["HJ", "HJ（Hijack，劫持位）：Preflop 第二个行动的位置，就在 CO 前面。", "HJ"],
  ["CO", "CO（Cutoff，关煞位）：BTN 前面的一个位置。", "CO"],
  ["BTN", "BTN（Button，庄位）：Flop 后最后一个行动，整张牌桌最好的位置。", "BTN"],
  ["SB", "SB（Small Blind，小盲位）：强制下注 0.5bb 的位置，在 BTN 左侧，Flop 后第一个行动。", "SB"],
  ["BB", "BB（Big Blind，大盲位）：强制下注 1bb 的位置，在 SB 左侧，Preflop 最后一个行动。", "BB"],
  ["盲注 (blind)", "发牌前 BTN 左侧两名玩家强制投入的筹码：SB（0.5bb）和 BB（1bb），用于形成底池。", "blind"],
  ["基础", null],
  ["bb", "bb（big blind，大盲）是筹码与下注的计量单位。在 $1/$2 游戏中，1bb = $2。", "bb"],
  ["100bb", "100bb 表示筹码深度为 100 个大盲，是线上现金局的标准起始筹码。", "100bb"],
  ["筹码量 (stack)", "玩家当前剩余的筹码。“后手 89bb”表示你还有 89bb 未投入底池。", "stack"],
  ["街 (street)", "一轮下注。德州扑克共有四条街：preflop、flop、turn 和 river。", "street"],
  ["底池 (pot)", "当前和之前各街所有玩家投入的筹码总和，赢下这手牌的玩家拿走底池。", "pot"],
  ["flop", "第一轮下注（preflop）结束后翻出的前三张公共牌。", "flop"],
  ["turn", "Flop 下注轮结束后翻出的第四张公共牌。", "turn"],
  ["river", "Turn 下注轮结束后翻出的第五张也是最后一张公共牌，下注结束后摊牌。", "river"],
  ["公共牌 (board)", "牌桌上翻出的公共牌，最多五张，所有玩家都可以用它们和自己的两张底牌组合。", "board"],
  ["6-max", "最多 6 名玩家的德州扑克牌桌（相对于 9 人满员桌）。", "6-max"],
  ["preflop", "翻前：在任何公共牌发出来之前的第一轮下注。", "preflop"],
  ["open", "Open（开池）：前面所有人都 fold 后，preflop 的第一次加注。", "open"],
  ["call", "Call（跟注）：投入与当前下注相同的筹码，不加注。", "call"],
  ["fold", "Fold（弃牌）：放弃这手牌，只损失已经投入底池的筹码。", "fold"],
  ["check", "Check（过牌）：在当前没人下注时把行动权交给下一位，不投入筹码。", "check"],
  ["bet", "Bet（下注）：当前一轮还没人下注时率先把筹码投入底池。", "bet"],
  ["raise", "Raise（加注）：在别人已经下注的基础上投入更多筹码。Preflop 第一次加注叫 open。", "raise"],
  ["3-bet", "3-bet：preflop 有人 open 后的再加注（盲注算第 1 注，open 是第 2 注，再加注是 3-bet）。", "3-bet"],
  ["4-bet", "4-bet：面对 3-bet 后的再加注，即 preflop 的第四次下注。", "4-bet"],
  ["关闭行动 (closes the action)", "本轮最后一个行动，你行动后不会再有人加注。BB 在 preflop 关闭行动。", "closes the action"],
  ["摊牌 (showdown)", "手牌最后阶段：仍在底池的玩家亮出底牌，牌力最大者赢得底池。", "showdown"],
  ["抽水 (rake)", "赌场或平台从每个底池中抽取的手续费。这里默认 5%，封顶 3bb。", "rake"],
  ["limp", "Limp（平跟）：无人加注时只补齐 BB 而不 raise。高手几乎很少使用。", "limp"],
  ["squeeze", "Squeeze（挤压）：一人 open、一人 call 之后，你做 3-bet。前面的两人尤其是跟注者通常很难继续。", "squeeze"],
  ["位置 (position)", "你相对 BTN 的座位顺序，决定行动先后。在对手之后行动（有利位置 IP）可以看到他的动作，优势很大。", "position"],
  ["all-in", "All-in（全下）：投入你全部剩余筹码，也叫 push 或 shove。", "all-in"],
  ["push/fold", "短筹码策略（约 20bb 或更少）：最佳选择通常是直接 all-in 或 fold，没有中间选项。", "push/fold"],
  ["Nash", "Nash 均衡：一套策略组合，任何一方单方面改变打法都无法获得更高收益。这里的短筹码图表是精确 Nash 解。", "Nash"],
  ["EV", "EV（期望值，expected value）：一个动作平均赢或输多少 bb。计算方式为每种结果的概率乘以收益后相加。例如 36% 赢 24bb、64% 输 8bb 的 call：<span dir=\"ltr\">EV = 0.36 × 24 − 0.64 × 8 = +3.5bb</span>。", "EV"],
  ["牌型与起手牌", null],
  ["suited", "两张底牌花色相同，用 s 标记，如 AKs。", "suited"],
  ["offsuit", "两张底牌花色不同，用 o 标记，如 AKo。", "offsuit"],
  ["T", "牌面 10 的简写符号，用来保持手牌记号简洁。", "T"],
  ["同花连张 (suited connectors)", "花色相同且点数相邻的两张牌，如 76s、98s，容易击中顺子和同花。", "suited connectors"],
  ["被压制 (dominated)", "你的牌与对手更强的牌共享一张点数，例如 AJ 对 AK。即使击中了 A，你依然落后。", "dominated"],
  ["kicker", "踢脚牌：除了成对以外点数最大的单张牌，用于同牌型比较大小。例如 <span dir=\"ltr\">K♦Q♦</span> 在 <span dir=\"ltr\">K♠7♥2♦</span> 上是顶对带 Q kicker。", "kicker"],
  ["口袋对 (pocket pair)", "两张底牌点数相同，如 77 或 KK。每个口袋对有 6 种组合。", "pocket pair"],
  ["同花 (flush)", "五张同花色但点数不连续的牌。大于顺子，小于葫芦。", "flush"],
  ["顺子 (straight)", "五张点数连续但花色不全相同的牌。最小 A-2-3-4-5，最大 T-J-Q-K-A。", "straight"],
  ["葫芦 (full house)", "三条加一对，如 K-K-K-4-4。大于同花，小于四条。", "full house"],
  ["四条 (four of a kind)", "四张相同点数的牌，只输给同花顺。", "four of a kind"],
  ["三条 (three of a kind)", "三张相同点数的牌。如果是用口袋对在公共牌击中第三张，称为 set。", "three of a kind"],
  ["两对 (two pair)", "两组不同的对子，如 J-J-5-5。大于一对，小于三条。", "two pair"],
  ["同花顺与皇家同花顺 (straight flush)", "五张同花色且连续的牌，牌力第二大。最大的 T-J-Q-K-A 同花顺叫皇家同花顺。", "straight flush"],
  ["组合 (combos)", "构成某类起手牌的具体花色组合数：口袋对 6 种，同花 4 种，杂色 12 种。", "combos"],
  ["策略", null],
  ["GTO", "GTO（博弈论最优）：通过 solver 计算出的理论最优策略，长期无人能剥削。在 RangeLab 中称为“完美策略”。", "GTO"],
  ["solver", "Solver 是模拟扑克对局数百万次的计算机程序，直到双方都无法通过改变策略获利，从而得出 GTO 答案。", "solver"],
  ["range", "Range（范围）：某玩家在当前场景下可能持有的所有手牌集合。例如 BTN open 约 40% 手牌：AA、KQo、76s、A5s 等。", "range"],
  ["混合策略 (mixed)", "Solver 会按比例使用两种以上动作，如 65% raise 和 35% fold，两者 EV 几乎相等，因此都算正确。", "mixed"],
  ["数学计算", null],
  ["equity", "Equity（胜率）：假设不再下注、直接发完所有公共牌时你的获胜概率。AKo 对 22 约为 47%。", "equity"],
  ["潜在赔率 (implied odds)", "当你击中听牌后，预期能在后续街从对手那里额外赢到的筹码。", "implied odds"],
  ["pot odds", "Pot odds（底池赔率）：call 需要达到的最低胜率 = 你的 call ÷ call 后的总底池。投入 5 到总底池 20 需要 25%。", "pot odds"],
  ["outs", "Outs（补牌）：牌堆里能让你反超成最佳牌的剩余张数。同花听牌有 9 张 outs。", "outs"],
  ["4-2 法则 (rule of 4 and 2)", "快速估算中牌概率：剩 1 张牌时 outs × 2；剩 2 张牌且保证看到两张（如对手 all-in）时 outs × 4。", "rule of 4 and 2"],
  ["Flop 后", null],
  ["c-bet", "C-bet（持续下注）：preflop 的加注者在 flop 上的第一次下注。", "c-bet"],
  ["牌面结构 (flop texture)", "Flop 三张牌的组合特点。干燥面：不连张、不同花（<span dir=\"ltr\">K♠7♦2♣</span>）。湿润面：连张或同花面，听牌多（<span dir=\"ltr\">9♥8♥6♣</span>）。", "flop texture"],
  ["顶对 (top pair)", "一张底牌与公共牌最大的一张配对。", "top pair"],
  ["高牌 (overcard)", "点数高于所有公共牌的底牌，如 J-7-2 牌面上的 A 或 Q。", "overcard"],
  ["set", "Set（暗三条）：用口袋对在公共牌击中第三张，如 <span dir=\"ltr\">7♠7♦</span> 在带 7 的牌面。非常隐蔽。", "set"],
  ["超对 (overpair)", "大于所有公共牌的口袋对，如 <span dir=\"ltr\">J♠7♦2♣</span> 上的 QQ。", "overpair"],
  ["听牌 (draw)", "目前还不够强，但下一张牌可能成牌的手牌，如同花听牌或顺子听牌。", "draw"],
  ["卡顺 (gutshot)", "需要中间某一点数才能成顺子的听牌，如 9-8-6-5 需要 7，共 4 张 outs。", "gutshot"],
  ["两头顺 (open-ended)", "两头都能成顺子的听牌，如 9-8-7-6 需要 T 或 5，共 8 张 outs。", "open-ended"],
  ["后门听牌 (backdoor draw)", "需要 turn 和 river 连续配合才能成牌的听牌，如 flop 上只有 3 张同花。", "backdoor draw"],
  ["check-raise", "Check-raise（过牌加注）：先 check，等对手下注后再 raise，通常代表强牌或大听牌。", "check-raise"],
  ["donk bet", "不利位置玩家在 flop 上抢先向 preflop 加注者下注，通常属于非常规打法。", "donk bet"],
  ["价值下注 (value bet)", "拿强牌下注，希望更弱的牌来 call，例如顶对向下对子收价值。", "value bet"],
  ["诈唬 (bluff)", "拿弱牌下注或 raise，试图逼迫对手弃掉更好的牌。", "bluff"],
  ["半诈唬 (semi-bluff)", "带听牌的诈唬：对手 fold 直接赢底池，对手 call 还有机会中牌，如同花听牌下注。", "semi-bluff"],
  ["两极化 (polarized)", "下注 range 主要由极强牌和诈唬组成，中等牌力大多 check。大注通常是两极化的。", "polarized"],
  ["最小防守频率 (minimum defense)", "为了不让对手用任意两张牌诈唬盈利，你至少需要继续防守的比例。面对半池约 67%，满池 50%。", "minimum defense"],
  ["慢打 (slowplay)", "用强牌示弱（check 或 call），诱使对手追牌或诈唬，通常不如直接下注盈利。", "slowplay"],
  ["跟注站 (calling station)", "过度 call、很少 fold 的玩家。不要诈唬他，拿到强牌直接打大价值。", "calling station"],
  ["上头 (tilt)", "因输牌或挫败而失去理智、做出糟糕决策的状态。最好的解决办法是休息。", "tilt"],
];
function renderGlossary() {
  $("#glossList").innerHTML = GLOSSARY.map(([t, d, k]) => d === null ? `<h3>${t}</h3>`
    : `<div class="gterm" id="g-${k.replace(/\W/g, "_")}"><b>${t}</b><p>${d}</p></div>`).join("");
}
function openGlossary(term) {
  const dlg = $("#gloss"); if (!dlg.open) dlg.showModal();
  document.querySelectorAll(".gterm.hl").forEach(x => x.classList.remove("hl"));
  const el = term && document.getElementById("g-" + term.replace(/\W/g, "_"));
  if (el) { el.classList.add("hl"); el.scrollIntoView({ block: "center" }); }
}
document.addEventListener("click", e => { const t = e.target.closest(".term"); if (t) { e.preventDefault(); openGlossary(t.dataset.t); } });
$("#helpBtn").onclick = () => openGlossary();
$("#glossClose").onclick = () => $("#gloss").close();
$("#startBtn").onclick = () => $("#welcome").close();
$("#welcome").addEventListener("close", () => { S.welcomed = true; save(); }); // also when closed with Esc

// ===== Trainer =====
let spot = null, answered = false, handNo = 0, session = { d: "", n: 0, c: 0 };
function syncDailySession() {
  const d = dayStr();
  if (!S.todayScore || S.todayScore.d !== d) S.todayScore = { d, n: 0, c: 0 };
  session = S.todayScore;
}
syncDailySession();
const reviewQ = [];
const isVs = () => S.mode === "vs" || S.mode === "vs3" || S.mode === "vs4";
const TIPK = { rfi: ["tips", "tipCount"], vs: ["vsTips", "vsTipCount"], pf: ["pfTips", "pfTipCount"], vs3: ["vsTips", "vsTipCount"], vs4: ["vsTips", "vsTipCount"], sqz: ["vsTips", "vsTipCount"], post: ["postTips", "postTipCount"], hand: ["postTips", "postTipCount"] };
const tipsOn = () => S[TIPK[S.mode][0]];
const chip = (group, val, label, on) => `<button class="chip ${on ? "on" : ""}" data-g="${group}" data-p="${val}" aria-pressed="${on}">${label}</button>`;
function renderGlobalRake() {
  const el = $("#rakeBtn"); if (!el) return;
  if (!PRE_SETS["0"] || !PRE_SETS["5"]) { el.hidden = true; return; }
  const noRake = PRE_DATA === PRE_SETS["0"];
  el.hidden = false;
  el.textContent = noRake ? "无抽水" : "5%抽水";
  el.setAttribute("aria-pressed", String(noRake));
  el.title = noRake ? "当前：无抽水（MTT_100_GTO，含 1bb ante），点击切到 5% 抽水" : "当前：5% 抽水（Cash_100_GTO），点击切到无抽水";
}
function renderTop() {
  renderGlobalRake();
  syncDailySession();
  $("#scorePill").innerHTML = session.n ? `<b>${session.c}</b>/${session.n} 正确` : "0 手";
  $("#tipsBtn").setAttribute("aria-pressed", tipsOn());
  const list = window.DRILLS || [];
  const dName = (list.find(d => d.id === S.drill && S.drill !== "pre" && S.drill !== "weak") || list.find(d => d.id === S.mode) || { name: "" }).name;   // DRILLS is defined later in the script
  $("#drillName").textContent = S.drill === "pre" ? `翻前练习 · ${dName}` : S.drill === "weak" ? `弱点特训 · ${dName}` : dName;
  const pathLabel = window.PATH_READY && S.drill !== "pre" && S.drill !== "weak" ? pathDrillLabel() : "";   // path.js, later in the script
  if (pathLabel) $("#drillName").textContent = pathLabel;
  let h = `<span>练习：</span>`;
  if (S.mode === "hand") {
    // FH is set later in the script (hand.js); limped pots come with "SB vs BB", so they get no chip of their own
    const spots = FH && FH.index ? [...new Set(FH.index.map(x => x.s))].filter(sp => !/_LR?$/.test(sp)) : [];
    h += spots.map(sp => chip("handSpots", sp, (POST_SPOTS[sp] || { name: sp }).name, S.handSpots.includes(sp))).join("");
  } else if (S.mode === "post") {
    const sts = Array.isArray(S.postStreets) && S.postStreets.length ? S.postStreets : ["flop", "river"];
    h += chip("postStreets", "flop", "Flop", sts.includes("flop")) + chip("postStreets", "river", "River", sts.includes("river"));
    h += POST_KINDS_PRESENT.map(k => chip("postKinds", k, KIND_NAME[k], S.postKinds.includes(k))).join("");
    if (POST_SPOTS_PRESENT.length > 1) h += POST_SPOTS_PRESENT.map(sp => chip("postSpots", sp, (POST_SPOTS[sp] || { name: sp }).name, S.postSpots.includes(sp))).join("");
  } else if (S.mode === "pf") {
    h += chip("pfRoles", "push", "SB all-in", S.pfRoles.includes("push")) + chip("pfRoles", "call", "BB call", S.pfRoles.includes("call"));
    h += PF_STACKS.map(x => chip("pfStacks", x, x + "bb", S.pfStacks.includes(x))).join("");
  } else if (S.mode === "sqz") h += sqzIds().map(id => chip("sqzSpots", id, sqzLabel(id), (S.sqzSpots || sqzIds()).includes(id))).join("");
  else if (S.mode === "vs3") h += reIds().map(id => chip("vs3Spots", id, spotLabel(id), S.vs3Spots.includes(id))).join("");
  else if (S.mode === "vs4") h += re4Ids().map(id => chip("vs4Spots", id, spotLabel(id), S.vs4Spots.includes(id))).join("");
  else if (isVs()) h += openIds().map(id => chip("vsSpots", id, spotLabel(id), S.vsSpots.includes(id))).join("");
  else h += POSITIONS.map(p => chip("positions", p, p, S.positions.includes(p))).join("");
  $("#filter").innerHTML = h;
}
  const rb = $("#rakeBtn");
  if (rb) rb.addEventListener("click", () => {
    setRake(PRE_DATA === PRE_SETS["0"] ? "5" : "0");
    renderTop();
    if (typeof renderCharts === "function") renderCharts();
    if (typeof renderBuild === "function") renderBuild();
  });
  $("#filter").addEventListener("click", e => {
  const b = e.target.closest("[data-g]"); if (!b) return;
  if (b.dataset.g === "rake") { setRake(b.dataset.p); renderTop(); nextSpot(); return; }
  const key = b.dataset.g, p = key === "pfStacks" ? +b.dataset.p : b.dataset.p;
  if (!Array.isArray(S[key])) S[key] = key === "sqzSpots" ? sqzIds() : key === "postStreets" ? ["flop", "river"] : [];
  if (S[key].includes(p)) { if (S[key].length > 1) S[key] = S[key].filter(x => x !== p); } else S[key].push(p);
  save(); renderTop();
});
$("#tipsBtn").onclick = () => {
  const [a, b] = TIPK[S.mode]; S[a] = !S[a]; S[b] = 0;
  save(); renderTop(); renderTip();
};

// seat slots, % of the table box; slot 0 is always you (bottom), then clockwise
const SLOTS = [[50, 90], [9, 69], [9, 26], [50, 5.5], [91, 26], [91, 69]];
const CENTER = [50, 46];
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
// the hero sits at the bottom with the hole cards above: put their chips and dealer button beside the cards
// hero's chips sit beside the cards; the top seat's sit off-centre so they clear the pot label
const chipPos = (slot, wide) => slot === SLOTS[0] ? [69, 76] : slot === SLOTS[3] ? [27, 25] : wide && (slot === SLOTS[2] || slot === SLOTS[4]) ? [slot === SLOTS[2] ? 24 : 76, 29] : lerp(slot, CENTER, 0.42);
function dealerHTML(slot) {
  const d = slot === SLOTS[0] ? [31, 76] : lerp(slot, CENTER, 0.3), dx = slot === SLOTS[0] ? 0 : slot[0] < 50 ? 6 : -6, dy = slot === SLOTS[0] ? 0 : -5;
  return `<div class="dealer" style="left:${d[0] + dx}%;top:${d[1] + dy}%">D</div>`;
}
const postNodeOf = sp => sp.river ? sp.node : POST[sp.flop].n[sp.path];
const postPotStackOf = sp => sp.river ? { pot: sp.pot, stack: sp.stack } : { pot: POST[sp.flop].pot, stack: POST[sp.flop].stack };
function renderTable() {
  if (spot.post) { $("#table").innerHTML = postTableHTML(POST[spot.flop], spot.path, spot.combo, spot); return; }
  if (spot.sqz) {
    const sp = SQZ[spot.sqz], hi = SEATS.indexOf(sp.hero);
    let html = `<div class="oval"></div>`, pot = 0;
    SEATS.forEach((s, i) => {
      const slot = SLOTS[(i - hi + 6) % 6];
      const isHero = i === hi, isOp = s === sp.opener, isCall = s === sp.caller;
      const out = !isHero && !isOp && !isCall;
      const state = isHero ? "hero" : isOp ? "opener" : isCall ? "" : "folded";
      const label = isHero ? "你" : isOp ? "raise" : isCall ? "call" : "fold";
      html += `<div class="seat ${state}" style="left:${slot[0]}%;top:${slot[1]}%"><div class="disc"><b>${s}</b><small>100bb</small></div><span class="st">${label}</span></div>`;
      let bet = isOp || isCall ? sp.openTo : s === "SB" ? 0.5 : s === "BB" ? 1 : 0;
      if (bet) { pot += bet; const p = chipPos(slot); html += `<div class="bet ${isOp ? "raise" : ""}" style="left:${p[0]}%;top:${p[1]}%"><i></i>${bet}</div>`; }
      if (s === "BTN") html += dealerHTML(slot);
    });
    html += `<div class="pot">多人底池<b>${Math.round(pot * 100) / 100}bb</b></div>`;
    html += `<div class="herocards" dir="ltr">${spot.cards.map(cardHTML).join("")}</div>`;
    $("#table").innerHTML = html;
    return;
  }
  const hi = SEATS.indexOf(spot.pos), op = spot.vs ? VS[spot.vs].opener : spot.pf && spot.role === "call" ? "SB" : null;
  const stack = spot.pf ? spot.stack : 100;
  let html = `<div class="oval"></div>`, pot = 0;
  SEATS.forEach((s, i) => {
    const slot = SLOTS[(i - hi + 6) % 6];
    const isHero = i === hi, isOp = s === op;
    const re = spot.vs && (isRe(spot.vs) || isRe4(spot.vs)), re4 = spot.vs && isRe4(spot.vs), out = re ? !isHero && !isOp : i < hi;
    const state = isHero ? "hero" : isOp ? "opener" : out ? "folded" : "";
    const label = isHero ? (re4 ? "你 3-bet 了" : re ? "你 raise 了" : "你") : isOp ? (spot.pf ? "all-in" : re4 ? "4-bet" : re ? "3-bet" : "raise") : out ? "fold" : "";
    html += `<div class="seat ${state}" style="left:${slot[0]}%;top:${slot[1]}%"><div class="disc"><b>${s}</b><small>${stack}bb</small></div><span class="st">${label}</span></div>`;
    let bet = isOp ? (spot.pf ? stack : re ? VS[spot.vs].facing : 2.5) : isHero && re ? (re4 ? VS[spot.vs].heroTo : VS[spot.vs].openTo) : s === "SB" ? 0.5 : s === "BB" ? 1 : 0;
    if (bet) {
      pot += bet;
      const p = chipPos(slot);
      html += `<div class="bet ${isOp ? "raise" : ""}" style="left:${p[0]}%;top:${p[1]}%"><i></i>${bet}</div>`;
    }
    if (s === "BTN") { html += dealerHTML(slot); }
  });
  html += `<div class="pot">底池<b>${Math.round(pot * 100) / 100}bb</b></div>`;
  html += `<div class="herocards" dir="ltr">${spot.cards.map(cardHTML).join("")}</div>`;
  $("#table").innerHTML = html;
}
function renderTip() {
  const box = $("#tip");
  if (!tipsOn() || !spot || answered) { box.hidden = true; return; }
  box.hidden = false;
  if (spot.post) {
    box.innerHTML = postTipHTML(POST[spot.flop], spot.path, spot);
    return;
  }
  if (spot.sqz) {
    const sp = SQZ[spot.sqz];
    box.innerHTML = `<p><b>多人参考策略</b>：${sp.opener} open 到 ${sp.openTo}bb，${sp.caller} 跟注，轮到你在 ${sp.hero} 行动。</p><p>多人底池中弱非同花牌容易被压制；<b>Squeeze</b> 通常使用强价值牌和带阻断牌的同花 A，小口袋对/同花连牌更适合便宜跟注。</p>`;
    return;
  }
  let h = `<p><b>${spot.pos}</b>：${SEAT_TIP[spot.pos]}</p><p><b>${spot.key}</b>：${handWords(spot.key)}。</p>`;
  if (spot.vs) h += isRe4(spot.vs) ? `<p>${T("call", "call")} = 跟注 4-bet。5-bet = 再次加注；通常意味着筹码很快会全部打光。</p>` : isRe(spot.vs) ? `<p>${T("call", "call")} = 跟注 3-bet。4-bet = 再次加注。</p>` : `<p>${T("call", "call")} = 跟注 raise。${T("3-bet")} = 再次加注。</p>`;
  if (spot.pf) h = `<p><b>短筹码</b>：你只有 ${spot.stack}bb。筹码这么少时，最佳打法通常是 ${T("all-in")} 或 fold。</p><p><b>${spot.key}</b>：${handWords(spot.key)}。</p>`
    + (spot.role === "call" ? `<p>SB 已经 all-in。选择 call 会押上你的全部筹码。</p>` : "");
  box.innerHTML = h;
}
// Buttons and rows always run passive to aggressive: Fold, Check/Call, then bets and raises by size
function postOrder(acts) {
  const rank = a => { const w = a.split(" ")[0]; return w === "FOLD" ? -2 : w === "CHECK" || w === "CALL" ? -1 : amtOf(a); };
  return acts.map((a, i) => i).sort((x, y) => rank(acts[x]) - rank(acts[y]));
}
function renderActions() {
  let h;
  if (spot.post) {
    const f = spot.river ? { pot: spot.pot, stack: spot.stack, spot: POST[spot.flop].spot } : POST[spot.flop];
    const node = postNodeOf(spot), lab = a => actLabel(a, f, spot.path, node.p), ord = postOrder(node.a);
    h = ord.map(i => { const a = node.a[i], [name, sub, color] = lab(a);
      const cls = color === "--fold" ? "fold" : color === "--call" ? "call" : color === "--close" ? "small" : "raise";
      return `<button class="act ${cls}" data-a="${i}">${name}${sub ? `<small>${sub}</small>` : ""}</button>`; }).join("");
    $("#keysHint").textContent = "快捷键：" + ord.map((i, n) => `${n + 1} ${lab(node.a[i])[0]}`).join("，");
    $("#actions").className = "actions" + (node.a.length === 3 ? " three" : node.a.length >= 4 ? " four" : "");
    $("#actions").innerHTML = h;
    return;
  }
  if (spot.sqz) {
    const sp = SQZ[spot.sqz];
    h = `<button class="act fold" data-a="F">fold</button><button class="act call" data-a="C">call<small>再补 ${sp.cost}bb</small></button><button class="act raise" data-a="3">Squeeze<small>到 ${sp.sqzTo}bb</small></button>`;
    $("#keysHint").textContent = "快捷键：F fold，C call，R Squeeze";
    $("#actions").className = "actions three";
    $("#actions").innerHTML = h;
    return;
  }
  if (spot.pf) {
    h = spot.role === "push"
      ? `<button class="act fold" data-a="F">fold</button><button class="act raise" data-a="A">all-in<small>${spot.stack}bb</small></button>`
      : `<button class="act fold" data-a="F">fold</button><button class="act call" data-a="A">call<small>再补 ${spot.stack - 1}bb</small></button>`;
    $("#keysHint").textContent = spot.role === "push" ? "快捷键：F fold，A all-in" : "快捷键：F fold，C call";
  } else if (spot.vs) {
    const sp = VS[spot.vs], cost = sp.re4 ? +(sp.facing - sp.heroTo).toFixed(2) : sp.re ? +(sp.facing - sp.openTo).toFixed(2) : sp.hero === "BB" ? 1.5 : sp.hero === "SB" ? 2 : 2.5;
    h = `<button class="act fold" data-a="F">fold</button><button class="act call" data-a="C">call<small>再补 ${cost}bb</small></button><button class="act raise" data-a="3">${reName(spot.vs)}<small>到 ${sp.threeTo}bb</small></button>`;
    $("#keysHint").textContent = `快捷键：F fold，C call，R ${reName(spot.vs)}`;
  } else {
    const openTo = PRE_SOLVED && PRE_DATA.rfi[spot.pos] && PRE_DATA.rfi[spot.pos].open || (spot.pos === "SB" ? 3 : 2.5);
    const limp = limpsFrom(spot.pos);
    h = `<button class="act fold" data-a="F">fold</button>` + (limp ? `<button class="act call" data-a="L">limp<small>补齐到 1bb</small></button>` : "")
      + `<button class="act raise" data-a="R">raise<small>到 ${openTo}bb</small></button>`;
    $("#keysHint").textContent = limp ? "快捷键：F fold，L limp，R raise" : "快捷键：F fold，R raise";
  }
  $("#actions").className = "actions" + ((spot.vs && !spot.pf) || (!spot.vs && !spot.pf && limpsFrom(spot.pos)) ? " three" : "");
  $("#actions").innerHTML = h;
}
$("#actions").addEventListener("click", e => { const b = e.target.closest("[data-a]"); if (b) answer(b.dataset.a); });

// facing a 3-bet: the hand must be one the hero opened (weighted by how often), mostly near the edges
function vsSpot(v) {
  const sp = VS[v.id];
  const base3 = sp.re4 && VS_FREQ[sp.hero + "_vs_" + sp.opener];   // hands the hero 3-bets against this opener
  if (base3) {
    const pool0 = ALL_KEYS.filter(k => base3[k][0] >= PRE_MIX), edge = pool0.filter(k => VS_EDGES[v.id].includes(k));
    const pool = Math.random() < 0.6 && edge.length ? edge : pool0;
    let tot = 0; const acc = pool.map(k => (tot += combosOf(k) * base3[k][0]));
    const x = Math.random() * tot; v.key = pool[acc.findIndex(a => a >= x)] || pool[0];
  } else if (sp.re && RFI_FREQ[sp.hero]) {
    const opened = ALL_KEYS.filter(k => RFI_FREQ[sp.hero][k][0] >= PRE_MIX), edge = opened.filter(k => VS_EDGES[v.id].includes(k));
    const pool = Math.random() < 0.6 && edge.length ? edge : opened;
    let tot = 0; const acc = pool.map(k => (tot += combosOf(k) * RFI_FREQ[sp.hero][k][0]));
    const x = Math.random() * tot; v.key = pool[acc.findIndex(a => a >= x)] || pool[0];
  }
  return { vs: v.id, pos: sp.hero, key: v.key };
}
function makeSpot(mode) {
  if (mode === "post") return samplePost();
  if (mode === "sqz") { const q = sampleSqz((S.sqzSpots && S.sqzSpots.length ? S.sqzSpots : sqzIds())); return { sqz: q.id, pos: SQZ[q.id].hero, key: q.key }; }
  if (mode === "vs") return vsSpot(sampleVs(S.vsSpots.filter(id => openIds().includes(id)).length ? S.vsSpots.filter(id => openIds().includes(id)) : openIds()));
  if (mode === "vs3") return vsSpot(sampleVs(S.vs3Spots.length ? S.vs3Spots : reIds()));
  if (mode === "vs4") return vsSpot(sampleVs(S.vs4Spots.length ? S.vs4Spots : re4Ids()));
  if (mode === "pf") { const p = samplePf(S.pfRoles, S.pfStacks); return { pf: true, role: p.role, stack: p.stack, pos: p.role === "push" ? "SB" : "BB", key: p.key }; }
  return sampleSpot(S.positions);
}
function nextSpot() {
  if (!S.drill) return;                                  // the picker is showing: nothing to deal yet
  handNo++;
  $("#chartToggle").hidden = false; $("#nextBtn").textContent = "下一手";
  if (S.drill === "pre") {
    const pool = ["rfi", "vs", "vs3", "sqz"].filter(drillAvailable);
    S.mode = pool[Math.floor(Math.random() * pool.length)] || "rfi";
  } else if (S.drill === "weak") {
    const st = window.PATH_READY ? pickWeightedWeakStage(S.path, pathStages(), Math.random) : null;
    if (typeof applyWeakStage === "function") applyWeakStage(st);
  }
  if (S.mode === "hand") { handNew(); return; }
  if (tipsOn()) {
    const [a, b] = TIPK[S.mode];
    S[b]++; if (S[b] > TIP_HANDS) S[a] = false;
    save();
  }
  const fits = q => S.mode === "post" ? q.post && !q.river && q.path !== undefined && POST[q.flop] && S.postKinds.includes(nodeKind(q.path)) && S.postSpots.includes(POST_LIST[q.flop].s) && (S.postStreets || ["flop", "river"]).includes("flop") : q.post ? false : S.mode === "vs" ? q.vs && !isRe(q.vs) && !isRe4(q.vs) && S.vsSpots.includes(q.vs) : S.mode === "vs3" ? q.vs && isRe(q.vs) && S.vs3Spots.includes(q.vs) : S.mode === "vs4" ? q.vs && isRe4(q.vs) && S.vs4Spots.includes(q.vs) : S.mode === "pf" ? q.pf && S.pfRoles.includes(q.role) && S.pfStacks.includes(q.stack) : !q.vs && !q.pf && S.positions.includes(q.pos);
  const di = reviewQ.findIndex(q => q.due <= handNo && fits(q));
  if (di >= 0) { const q = reviewQ.splice(di, 1)[0]; const sp = Object.assign({}, q); sp.cards = cardsForKey(sp.key); showSpot(sp, ""); return; }
  if (S.mode === "post") {
    const sts = Array.isArray(S.postStreets) && S.postStreets.length ? S.postStreets : ["flop", "river"];
    if (sts.includes("river") && (!sts.includes("flop") || Math.random() < 0.35)) {
      startRiverDrill();
      return;
    }
  }
  const sp = makeSpot(S.mode);
  if (!sp) { spot = null; showPostLoading(); return; }
  if (sp.post) topUpPool(1);
  sp.cards = cardsForKey(sp.key); showSpot(sp, "");
}
function showSpot(sp, tag) {
  spot = sp; answered = false;
  renderTop(); renderTable();
  $("#reviewTag").hidden = !tag; $("#reviewTag").textContent = tag;
  if (spot.post && spot.river) {
    const rawF = POST[spot.flop];
    const f = { pot: spot.pot, stack: spot.stack, spot: rawF.spot };
    const rt = narrate(f, spot.path, spot.node.p);
    const m = spotMeta(rawF);
    const preLine = m.pre ? m.pre(rawF) : `${m.ip} vs ${m.oop}`;
    const flopLine = spot.flopSummary.replace(/^Flop\s+/, "");
    const riverLine = rt ? rt.replace(/。\s+/g, "，").replace(/。$/, "。") + "轮到你了。" : "你先行动。";
    $("#situation").className = "situation riv-sit";
    $("#situation").innerHTML = `<div class="riv-hist">${preLine}<br>Flop：${flopLine}<br>Turn：双方 check</div>`
      + `<div class="riv-now">River：${riverLine}</div>`;
  } else if (spot.post) {
    const f = POST[spot.flop], m = spotMeta(f);
    const preLine = m.pre ? m.pre(f) : `${m.ip} vs ${m.oop}`;
    const t = narrate(f, spot.path, f.n[spot.path].p);
    const flopNow = t ? t.replace(/。\s+/g, "，").replace(/。$/, "。") + "轮到你了。" : "你先行动。";
    $("#situation").className = "situation riv-sit";
    $("#situation").innerHTML = `<div class="riv-hist">${preLine}</div>`
      + `<div class="riv-now">Flop：${flopNow}</div>`;
  } else {
    $("#situation").className = "situation";
    $("#situation").textContent = spot.sqz ? `${SQZ[spot.sqz].opener} open 到 ${SQZ[spot.sqz].openTo}bb，${SQZ[spot.sqz].caller} call。多人底池轮到你了。`
      : spot.pf
      ? (spot.role === "push" ? `你有 ${spot.stack}bb，前面全 fold 到你。` : `SB all-in 了 ${spot.stack}bb。`)
      : spot.vs ? (isRe4(spot.vs) ? `${VS[spot.vs].opener} open 到 ${VS[spot.vs].openTo}bb。你 3-bet 到 ${VS[spot.vs].heroTo}bb。${VS[spot.vs].opener} 4-bet 到 ${VS[spot.vs].facing}bb。轮到你了。` : isRe(spot.vs) ? `你 open 到 ${VS[spot.vs].openTo}bb。${VS[spot.vs].opener} 3-bet 到 ${VS[spot.vs].facing}bb。轮到你了。` : `${VS[spot.vs].opener} open 到 2.5bb。轮到你了。`) : SEATS.indexOf(spot.pos) === 0 ? "你第一个行动，怎么做？" : "前面全 fold 到你。";
  }
  renderTip(); renderActions();
  $("#result").hidden = true; $("#actionsWrap").hidden = false;
}

// the two big numbers on the answer card: [{ big, label, tone: "good" | "close" | "bad" | "" }]
function kstats(tiles) {
  $("#kstats").innerHTML = tiles.filter(Boolean).map(t => `<div class="kstat ${t.tone || ""}"><b>${t.big}</b><small>${t.label}</small></div>`).join("");
}
function stratRows(rows, chosen) {
  return rows.map(([id, name, color, share]) => {
    const word = PRE_SOLVED && spot && !spot.pf ? Math.round(share * 100) + "%" : share === 1 ? "总是" : share === 0 ? "从不" : "混合";
    return `<div class="srow ${id === chosen ? "you" : ""}"><span>${name}</span><div class="sbar"><i style="width:${share * 100}%;background:var(${color})"></i></div><em>${word}</em></div>`;
  }).join("");
}
function answer(choice) {
  if (answered) return; answered = true;
  if (spot.hand) { handAnswer(+choice); return; }
  if (spot.post) { postAnswer(+choice); return; }
  const vs = spot.vs;
  let allowed, rows, best, reason, evText = "";
  if (spot.sqz) {
    const sp = SQZ[spot.sqz], a = sqzAction(spot.sqz, spot.key), fq = SQZ_FREQ[spot.sqz][spot.key];
    allowed = a.split("");
    rows = [["3", "Squeeze", "--raise", fq[0] / 100], ["C", "call", "--call", fq[1] / 100], ["F", "fold", "--fold", fq[2] / 100]];
    best = allowed.map(x => ({ "3": "Squeeze", C: "call", F: "fold" })[x]).join(" 或 ");
    reason = `<b>${spot.key}：</b>${handWhy(spot.key, fq)} <span class="spotwhy">多人参考策略：${sp.opener} open 到 ${sp.openTo}bb，${sp.caller} 跟注，轮到 ${sp.hero} 决定 Squeeze / call / fold。</span>`;
  } else if (spot.pf) {
    const ev = pfEV(spot.role, spot.stack, spot.key), act = spot.role === "push" ? "all-in" : "call";
    allowed = Math.abs(ev) < PF_CLOSE ? ["A", "F"] : ev > 0 ? ["A"] : ["F"];
    const on = ev > 0 ? 1 : 0, mix = allowed.length > 1;
    rows = [["A", act, spot.role === "push" ? "--raise" : "--call", mix ? 0.5 : on], ["F", "fold", "--fold", mix ? 0.5 : 1 - on]];
    best = mix ? `${act} 或 fold` : ev > 0 ? act : "fold";
    const pctR = Math.round(pfPct(spot.role, spot.stack));
    reason = spot.role === "push"
      ? `SB 持有 ${spot.stack}bb 时，精确计算建议用约 ${pctR}% 的手牌 all-in。`
      : `BB 持有 ${spot.stack}bb 时，精确计算建议用约 ${pctR}% 的手牌 call 对手的 all-in。`;
    const diff = Math.abs(ev).toFixed(2);
    evText = mix ? `两个选项的 EV 几乎相同：相差仅 ${diff}bb。`
      : `${ev > 0 ? act : "fold"} 平均比 ${ev > 0 ? "fold" : spot.role === "push" ? "all-in" : "call"} <span class="pos">多赢 ${diff}bb</span>。`;
  } else if (vs) {
    const a = vsAction(vs, spot.key), fq = VS_FREQ[vs] && VS_FREQ[vs][spot.key];
    allowed = a.split("");
    const share = x => fq ? fq["3CF".indexOf(x)] / 100 : a.includes(x) ? 1 / a.length : 0;
    rows = [["3", reName(vs), "--raise", share("3")], ["C", "call", "--call", share("C")], ["F", "fold", "--fold", share("F")]];
    best = allowed.map(x => ({ "3": reName(vs), C: "call", F: "fold" })[x]).join(" 或 ");
    // why this hand plays this way first; the spot in words after it, numbers only in the bars
    reason = (fq ? `<b>${spot.key}：</b>${handWhy(spot.key, fq)} ` : "") + `<span class="spotwhy">${vsContext(vs)}</span>`;
  } else if (RFI_FREQ[spot.pos]) {
    const fq = RFI_FREQ[spot.pos][spot.key], L = mixLetters(fq, ["R", "L", "F"]);
    allowed = L.split("");
    const name = { R: "raise", L: "limp", F: "fold" };
    rows = [["R", "raise", "--raise", fq[0] / 100]].concat(limpsFrom(spot.pos) ? [["L", "limp", "--call", fq[1] / 100]] : []).concat([["F", "fold", "--fold", fq[2] / 100]]);
    best = allowed.map(x => name[x]).join(" 或 ");
    const st = rangeStats(spot.pos);
    reason = `<b>${spot.key}（${SEAT_NAME[spot.pos]}）：</b>${rfiWhy(spot.key, spot.pos, L)}`
      + ` 在 ${spot.pos}，完美策略约用 ${Math.round(st.pct)}% 的手牌 raise` + (st.limpPct >= 1 ? `，约 ${Math.round(st.limpPct)}% limp。` : "。");
  } else {
    const a = actionOf(spot.pos, spot.key);
    allowed = a === "M" ? ["R", "F"] : [a];
    const r = a === "R" ? 1 : a === "M" ? 0.5 : 0;
    rows = [["R", "raise", "--raise", r], ["F", "fold", "--fold", 1 - r]];
    best = a === "R" ? "raise" : a === "F" ? "fold" : "raise 或 fold";
    const pct = Math.round(rangeStats(spot.pos).pct);
    reason = `<b>${spot.key}（${SEAT_NAME[spot.pos]}）：</b>${rfiWhy(spot.key, spot.pos, a === "M" ? "RF" : a)}`
      + ` 在 ${spot.pos} 你大约 open ${pct}% 的手牌。`;
  }
  const ok = allowed.includes(choice);
  if (spot.sqz) { S.stats.sqz = S.stats.sqz || {}; if (!S.stats.sqz[spot.sqz]) S.stats.sqz[spot.sqz] = { n: 0, c: 0 }; }
  bump(S.stats.pre, ok); bump(spot.sqz ? S.stats.sqz[spot.sqz] : spot.pf ? S.stats.pf[spot.stack] : vs ? S.stats.vs[vs] : S.stats.pos[spot.pos], ok); bump(session, ok); drillTick(ok);
  if (!ok && !spot.sqz) {
    const mk = (spot.pf ? `PF${spot.role}${spot.stack}` : vs || spot.pos) + "|" + spot.key; S.stats.miss[mk] = (S.stats.miss[mk] || 0) + 1;
    const q = { pos: spot.pos, vs, pf: spot.pf, role: spot.role, stack: spot.stack, key: spot.key, due: handNo + 4 };
    reviewQ.push(q);
  }
  save();
  const chosenId = choice === "R" && (vs || spot.sqz) ? "3" : choice, mine = rows.find(r => r[0] === chosenId), top = rows.reduce((a, r) => (r[3] > a[3] ? r : a), rows[0]);
  if (spot.pf) {
    const ev = pfEV(spot.role, spot.stack, spot.key), diff = Math.abs(ev).toFixed(2), mix = allowed.length > 1;
    kstats([{ big: `<span dir="ltr">${ok ? (mix ? `≈ ${diff}bb` : `+${diff}bb`) : `−${diff}bb`}</span>`, label: mix ? "两种动作的 EV 差：微乎其微" : ok ? "相比另一选项多赢" : "损失 EV", tone: ok ? (mix ? "close" : "good") : "bad" },
      { big: best, label: "完美策略" }]);
    evText = "";
  } else {
    const pc = Math.round(mine[3] * 100);
    kstats([{ big: `${pc}%`, label: "完美策略使用此动作的频率", tone: ok ? "good" : "bad" },
      { big: top[1], label: `完美策略首选 · ${Math.round(top[3] * 100)}%` }]);
  }
  $("#evline").hidden = !evText; $("#evline").innerHTML = evText;
  $("#result").className = "result " + (ok ? "good" : "bad");
  $("#vIcon").textContent = ok ? "✓" : "✕";
  $("#vTitle").textContent = ok ? "正确" : "不是最佳选择";
  $("#vSub").textContent = !(allowed.length > 1) ? "" : spot.pf
    ? `${spot.role === "push" ? "all-in" : "call"} 和 fold 的 EV 几乎相同（相差 ${Math.abs(pfEV(spot.role, spot.stack, spot.key)).toFixed(2)}bb），两者都算正确。`
    : "这里两种动作都可以。";
  $("#reason").innerHTML = reason + (ok ? "" : `<span class="retry-note">稍后你会再次遇到这手牌。</span>`);
  if (spot.pf && allowed.length > 1) $("#reason").innerHTML += " " + pfEdge(spot.role, spot.stack, spot.key);
  $("#strat").innerHTML = stratRows(rows, choice === "R" && (vs || spot.sqz) ? "3" : choice);
  $("#fbChart").innerHTML = spot.sqz ? `<div class="grid" dir="ltr" role="img" aria-label="多人 Squeeze 参考图表">${ALL_KEYS.map(k => { const a = sqzAction(spot.sqz, k); const cls = a === "3" ? "v3" : a === "C" ? "vC" : a === "3C" ? "v3C" : a === "3F" ? "v3F" : a === "CF" ? "vCF" : "vF"; return `<div class="cell ${cls}${k === spot.key ? " mark" : ""}">${k}</div>`; }).join("")}</div>` + `<div class="legend"><span><i class="lg-r"></i>Squeeze</span><span><i class="lg-c"></i>call</span><span><i class="lg-f"></i>fold</span></div>` : spot.pf ? pfGridHTML(spot.role, spot.stack, spot.key) + legendHTML("pf", spot.role) : gridHTML(spot.pos, spot.key, vs) + legendHTML(vs ? "vs" : "rfi", vs ? vs : !vs && limpsFrom(spot.pos) ? "limp" : "");
  $("#fbChart").hidden = true; $("#chartToggle").textContent = "显示此场景的图表";
  $("#actionsWrap").hidden = true; $("#tip").hidden = true; $("#result").hidden = false;
  renderTop();
  $("#nextBtn").focus({ preventScroll: true });
  showResult();
}
// Bring the result into view above the tab bar: all of it when it fits, else its top
function showResult() {
  const r = $("#result"), fits = r.offsetHeight + 150 < innerHeight;
  r.scrollIntoView({ block: fits ? "nearest" : "start", behavior: "smooth" });
}
$("#chartToggle").onclick = () => {
  const h = !$("#fbChart").hidden; $("#fbChart").hidden = h;
  $("#chartToggle").textContent = h ? "显示此场景的图表" : "隐藏图表";
  if (!h) $("#fbChart").scrollIntoView({ block: "nearest", behavior: "smooth" });
};
$("#nextBtn").onclick = () => {
  if (spot && spot.hand && hand && !hand.finished) return;   // a full hand moves on by itself
  nextSpot(); window.scrollTo({ top: 0, behavior: "smooth" });
};

function gridHTML(pos, mark, vs) {
  let h = '<div class="grid" dir="ltr" role="img" aria-label="所有起手牌图表">';
  for (let r = 0; r < 13; r++) for (let c = 0; c < 13; c++) {
    const k = cellKey(r, c), cls = vs ? "v" + vsAction(vs, k) : actionOf(pos, k);
    h += `<div class="cell ${cls}${k === mark ? " mark" : ""}">${k}</div>`;
  }
  return h + "</div>";
}
function pfGridHTML(role, st, mark) {
  let h = '<div class="grid" dir="ltr" role="img" aria-label="短筹码图表">';
  for (let r = 0; r < 13; r++) for (let c = 0; c < 13; c++) {
    const k = cellKey(r, c), ev = pfEV(role, st, k);
    const cls = Math.abs(ev) < PF_CLOSE ? "pM" : ev > 0 ? "pR" : "F";
    h += `<div class="cell ${cls}${k === mark ? " mark" : ""}">${k}</div>`;
  }
  return h + "</div>";
}
function legendHTML(kind, role) {
  const either = `<span><i class="lg-m"></i>双色 = 两个动作都可以</span>`;
  return `<div class="legend">` + (kind === "vs"
    ? `<span><i class="lg-r"></i>${role ? reName(role) : "3-bet"}</span><span><i class="lg-c"></i>call</span><span><i class="lg-f"></i>fold</span>${either}`
    : kind === "pf" ? `<span><i class="lg-r"></i>${role === "push" ? "all-in" : "call"}</span><span><i class="lg-f"></i>fold</span>${either}`
    : `<span><i class="lg-r"></i>raise</span>${role === "limp" ? `<span><i class="lg-c"></i>limp</span>` : ""}<span><i class="lg-f"></i>fold</span>${either}`) + `</div>`;
}

// ===== After the flop (TexasSolver data in POST) =====
// Each flop: { b: board, spot, pot, stack, exploit, n: { path: node }, R: [IP weights, OOP weights] }.
// A path is the flop action so far, out-of-position player first, joined by "/": "" = OOP to act,
// "CHECK" = IP after a check, "CHECK/BET 2.000000" = OOP facing that bet, and so on.
// A node is { a: actions, p: 0 (IP) or 1 (OOP) to act, s: {combo: [freq %]}, e: {combo: [EV]} }.
// post_data.js is stored compactly (compact() in solver/process.py) and expanded here on load;
// EVs come back as minus the loss against the best play, so differences between actions are exact.
// pot and stacks come with each flop (from the solver input); "pre" describes the preflop action
const POST_SPOTS = {
  BTN_BB:    { name: "BTN vs BB", ip: "BTN", oop: "BB", pot: 5.5, stack: 97.5, pre: f => `BTN open 到 ${(f.pot - 0.5) / 2}bb，BB call。` },
  CO_BB:     { name: "CO vs BB", ip: "CO", oop: "BB", pot: 5.5, stack: 97.5, pre: f => `CO open 到 ${(f.pot - 0.5) / 2}bb，BB call。` },
  SB_BB:     { name: "SB vs BB", ip: "BB", oop: "SB", pot: 6, stack: 97, pre: f => `SB open 到 ${f.pot / 2}bb，BB call。` },
  SB_BB_L:   { name: "limp 底池", ip: "BB", oop: "SB", pot: 2, stack: 99, pre: () => "SB limp，BB check。" },
  SB_BB_LR:  { name: "limp 后 raise", ip: "BB", oop: "SB", pot: 5, stack: 97.5, pre: f => `SB limp，BB raise 到 ${f.pot / 2}bb，SB call。` },
  BTN_BB_3B: { name: "3-bet 底池", ip: "BTN", oop: "BB", pot: 22.5, stack: 89, pre: f => `BTN open，BB 3-bet 到 ${(f.pot - 0.5) / 2}bb，BTN call。` },
};
function expandPost(f) {
  let r;
  if (f.H) {                                            // compact format
    const lists = f.H.map(h => h.match(/..../g));
    const node = n => {
      const hands = lists[n.h], k = n.a.length, s = {}, e = n.e ? {} : null;
      hands.forEach((c, j) => {
        s[c] = n.s.slice(j * k, j * k + k);
        if (e) { const l = n.e.slice(j * k, j * k + k); e[c] = l[0] < 0 ? l.map(() => null) : l.map(x => -x / 100); }
      });
      return e ? { a: n.a, p: n.p, s, e } : { a: n.a, p: n.p, s };
    };
    r = { b: f.b, spot: f.spot, pot: f.pot, stack: f.stack, exploit: f.exploit, R: f.R, n: {} };
    for (const path in f.n) r.n[path] = node(f.n[path]);
  } else if (f.n) r = f;
  else {                                                // first format: BTN vs BB, { ip, vsBet, vsRaise }
    r = { b: f.b, exploit: f.exploit, n: {} };
    if (f.ip) r.n.CHECK = Object.assign({ p: 0 }, f.ip);
    for (const k in f.vsBet || {}) r.n["CHECK/" + k] = Object.assign({ p: 1 }, f.vsBet[k]);
    for (const k in f.vsRaise || {}) r.n["CHECK/" + k.replace("|", "/")] = Object.assign({ p: 0 }, f.vsRaise[k]);
  }
  r.spot = r.spot || "BTN_BB";
  const m = POST_SPOTS[r.spot] || {};
  r.pot = r.pot || m.pot || 5.5; r.stack = r.stack || m.stack || 97.5;
  return r;
}
// Flops are fetched when needed from post/<SPOT>/<board>.json (written by solver/process.py) and listed
// in POST_INDEX, which is embedded: [{s: spot, b: board, k: [node kinds]}]. POST[i] holds flop i of the
// index once loaded (null while loading); a pool of loaded flops feeds the drills, topped up every hand.
const POST_LIST = typeof POST_INDEX !== "undefined" ? POST_INDEX : [];
const POST = [];
const HAS_POST = POST_LIST.length > 0;
const POST_POOL = 12, POST_KEEP = 40;
let postLoading = 0, postLoadError = "";
const postPending = new Set();                          // flop loads in flight, so a second caller can wait for them
const postWanted = i => S.postSpots.includes(POST_LIST[i].s) && POST_LIST[i].k.some(k => S.postKinds.includes(k));
// One flop's JSON. The itch.io build (scripts/itch_build.py) packs POST_SHARD flops per file to stay under its
// file-count limit and sets window.POST_SHARD; the website serves one file per flop.
const postShards = new Map();
function fetchFlop(i) {
  const json = url => fetch(url).then(r => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); });
  const per = window.POST_SHARD;
  if (!per) return json(`post/${POST_LIST[i].s}/${POST_LIST[i].b}.json`);
  const n = Math.floor(i / per);
  if (!postShards.has(n)) {
    postShards.set(n, json(`post/shard-${n}.json`).catch(e => { postShards.delete(n); throw e; }));
    if (postShards.size > 8) postShards.delete(postShards.keys().next().value);   // keep memory bounded
  }
  return postShards.get(n).then(list => list[i % per]);
}
function loadFlop(i) {
  if (POST[i] !== undefined) return Promise.resolve(POST[i]);
  POST[i] = null; postLoading++;
  const job = fetchFlop(i)
    .then(f => { POST[i] = expandPost(f); postLoadError = ""; return POST[i]; })
    .catch(() => {
      delete POST[i];
      postLoadError = location.protocol === "file:" ? "请通过网站地址打开 RangeLab（而非本地文件）以加载 flop 数据。"
        : "无法加载 flop 数据，请检查网络后重试。";
    })
    .finally(() => { postLoading--; postPending.delete(job); });
  postPending.add(job);
  return job;
}
const loadedWanted = () => POST.map((f, i) => (f ? i : -1)).filter(i => i >= 0 && postWanted(i));
function topUpPool(extra = 0) {
  // forget the oldest flops beyond POST_KEEP, except the current one and those waiting for a second try
  const loaded = POST.map((f, i) => (f ? i : -1)).filter(i => i >= 0);
  const pinned = new Set(reviewQ.filter(q => q.post).map(q => q.flop).concat(spot && spot.post ? [spot.flop] : []));
  for (const i of loaded.slice(0, Math.max(0, loaded.length - POST_KEEP))) if (!pinned.has(i)) delete POST[i];
  const want = Math.max(0, POST_POOL - loadedWanted().length - postLoading) + extra;
  const cand = POST_LIST.map((x, i) => i).filter(i => POST[i] === undefined && postWanted(i));
  const jobs = [];
  // spot first, then a flop of it: BTN vs BB has far more solved flops than the other spots
  for (let n = 0; n < want && cand.length; n++) {
    const spots = [...new Set(cand.map(i => POST_LIST[i].s))], sp = spots[Math.floor(Math.random() * spots.length)];
    const mine = cand.filter(i => POST_LIST[i].s === sp), pick = mine[Math.floor(Math.random() * mine.length)];
    cand.splice(cand.indexOf(pick), 1); jobs.push(loadFlop(pick));
  }
  // nothing new to fetch: wait for the loads already in flight; with none either, say so ("idle"), so callers
  // don't loop straight back here (showPostLoading -> nextSpot -> showPostLoading froze the page)
  if (!jobs.length) return postPending.size ? Promise.all([...postPending]) : Promise.resolve("idle");
  return Promise.all(jobs);
}
const spotMeta = f => POST_SPOTS[f.spot] || { name: f.spot, ip: "BTN", oop: "BB" };
const seatOf = (f, p) => p === 0 ? spotMeta(f).ip : spotMeta(f).oop;
const cardOf = s => RANKS.indexOf(s[0]) * 4 + "shdc".indexOf(s[1]);
const comboCards = c => [cardOf(c.slice(0, 2)), cardOf(c.slice(2, 4))];
const boardCards = b => [0, 2, 4].map(i => cardOf(b.slice(i, i + 2)));
function comboKey(c) {
  const [a, b] = comboCards(c), ra = a >> 2, rb = b >> 2;
  if (ra === rb) return RANKS[ra] + RANKS[rb];
  return RANKS[Math.max(ra, rb)] + RANKS[Math.min(ra, rb)] + ((a & 3) === (b & 3) ? "s" : "o");
}
// preflop weight of a hand in the range of player p (from the solver input; first data: the app charts)
function weightOf(f, p, combo) {
  const k = comboKey(combo);
  if (f.R) { const w = f.R[p][k]; return w === undefined ? 1 : w; }
  return p === 0 ? ({ R: 1, M: 0.5 })[actionOf("BTN", k)] || 0 : ({ C: 1, CF: 0.5, "3C": 0.5 })[vsAction("BB_vs_BTN", k)] || 0;
}
const pathActs = path => path ? path.split("/") : [];
const amtOf = a => +a.split(" ")[1];
// chips each player has put in on the flop so far: [IP, OOP]; RAISE amounts are "raise to" totals
function streetCommits(path) {
  const c = [0, 0]; let actor = 1;
  for (const a of pathActs(path)) {
    const w = a.split(" ")[0];
    if (w === "BET" || w === "RAISE") c[actor] = amtOf(a);
    else if (w === "CALL") c[actor] = c[1 - actor];
    actor = 1 - actor;
  }
  return c;
}
const toCallAt = (path, p) => { const c = streetCommits(path); return Math.max(0, c[1 - p] - c[p]); };
const potAt = (f, path) => { const c = streetCommits(path); return f.pot + c[0] + c[1]; };
function nodeKind(path) {
  const acts = pathActs(path);
  if (!acts.length) return "first";
  const w = acts[acts.length - 1].split(" ")[0];
  return w === "CHECK" ? "vsCheck" : w === "BET" ? "vsBet" : "vsRaise";
}
const KIND_NAME = { first: "率先行动", vsCheck: "面对 check", vsBet: "面对 bet", vsRaise: "面对 raise" };
const KINDS = ["first", "vsCheck", "vsBet", "vsRaise"];
const postPaths = f => Object.keys(f.n).filter(k => f.n[k].a.length > 1);
const POST_KINDS_PRESENT = KINDS.filter(k => POST_LIST.some(x => x.k.includes(k)));
const POST_SPOTS_PRESENT = [...new Set(POST_LIST.map(x => x.s))];
if (HAS_POST) {
  S.postKinds = (S.postKinds || []).filter(k => POST_KINDS_PRESENT.includes(k));
  if (!S.postKinds.length) S.postKinds = POST_KINDS_PRESENT.slice();
  S.postSpots = (S.postSpots || []).filter(k => POST_SPOTS_PRESENT.includes(k));
  if (!S.postSpots.length) S.postSpots = POST_SPOTS_PRESENT.slice();
  S.postStreets = (S.postStreets || ["flop", "river"]).filter(k => k === "flop" || k === "river");
  if (!S.postStreets.length) S.postStreets = ["flop", "river"];
}
const postStatKey = (f, path) => `${f.spot}:${nodeKind(path)}`;
const postStatName = key => { const [s, k] = key.split(":"), name = KIND_NAME[k];
  return POST_SPOTS_PRESENT.length > 1 ? `${(POST_SPOTS[s] || { name: s }).name}: ${KIND_NAME[k]}` : name; };
function actLabel(a, f, path, p) {
  const w = a.split(" ")[0], amt = amtOf(a);
  if (w === "CHECK") return ["check", "", "--call"];
  if (w === "FOLD") return ["fold", "", "--fold"];
  if (w === "CALL") return ["call", `再补 ${+toCallAt(path, p).toFixed(2)}bb`, "--call"];
  if (w === "BET" && amt >= f.stack - 0.01) return ["all-in", `${amt}bb`, "--raise"];
  if (w === "BET") { const pot = potAt(f, path); return [`bet ${amt}bb`, `${Math.round(amt / pot * 100)}% 底池`, amt / pot < 0.5 ? "--close" : "--raise"]; }
  if (amt >= f.stack - 0.01) return ["all-in", `${amt}bb`, "--raise"];
  return [`raise 到 ${amt}bb`, "", "--raise"];
}
// "The Big Blind checked. You bet 2bb. The Big Blind raised to 7bb."
function narrate(f, path, p) {
  const m = spotMeta(f), seats = [m.ip, m.oop], out = []; let actor = 1;
  for (const a of pathActs(path)) {
    const w = a.split(" ")[0], me = actor === p, who = me ? "你" : seatWho(seats[actor]);
    if (w === "CHECK") out.push(`${who} check。`);
    else if (w === "BET") out.push(`${who} bet ${amtOf(a)}bb。`);
    else if (w === "RAISE") out.push(`${who} raise 到 ${amtOf(a)}bb。`);
    actor = 1 - actor;
  }
  return out.join(" ");
}
function samplePost() {
  const pool = loadedWanted();
  if (!pool.length) return null;                      // nothing loaded yet: the caller shows "Loading"
  for (let tries = 0; tries < 40; tries++) {
    const fi = pool[Math.floor(Math.random() * pool.length)], f = POST[fi];
    // pick the kind of decision first (evenly), then a node of that kind: a full-tree flop has more
    // raise nodes than anything else, and picking nodes directly would make most hands raise spots
    const byKind = {};
    for (const k of postPaths(f)) if (S.postKinds.includes(nodeKind(k))) (byKind[nodeKind(k)] = byKind[nodeKind(k)] || []).push(k);
    const kinds = Object.keys(byKind);
    if (!kinds.length) continue;
    const paths = byKind[kinds[Math.floor(Math.random() * kinds.length)]];
    const path = paths[Math.floor(Math.random() * paths.length)], node = f.n[path];
    let combos = Object.keys(node.s).filter(c => weightOf(f, node.p, c) > 0);
    if (!combos.length) continue;
    if (Math.random() < 0.5) { const mixed = combos.filter(c => Math.max(...node.s[c]) < 85); if (mixed.length) combos = mixed; }
    let tot = 0; const w = combos.map(c => (tot += weightOf(f, node.p, c)));
    const x = Math.random() * tot, combo = combos[w.findIndex(v => v >= x)] || combos[0];
    return { post: true, flop: fi, path, combo, key: comboKey(combo), pos: seatOf(f, node.p) };
  }
  return null;
}
function showPostLoading() {
  $("#table").innerHTML = `<div class="oval"></div>`;
  $("#situation").textContent = postLoadError || "正在加载 flop 数据…";
  $("#actionsWrap").hidden = true; $("#result").hidden = true; $("#tip").hidden = true; $("#reviewTag").hidden = true;
  if (postLoadError && !postLoading) return;
  topUpPool().then(r => { if (r !== "idle" && S.mode === "post" && (!spot || !spot.post)) nextSpot(); });
}
// With EVs: grade by bb lost against the best play (a mixed play the solver uses 40%+ is always fine).
// Without: by how often the solver picks the play.
// In equilibrium every play the solver mixes in has the same EV, but TexasSolver's per-action EVs come from
// its current iteration, not the averaged strategy we show, so they are noisy for plays it does use. So:
// a play used IN_MIX % or more is part of the solver's mix (correct; 40%+ or its top play, otherwise okay
// without EVs); a play it rarely uses is graded by how many bb it gives up, which is where EVs are informative.
// A rare play is never called "correct", even when it costs almost nothing: at best it is "okay".
const EV_OK = 0.05, EV_CLOSE = 0.25, IN_MIX = 15;   // bb; 0.25bb is about 5% of a 5.5bb pot
const evOf = ev => ev && ev.every(x => x !== null) ? ev : null;
function postGrade(freqs, i, ev) {
  const f = freqs[i], top = Math.max(...freqs);
  ev = evOf(ev);
  if (ev) {
    if (f >= IN_MIX || f === top) return "good";
    const loss = Math.max(...ev) - ev[i];
    return loss <= EV_CLOSE ? "close" : "bad";
  }
  return f >= 40 || f === top ? "good" : f >= IN_MIX ? "close" : "bad";
}
// share of the actor's range (weighted by preflop weight) that takes each action at a node
function rangeShares(f, node) {
  const sums = node.a.map(() => 0); let tot = 0;
  for (const [c, fr] of Object.entries(node.s)) { const w = weightOf(f, node.p, c); tot += w; fr.forEach((x, i) => sums[i] += x * w); }
  return sums.map(s => tot ? s / tot : 0);
}

// plain-English name for two hole cards on a flop
// noDraws: leave the draw words out (hand.js uses this on the river). DRAW_TAIL_RE matches the draw part of the result.
const DRAW_TAIL_RE = /(^|，带 )(同花听牌|两头顺听牌|卡顺听牌).*$/;
function describeHand(hole, board, noDraws) {
  const all = [...hole, ...board], R = c => c >> 2, S = c => c & 3;
  const rc = new Array(13).fill(0); all.forEach(c => rc[R(c)]++);
  const br = board.map(R).sort((a, b) => b - a), [h1, h2] = hole.map(R).sort((a, b) => b - a);
  const N = r => RANK_NAME[RANKS[r]], P = r => RANK_PLURAL[RANKS[r]];
  const sc = [0, 0, 0, 0]; all.forEach(c => sc[S(c)]++);
  const heroSuit = s => hole.some(c => S(c) === s);
  let made = null;
  const mask = all.reduce((m, c) => m | 1 << R(c), 0);
  const st = straightHigh(mask);
  const fl = sc.findIndex(n => n >= 5);
  const cnt = hole.map(c => rc[R(c)]);
  if (fl >= 0) made = "同花";
  else if (st >= 0 && (straightHigh(board.reduce((m, c) => m | 1 << R(c), 0)) < 0)) made = "顺子";
  if (!made) {
    if (cnt.includes(4)) made = "四条";
    else if (rc.filter(n => n >= 3).length && rc.filter(n => n >= 2).length >= 2) made = "葫芦";
    else if (h1 === h2 && rc[h1] === 3) made = `${P(h1)} set`;
    else if (cnt.includes(3)) made = `三条 ${P(hole.map(R).find(r => rc[r] === 3))}`;
    else if (h1 !== h2 && rc[h1] === 2 && rc[h2] === 2) made = "两对";
    else if (h1 === h2 && h1 > br[0]) made = `超对（${P(h1)}）`;
    else if (h1 === h2) made = `低于顶牌的口袋对（${P(h1)}）`;
    else {
      const pr = [h1, h2].find(r => rc[r] === 2);
      if (pr !== undefined) {
        const kick = pr === h1 ? h2 : h1;
        made = pr === br[0] ? `顶对（${P(pr)}）带 ${N(kick)} kicker` : pr === br[1] ? `第二对（${P(pr)}）` : `底对（${P(pr)}）`;
      }
    }
  }
  const draws = [];
  if (fl < 0) { const s4 = sc.findIndex(n => n === 4); if (s4 >= 0 && heroSuit(s4)) draws.push("同花听牌"); }
  if (st < 0) {
    // ranks that would complete a straight; with 3 board cards any straight must use a hole card
    let outs = 0;
    for (let r = 0; r < 13; r++) if (!(mask & 1 << r) && straightHigh(mask | 1 << r) >= 0) outs++;
    if (outs >= 2) draws.push("两头顺听牌"); else if (outs === 1) draws.push("卡顺听牌");
  }
  if (!made && h1 > br[0] && h2 > br[0]) made = "两张高牌";
  if (!made) made = draws.length ? null : `${N(h1)} 高牌`;
  if (noDraws) return made || "";
  return [made, draws.join("和")].filter(Boolean).join("，带 ");
}
// ===== Live-solved River spots (using app/river/worker.js + river_solver.wasm) =====
let RIVER_WORKER = null, RIVER_WID = 0;
function pickFlopExitLine(f) {
  const candidates = [];
  for (const path of Object.keys(f.n)) {
    const nd = f.n[path], acts = pathActs(path);
    if (nd.a.includes("CALL")) candidates.push({ path, end: "CALL" });
    else if (acts.length >= 1 && acts[acts.length - 1] === "CHECK" && nd.a.includes("CHECK")) candidates.push({ path, end: "CHECK" });
  }
  if (!candidates.length) return { line: "CHECK/CHECK", pot: f.pot, stack: f.stack };
  const pick = candidates[Math.floor(Math.random() * candidates.length)];
  const full = pick.path ? pick.path + "/" + pick.end : pick.end;
  const c = streetCommits(full);
  return { line: full, pot: +(f.pot + c[0] + c[1]).toFixed(2), stack: Math.max(2, +(f.stack - Math.max(c[0], c[1])).toFixed(2)) };
}
function thinRangesByLine(f, line) {
  const W = [0, 1].map(p => {
    const nd0 = Object.values(f.n).find(n => n.p === p);
    const out = {};
    if (nd0) for (const c in nd0.s) out[c] = weightOf(f, p, c);
    return out;
  });
  const acts = pathActs(line);
  acts.forEach((a, i) => {
    const pth = acts.slice(0, i).join("/");
    const nd = f.n[pth];
    if (!nd) return;
    const j = nd.a.indexOf(a);
    if (j < 0) return;
    const nw = {}; let any = false;
    for (const c in W[nd.p]) {
      const x = W[nd.p][c] * (nd.s[c] ? nd.s[c][j] / 100 : 0);
      if (x > 0) { nw[c] = x; any = true; }
    }
    if (any) W[nd.p] = nw;
  });
  return W;
}
function parseRiverNodes(res, riverPot) {
  const out = [];
  const walk = (tok, path, commits) => {
    for (let pl = 0; pl < 2; pl++) {
      const prof = res.players[pl].profile[tok || "root"];
      if (!prof) continue;
      const p = pl === 0 ? 1 : 0, toCall = Math.max(0, commits[1 - p] - commits[p]);
      const a = prof.actions.map(t => t === "f" ? "FOLD" : t === "c" ? (toCall > 0 ? "CALL" : "CHECK")
        : t[0] === "b" ? `BET ${+(+t.slice(1) / 100).toFixed(1)}` : `RAISE ${+(commits[1 - p] + +t.slice(1) / 100).toFixed(1)}`);
      const s = {};
      res.players[pl].hands.forEach((hs, i) => { s[handKey(hs)] = prof.strategy[i].map(x => Math.round(x * 100)); });
      if (a.length > 1) out.push({ path, tok: tok || "root", node: { a, p, s, tokens: prof.actions, river: true } });
      if (pathActs(path).length >= 2) return;
      prof.actions.forEach((t, i) => {
        if (t === "f" || (t === "c" && (toCall > 0 || path !== ""))) return;
        const nc = commits.slice();
        if (t[0] === "b") nc[p] += +t.slice(1) / 100;
        else if (t[0] === "r") nc[p] = nc[1 - p] + +t.slice(1) / 100;
        walk(tok ? tok + "/" + t : t, path ? path + "/" + a[i] : a[i], nc);
      });
      return;
    }
  };
  walk("", "", [0, 0]);
  return out;
}
function startRiverDrill() {
  const pool = loadedWanted();
  if (!pool.length) { spot = null; showPostLoading(); return; }
  const fi = pool[Math.floor(Math.random() * pool.length)], f = POST[fi];
  const exit = pickFlopExitLine(f);
  const W = thinRangesByLine(f, exit.line);
  const flopBoard = boardCards(f.b), used = new Set(flopBoard);
  const board = flopBoard.slice();
  while (board.length < 5) {
    const c = Math.floor(Math.random() * 52);
    if (!used.has(c)) { used.add(c); board.push(c); }
  }
  const players = [1, 0].map(p => {
    const entries = Object.entries(W[p])
      .filter(([c, w]) => w > 0 && !comboCards(c).some(x => used.has(x)))
      .sort((a, b) => b[1] - a[1])
      .slice(0, 80);
    return { hands: entries.map(([c]) => c), weights: entries.map(([, w]) => +w.toPrecision(4)) };
  });
  if (players[0].hands.length < 6 || players[1].hands.length < 6) {
    const sp = makeSpot("post"); if (sp) { sp.cards = cardsForKey(sp.key); showSpot(sp, ""); } else showPostLoading();
    return;
  }
  const myId = ++RIVER_WID;
  $("#table").innerHTML = `<div class="oval"></div>`;
  $("#situation").textContent = "River 已发出，正在本地计算河牌 GTO 策略…";
  $("#actionsWrap").hidden = true; $("#result").hidden = true; $("#tip").hidden = true; $("#reviewTag").hidden = true;
  if (!RIVER_WORKER) RIVER_WORKER = new Worker("river/worker.js", { type: "module" });
  const spr = exit.stack / Math.max(1, exit.pot);
  const config = {
    board: board.map(cardStr),
    pot: Math.round(exit.pot * 100),
    stack: Math.round(exit.stack * 100),
    bet_sizes: [0.5, 0.75],
    include_all_in: spr <= 2.5,
    max_raises: 2,
    players,
  };
  RIVER_WORKER.onmessage = e => {
    if (e.data.id !== myId || S.mode !== "post") return;
    if (e.data.error) {
      const sp = makeSpot("post"); if (sp) { sp.cards = cardsForKey(sp.key); showSpot(sp, ""); } else showPostLoading();
      return;
    }
    const allNodes = parseRiverNodes(e.data, exit.pot);
    const nodes = allNodes.filter(x => !pathActs(x.path).some(a => (a.startsWith("BET ") || a.startsWith("RAISE ")) && amtOf(a) > exit.pot * 2.5));
    const safeNodes = nodes.length ? nodes : allNodes;
    const wanted = safeNodes.filter(x => S.postKinds.includes(nodeKind(x.path)));
    const pickPool = wanted.length ? wanted : safeNodes;
    if (!pickPool.length) {
      const sp = makeSpot("post"); if (sp) { sp.cards = cardsForKey(sp.key); showSpot(sp, ""); }
      return;
    }
    const chosen = pickPool[Math.floor(Math.random() * pickPool.length)];
    const avail = Object.keys(chosen.node.s);
    const hk = avail[Math.floor(Math.random() * avail.length)];
    const combo = hk.split(",").map(x => cardStr(+x)).join("");
    const flopSummary = `Flop ${exit.line === "CHECK/CHECK" ? "双方 check" : exit.line.split("/").map(a => a.startsWith("CHECK") ? "check" : a.startsWith("CALL") ? "call" : a.startsWith("BET") ? `bet ${amtOf(a)}bb` : `raise ${amtOf(a)}bb`).join(" → ")}`;
    const sp = {
      post: true, river: true, flop: fi, board, pot: exit.pot, stack: exit.stack,
      flopLine: exit.line, flopSummary, path: chosen.path, node: chosen.node, W,
      combo, key: comboKey(combo), pos: seatOf(f, chosen.node.p), cards: comboCards(combo),
    };
    showSpot(sp, "");
  };
  RIVER_WORKER.postMessage({ id: myId, config, iters: 120 });
}

function postTableHTML(f, path, combo, spObj) {
  const sp = spObj || spot, isRiv = sp && sp.river;
  const node = isRiv ? sp.node : f.n[path];
  const m = spotMeta(f), hero = node.p, hi = SEATS.indexOf(seatOf(f, hero)), c = streetCommits(path);
  const potVal = isRiv ? sp.pot : f.pot, stackVal = isRiv ? sp.stack : f.stack;
  const boardList = isRiv ? sp.board : boardCards(f.b);
  // each player's last action on this street, and whether it was a check-raise
  const last = [null, null], checked = [false, false]; let actor = 1;
  for (const a of pathActs(path)) { const w = a.split(" ")[0]; if (w === "CHECK") checked[actor] = true; last[actor] = w; actor = 1 - actor; }
  let html = `<div class="oval"></div>`;
  SEATS.forEach((s, i) => {
    const slot = SLOTS[(i - hi + 6) % 6], isHero = i === hi, pl = s === m.ip ? 0 : s === m.oop ? 1 : -1, active = pl >= 0;
    const w = active ? last[pl] : null, aggr = w === "BET" || w === "RAISE";
    const state = isHero ? "hero" : active ? (aggr ? "opener" : "") : "folded";
    const label = isHero ? "你" : !active ? "fold" : w === "CHECK" ? "check" : w === "BET" ? "bet" : w === "RAISE" ? (checked[pl] ? "check-raise" : "raise") : "";
    html += `<div class="seat ${state}" style="left:${slot[0]}%;top:${slot[1]}%"><div class="disc"><b>${s}</b><small>${stackVal}bb</small></div><span class="st">${label}</span></div>`;
    if (s === "BTN") html += dealerHTML(slot);
    if (active && c[pl] > 0) { const p = chipPos(slot, isRiv); html += `<div class="bet ${aggr ? "raise" : ""}" style="left:${p[0]}%;top:${p[1]}%"><i></i>${c[pl]}</div>`; }
  });
  html += `<div class="pot post">底池<b>${potVal}bb</b></div>`;
  html += `<div class="board${isRiv ? " wide" : ""}" dir="ltr">${boardList.map(cardHTML).join("")}</div>`;
  html += `<div class="herocards post-hero" dir="ltr">${comboCards(combo).map(cardHTML).join("")}</div>`;
  return html;
}
function postTipHTML(f, path, spObj) {
  const sp = spObj || spot, isRiv = sp && sp.river;
  const fCtx = isRiv ? { pot: sp.pot, stack: sp.stack, spot: f.spot } : f;
  const node = isRiv ? sp.node : f.n[path];
  const m = spotMeta(f), p = node.p, kind = nodeKind(path), call = toCallAt(path, p), pot = potAt(fCtx, path);
  let h = isRiv
    ? `<p><b>River（${(POST_SPOTS[f.spot] || { name: f.spot }).name} · 河牌实时 GTO）</b>：${m.pre ? m.pre(f) : ""} ${sp.flopSummary} · Turn 双方 check。${narrate(fCtx, path, p)}</p><p>河牌不再有后续发牌，只需关注成牌强度、对手范围和 ${T("pot odds")}。</p>`
    : `<p><b>Flop 后</b>：${m.pre ? m.pre(f) : ""} ${narrate(fCtx, path, p)}</p>`;
  if (!isRiv && kind === "first") h += `<p>你先行动。你是 preflop 加注者，因此现在 bet 叫 ${T("c-bet")}；check 可以控制底池。</p>`;
  else if (!isRiv && kind === "vsCheck") h += `<p>现在 bet 叫 ${T("c-bet")}。小注适合干燥牌面，大注通常配合强牌和好 ${T("draw")}。</p>`;
  else if (kind === "vsRaise" && pathActs(path).filter(a => a === "CHECK").length) h += `<p>${T("check-raise")} 通常代表强牌或大 ${T("draw")}。call 需要再补 ${+call.toFixed(2)}bb。</p>`;
  if (call > 0) h += `<p>${T("pot odds")}：至少需要约 ${Math.round(call / (pot + call) * 100)}% 胜率，call 才划算。</p>`;
  return h;
}
function postRows(f, node, path, fr, chosen, ev) {
  const best = ev ? Math.max(...ev) : 0;
  return postOrder(node.a).map(i => {
    const a = node.a[i], [name, , color] = actLabel(a, f, path, node.p);
    return `<div class="srow ${i === chosen ? "you" : ""}"><span>${name}</span><div class="sbar"><i style="width:${fr[i]}%;background:var(${color})"></i></div><em>${fr[i]}%</em></div>`;
  }).join("");
}
// 13x13 chart: each cell split by action share, averaged over the hand's suit combos in the range
function postGridHTML(f, node, path, markKey) {
  const per = {};
  if (node.river) {
    for (const [hk, fr] of Object.entries(node.s)) {
      const c = hk.split(",").map(x => cardStr(+x)).join("");
      const k = comboKey(c); (per[k] = per[k] || []).push(fr);
    }
  } else {
    for (const [c, fr] of Object.entries(node.s)) if (weightOf(f, node.p, c) > 0) { const k = comboKey(c); (per[k] = per[k] || []).push(fr); }
  }
  const colors = node.a.map(a => actLabel(a, f, path, node.p)[2]);
  let h = '<div class="grid postgrid" dir="ltr" role="img" aria-label="每手起手牌的 solver 策略">';
  for (let r = 0; r < 13; r++) for (let c = 0; c < 13; c++) {
    const k = cellKey(r, c), list = per[k];
    if (!list) { h += `<div class="cell F out${k === markKey ? " mark" : ""}">${k}</div>`; continue; }
    const avg = node.a.map((_, i) => list.reduce((s, fr) => s + fr[i], 0) / list.length);
    let at = 0; const stops = avg.map((x, i) => { const a = at; at += x; return `var(${colors[i]}) ${a}% ${at}%`; });
    h += `<div class="cell${k === markKey ? " mark" : ""}" style="background:linear-gradient(to right,${stops.join(",")})">${k}</div>`;
  }
  return h + "</div>" + `<div class="legend">${node.a.map((a, i) => `<span><i style="background:var(${colors[i]})"></i>${actLabel(a, f, path, node.p)[0]}</span>`).join("")}</div>`;
}
// the opponent's range at this point of the After the flop drill: their starting range, thinned by what they did
function oppRangeAt(f, path, opp) {
  const acts = pathActs(path), nd0 = Object.values(f.n).find(n => n.p === opp); if (!nd0) return {};
  const w = {}; for (const c in nd0.s) w[c] = weightOf(f, opp, c);
  acts.forEach((a, i) => {
    const nd = f.n[acts.slice(0, i).join("/")]; if (!nd || nd.p !== opp) return;
    const j = nd.a.indexOf(a); if (j < 0) return;
    for (const c in w) w[c] *= nd.s[c] ? nd.s[c][j] / 100 : 0;
  });
  return w;
}
// "You have top pair. You win about 72% against the hands they can have here: bet so worse hands pay you."
function postWhyDrill(f, node, path, top) {
  const isRiv = !!spot.river;
  const hc = comboCards(spot.combo), board = isRiv ? spot.board : boardCards(f.b);
  const words = isRiv ? (describeHand(hc, board, true) || `${RANK_NAME[RANKS[Math.max(...hc.map(x => x >> 2))]]} 高牌`) : describeHand(hc, board);
  const fCtx = isRiv ? { pot: spot.pot, stack: spot.stack, spot: f.spot } : f;
  return whyFromEq({ words, eq: null, w: node.a[top].split(" ")[0], call: toCallAt(path, node.p), pot: potAt(fCtx, path), river: isRiv }).text;
}
function postAnswer(i) {
  const rawF = POST[spot.flop], path = spot.path, isRiv = !!spot.river;
  const f = isRiv ? { pot: spot.pot, stack: spot.stack, spot: rawF.spot, b: rawF.b, n: rawF.n } : rawF;
  const node = isRiv ? spot.node : rawF.n[path];
  const fr = isRiv ? node.s[handKey(spot.combo)] : node.s[spot.combo];
  const ev = !isRiv && node.e && node.e[spot.combo], hasEv = !!evOf(ev);
  const grade = postGrade(fr, i, ev), ok = grade !== "bad";
  const label = a => actLabel(a, f, path, node.p)[0];
  const sk = isRiv ? `${rawF.spot}:river_${nodeKind(path)}` : postStatKey(rawF, path);
  if (!S.stats.post[sk]) S.stats.post[sk] = { n: 0, c: 0 };
  bump(S.stats.pre, ok); bump(S.stats.post[sk], ok); bump(session, ok); drillTick(ok);
  if (!ok && !isRiv) {
    const mk = `POST${spot.flop}:${path}|${spot.combo}`; S.stats.miss[mk] = (S.stats.miss[mk] || 0) + 1;
    reviewQ.push({ post: true, flop: spot.flop, path, combo: spot.combo, key: spot.key, pos: spot.pos, due: handNo + 4 });
  }
  save();
  const top = fr.indexOf(Math.max(...fr)), topName = label(node.a[top]);
  $("#result").className = "result " + grade;
  $("#vIcon").textContent = grade === "good" ? "✓" : grade === "close" ? "≈" : "✕";
  $("#vTitle").textContent = grade === "good" ? "正确" : grade === "close" ? "还不错" : "失误";
  const loss = hasEv ? Math.max(...ev) - ev[i] : null;
  kstats([{ big: `${fr[i]}%`, label: "完美策略使用此动作的频率", tone: grade },
    hasEv ? { big: loss < 0.005 ? "0bb" : `<span dir="ltr">−${loss.toFixed(2)}bb</span>`, label: loss < 0.005 ? "相比最佳动作的损失：无" : "相比最佳动作的 EV 损失（0 为完美）", tone: loss <= EV_OK ? "good" : loss <= EV_CLOSE ? "close" : "bad" }
      : { big: topName, label: `完美策略首选 · ${fr[top]}%` }]);
  $("#vSub").textContent = grade === "good" && fr[i] < 90 ? "完美策略在这里会混合打法。" : "";
  $("#reason").innerHTML = postWhyDrill(f, node, path, top) + (ok ? "" : `<span class="retry-note">稍后你会再次遇到这手牌。</span>`);
  $("#strat").innerHTML = postRows(f, node, path, fr, i, hasEv ? ev : null);
  $("#evline").hidden = true; $("#evline").innerHTML = "";
  $("#fbChart").innerHTML = postGridHTML(f, node, path, spot.key);
  $("#fbChart").hidden = true; $("#chartToggle").textContent = "显示此场景的图表";
  $("#actionsWrap").hidden = true; $("#tip").hidden = true; $("#result").hidden = false;
  renderTop();
  $("#nextBtn").focus({ preventScroll: true });
  showResult();
}

// ===== Math tab =====
function renderMath() {
  document.querySelectorAll("#mathSeg button").forEach(b => b.setAttribute("aria-pressed", b.dataset.m === S.mathMode));
  const m = S.mathMode;
  $("#mathEq").hidden = m !== "eq"; $("#mathOdds").hidden = m !== "odds"; $("#mathDec").hidden = m !== "dec";
  $("#mathTitle").textContent = { eq: "谁会赢？", odds: "pot odds 与 outs", dec: "call 还是 fold？" }[m];
  $("#mathSub").textContent = { eq: "双方现在 all-in，猜猜你的牌赢下的概率是多少。", odds: "判断 call 是否划算的关键数字。",
    dec: "你拿着听牌面对下注，当前价格划算吗？" }[m];
}
$("#mathSeg").addEventListener("click", e => { const b = e.target.closest("[data-m]"); if (!b) return; S.mathMode = b.dataset.m; save(); renderMath(); });

// ===== Who wins =====
let eqSpot = null, eqDone = false;
const EQ_POOL = ALL_KEYS.filter(k => actionOf("BTN", k) !== "F");
function newEquity() {
  let h1, h2;
  do { h1 = cardsForKey(EQ_POOL[Math.floor(Math.random() * EQ_POOL.length)]); h2 = cardsForKey(EQ_POOL[Math.floor(Math.random() * EQ_POOL.length)]); }
  while (new Set([...h1, ...h2]).size < 4);
  eqSpot = { h1, h2 }; eqDone = false;
  $("#eqHero").dir = $("#eqVil").dir = "ltr";
  $("#eqHero").innerHTML = h1.map(cardHTML).join(""); $("#eqVil").innerHTML = h2.map(cardHTML).join("");
  $("#eqSlider").value = 50; $("#eqVal").textContent = "50%"; $("#eqSlider").disabled = false;
  $("#eqResult").hidden = true; $("#eqCheck").hidden = false;
}
$("#eqSlider").oninput = e => $("#eqVal").textContent = e.target.value + "%";
$("#eqCheck").onclick = () => {
  if (eqDone) return; eqDone = true;
  const guess = +$("#eqSlider").value, real = equity(eqSpot.h1, eqSpot.h2, 12000), diff = Math.abs(real - guess);
  const ok = diff <= 4; bump(S.stats.eq, ok); save();
  $("#eqSlider").disabled = true;
  $("#eqResult").className = "result " + (ok ? "good" : diff <= 8 ? "close" : "bad");
  $("#eqIcon").textContent = ok ? "✓" : diff <= 8 ? "≈" : "✕";
  $("#eqTitle").textContent = `你的胜率是 ${Math.round(real)}%`;
  $("#eqSub").textContent = ok ? `你的猜测：${guess}%，非常准确！` : `你的猜测：${guess}%，相差 ${Math.round(diff)}%。`;
  $("#eqBar").style.width = real + "%"; $("#eqMark").style.left = guess + "%";
  $("#eqCheck").hidden = true; $("#eqResult").hidden = false; $("#eqNext").focus({ preventScroll: true });
};
$("#eqNext").onclick = newEquity;

// ===== Math as pictures: the cards, the outs in the deck, the price as a bar =====
const mathCards = ex => `<div class="mcards"><div><small>你的手牌</small><div class="mrow" dir="ltr">${ex.hand.map(cardHTML).join("")}</div></div><div><small>公共牌</small><div class="mrow" dir="ltr">${ex.board.map(cardHTML).join("")}</div></div></div>`;
// all 52 cards, one row per suit: outs lit, cards in sight crossed out
function deckHTML(ex) {
  const out = new Set(ex.outs), seen = new Set([...ex.hand, ...ex.board]);
  return `<div class="mdeck" aria-label="${ex.outs.length} 张 outs">` + [0, 1, 2, 3].map(su => `<div class="mdr ${SUIT_CLS[su]}" dir="ltr">` + [...RANKS].reverse().map(r => {
    const c = RANKS.indexOf(r) * 4 + su;
    return `<span class="${out.has(c) ? "out" : seen.has(c) ? "seen" : ""}">${r === "T" ? "10" : r}${SUIT_CH[su]}</span>`; }).join("") + "</div>").join("")
    + `<small><i class="out"></i> ${ex.outs.length} 张 outs <i class="seen"></i> 已出现</small></div>`;
}
// the price: your call against everything you can win, as one bar; hit = your chance, as a marker
function priceBar(bet, pot, hit) {
  const total = pot + 2 * bet, need = bet / total * 100;
  return `<div class="mprice"><div class="mpbar"><i class="you" style="width:${need}%"></i><i class="win" style="width:${100 - need}%"></i>${hit !== undefined ? `<b class="hit" style="left:${Math.min(hit, 100)}%"></b>` : ""}</div>`
    + `<small><span><i class="you"></i> 你的 call ${bet}bb</span><span><i class="win"></i> 底池 + 对手下注 ${Math.round((pot + bet) * 10) / 10}bb</span>${hit !== undefined ? `<span><b class="hit"></b> 中牌概率 ${Math.round(hit)}%</span>` : ""}</small></div>`;
}

// a bet size as a number: "½ 底池", "⅔ 底池", "1× 底池", "1.5× 底池"
const SIZE_FRAC = { 0.25: "¼", 0.33: "⅓", 0.5: "½", 0.66: "⅔", 0.75: "¾" };
const sizeTxt = f => SIZE_FRAC[f] ? SIZE_FRAC[f] + " 底池" : `${f}× 底池`;
// the price table: bet size → how often a call must win. "on" marks the row of this question.
function priceTableHTML(on) {
  return `<div class="ptable" aria-label="不同下注尺度的 call 赔率">` + [[0.25, "¼ 底池"], [0.33, "⅓"], [0.5, "½"], [0.66, "⅔"], [0.75, "¾"], [1, "1× 底池"]]
    .map(([f, l]) => `<span${f === on ? ' class="on"' : ""}><b>${l}</b>${PRICE(f)}%</span>`).join("") + `</div>`;
}

// ===== Quick math =====
let oq = null, oDone = false;
function newOdds() {
  oq = freshQuestion(oddsQuestion, S.mathMem); oDone = false;
  if (oq.type === "outs") oq.ex = outsExample(oq.outs, oq.flop ? 2 : 1);
  $("#oQ").innerHTML = oq.type === "pot"
    ? `底池：<b>${oq.pot}bb</b><br>对手下注 <b>${sizeTxt(oq.frac)}</b>：${oq.bet}bb。<br>你至少需要多少胜率，call 才划算？`
    : `${mathCards(oq.ex)}你是 ${oq.label}：<b>${oq.outs} ${T("outs")}</b>。<br>${oq.flop ? "还会发出两张牌。" : "还会发出一张牌。"}<br>你中牌的概率大约是多少？`;
  $("#oOpts").innerHTML = oq.options.map(o => `<button class="opt" data-v="${o}">${o}%</button>`).join("");
  $("#oResult").hidden = true;
}
$("#oOpts").addEventListener("click", e => {
  const b = e.target.closest("[data-v]"); if (!b || oDone) return; oDone = true;
  const ok = +b.dataset.v === oq.answer; bump(S.stats.odds, ok); rememberQuestion(S.mathMem, oq.key, ok); save();   // free practice: the math stage counts call or fold only
  [...$("#oOpts").children].forEach(x => { if (+x.dataset.v === oq.answer) x.classList.add("right"); else if (x === b) x.classList.add("wrong"); x.disabled = true; });
  $("#oResult").className = "result " + (ok ? "good" : "bad");
  $("#oIcon").textContent = ok ? "✓" : "✕";
  $("#oTitle").textContent = ok ? "正确" : `正确答案是 ${oq.answer}%`;
  if (oq.type === "pot") {
    const total = Math.round((oq.pot + oq.bet * 2) * 10) / 10;
    $("#oSub").textContent = "按常见下注尺度记忆：";
    $("#oWhy").innerHTML = priceBar(oq.bet, oq.pot) + priceTableHTML(oq.frac <= 1 ? oq.frac : null)
      + `${sizeTxt(oq.frac)}的下注需要 <b>${oq.answer}%</b>（<span dir="ltr">${oq.bet} ÷ ${total}</span>，与底池绝对大小无关）。胜率高于此值即可 call。`;
  } else {
    $("#oSub").textContent = "快速心算方法：";
    $("#oWhy").innerHTML = deckHTML(oq.ex) + `${oq.outs} 张 outs：<span dir="ltr">${oq.outs} × ${oq.flop ? 4 : 2} = ${oq.rule}%</span>。精确值为 ${oq.answer}%，牌桌上已经足够准确。`;
  }
  $("#oResult").hidden = false; $("#oNext").focus({ preventScroll: true });
});
$("#oNext").onclick = newOdds;

// ===== Call or fold: chance to hit vs. the price =====
let dq = null, dDone = false;
function newDecision() {
  dq = freshQuestion(decisionQuestion, S.mathMem); dDone = false;
  dq.ex = outsExample(dq.outs, dq.street === "turn" ? 1 : 2);
  const when = dq.allin ? "对手已 <b>all-in</b>，你将同时看到 turn 和 river。"
    : dq.street === "flop" ? "目前在 <b>flop</b>，下次下注前只会发出一张牌。" : "目前在 <b>turn</b>，只剩最后一张牌。";
  $("#dQ").innerHTML = `${mathCards(dq.ex)}底池：<b>${dq.pot}bb</b><br>对手下注 <b>${sizeTxt(dq.frac)}</b>：${dq.bet}bb。<br>你是 ${dq.label}：<b>${dq.outs} ${T("outs")}</b>。<br>${when}`;
  [...$("#dOpts").children].forEach(x => { x.classList.remove("right", "wrong"); x.disabled = false; });
  $("#dResult").hidden = true;
}
$("#dOpts").addEventListener("click", e => {
  const b = e.target.closest("[data-v]"); if (!b || dDone) return; dDone = true;
  const ok = b.dataset.v === dq.answer; bump(S.stats.dec, ok); rememberQuestion(S.mathMem, dq.key, ok); save(); if (window.PATH_READY) pathMathAnswer(ok);
  [...$("#dOpts").children].forEach(x => { if (x.dataset.v === dq.answer) x.classList.add("right"); else if (x === b) x.classList.add("wrong"); x.disabled = true; });
  $("#dResult").className = "result " + (ok ? "good" : "bad");
  $("#dIcon").textContent = ok ? "✓" : "✕";
  $("#dTitle").textContent = (ok ? "正确：" : "更推荐：") + dq.answer;
  $("#dSub").textContent = "中牌概率 vs 底池赔率：";
  const total = Math.round((dq.pot + dq.bet * 2) * 10) / 10;
  $("#dWhy").innerHTML = priceBar(dq.bet, dq.pot, dq.rule) + priceTableHTML(dq.frac) + deckHTML(dq.ex) + `需要：${sizeTxt(dq.frac)}下注 → <b>${dq.need}%</b>（<span dir="ltr">${dq.bet} ÷ ${total}</span>）。<br>`
    + `实际：${dq.outs} 张 outs，<span dir="ltr">${dq.outs} × ${dq.allin ? 4 : 2} ≈ <b>${dq.rule}%</b></span>（精确 ${dq.hit}%）。<br>`
    + (dq.answer === "call" ? `中牌概率高于所需胜率，因此 call 盈利。` : `中牌概率低于所需胜率，因此 call 长期亏损。`)
    + (!dq.allin && dq.street === "flop" ? `<br>只有确定能看到两张牌时才乘 4；这里 turn 可能还有下注，因此乘 2。` : "");
  $("#dResult").hidden = false; $("#dNext").focus({ preventScroll: true });
});
$("#dNext").onclick = newDecision;

// ===== Charts =====
function renderCharts() {
  if (PRE_SOLVED) {
    const src = PRE_DATA.meta.source || "";
    const srcName = src.includes("MTT_100_GTO") ? "MTT_100_GTO，含 1bb ante" : src.includes("Cash_100_GTO") ? "Cash_100_GTO" : "GTOpen";
    $("#chartSource").textContent = `前两类图表来自 preflop solver（${srcName}，${PRE_DATA.meta.players}-max，${PRE_DATA.meta.stack}bb，${PRE_DATA.meta.rake_pct ? PRE_DATA.meta.rake_pct + "% 抽水" : "无抽水"}）。双色格子表示 solver 在混合使用两种动作，或两者收益差距极小。`;
  }
  document.querySelectorAll("#chartSeg button").forEach(b => b.setAttribute("aria-pressed", b.dataset.m === S.chartMode));
  if (S.chartMode === "pf") {
    const c = (g, v, l, on) => `<button class="chip ${on ? "on" : ""}" data-g="${g}" data-p="${v}" aria-pressed="${on}">${l}</button>`;
    $("#chartChips").innerHTML = c("chartPf", "push", "SB all-in", S.chartPf === "push") + c("chartPf", "call", "BB call", S.chartPf === "call")
      + PF_STACKS.map(x => c("chartStack", x, x + "bb", S.chartStack === x)).join("");
    $("#chartGrid").innerHTML = pfGridHTML(S.chartPf, S.chartStack);
    $("#chartLegend").outerHTML = legendHTML("pf", S.chartPf).replace('<div class="legend">', '<div class="legend" id="chartLegend">');
    $("#chartInfo").textContent = S.chartPf === "push"
      ? `SB 持有 ${S.chartStack}bb 且前面全 fold：用约 ${Math.round(pfPct("push", S.chartStack))}% 的手牌 all-in。`
      : `BB 持有 ${S.chartStack}bb 面对 SB all-in：用约 ${Math.round(pfPct("call", S.chartStack))}% 的手牌 call。`;
    return;
  }
  const vs = S.chartMode === "vs";
  const list = vs ? VS_SPOTS.map(x => x.id) : POSITIONS, cur = vs ? S.chartVs : S.chartPos;
  $("#chartChips").innerHTML = list.map(p => `<button class="chip ${cur === p ? "on" : ""}" data-p="${p}" aria-pressed="${cur === p}">${vs ? spotLabel(p) : p}</button>`).join("");
  $("#chartGrid").innerHTML = vs ? gridHTML(VS[cur].hero, null, cur) : gridHTML(cur);
  $("#chartLegend").outerHTML = legendHTML(vs ? "vs" : "rfi", vs ? cur : limpsFrom(cur) ? "limp" : "").replace('<div class="legend">', '<div class="legend" id="chartLegend">');
  if (vs) { const st = vsStats(cur); $("#chartInfo").textContent = isRe(cur) || isRe4(cur) ? vsReason(cur) : VS_REASON[cur] ? `${VS_REASON[cur]} 你约用 ${Math.round(st.three)}% 3-bet，约用 ${Math.round(st.call)}% call。` : vsReason(cur); }
  else { $("#chartInfo").textContent = `${cur}：${SEAT_TIP[cur]} 你约 open ${Math.round(rangeStats(cur).pct)}% 的手牌。`; }
}
$("#chartChips").addEventListener("click", e => { const b = e.target.closest("[data-p]"); if (!b) return;
  if (b.dataset.g === "rake") { setRake(b.dataset.p); renderCharts(); return; }
  if (b.dataset.g === "chartPf") { S.chartPf = b.dataset.p; save(); renderCharts(); return; }
  if (b.dataset.g === "chartStack") { S.chartStack = +b.dataset.p; save(); renderCharts(); return; }
  if (S.chartMode === "vs") S.chartVs = b.dataset.p; else S.chartPos = b.dataset.p; save(); renderCharts(); });
$("#chartSeg").addEventListener("click", e => { const b = e.target.closest("[data-m]"); if (!b) return; S.chartMode = b.dataset.m; save(); renderCharts(); });

// ===== Build the range =====
let paint = {}, painting = false, checked = false, showingAnswer = false, brush = "R", focusKey = ALL_KEYS[0];
const bId = () => S.buildMode === "vs" ? S.buildVs : S.buildPos;
const bTruth = k => S.buildMode === "vs" ? vsAction(S.buildVs, k)
  : RFI_FREQ[S.buildPos] ? mixLetters(RFI_FREQ[S.buildPos][k], ["R", "L", "F"]) : ({ R: "R", M: "RF", F: "F" })[actionOf(S.buildPos, k)];
const bCls = a => S.buildMode === "vs" ? "v" + a : ({ R: "R", F: "F", L: "L" })[a] || "M";
function resetPaint() { paint = {}; ALL_KEYS.forEach(k => paint[k] = "F"); checked = false; showingAnswer = false; $("#buildResult").hidden = true; }
function renderBuild() {
  document.querySelectorAll("#buildSeg button").forEach(b => b.setAttribute("aria-pressed", b.dataset.m === S.buildMode));
  const vs = S.buildMode === "vs", cur = bId();
  $("#buildChips").innerHTML = `<span>场景：</span>` + (vs ? openIds() : POSITIONS).map(p =>
    `<button class="chip ${cur === p ? "on" : ""}" data-p="${p}" aria-pressed="${cur === p}">${vs ? spotLabel(p) : p}</button>`).join("");
  const bs = vs ? [["3", "3-bet", "r"], ["C", "call", "c"], ["F", "fold", "f"]]
    : [["R", "raise", "r"]].concat(limpsFrom(S.buildPos) ? [["L", "limp", "c"]] : []).concat([["F", "fold", "f"]]);
  if (!bs.some(b => b[0] === brush)) brush = bs[0][0];
  $("#brushes").innerHTML = `<span class="note" style="margin:0">画笔：</span>` + bs.map(([a, l, c]) => `<button class="brush ${c}" data-b="${a}" aria-pressed="${brush === a}">${l}</button>`).join("");
  drawBuildGrid();
  $("#buildLegend").innerHTML = legendHTML(vs ? "vs" : "rfi", !vs && limpsFrom(S.buildPos) ? "limp" : "");
}
function drawBuildGrid() {
  let h = `<div class="grid paint" id="paintGrid" dir="ltr" role="grid" aria-label="点击或拖动标记手牌。键盘：方向键移动，空格键用当前画笔标记">`;
  ALL_KEYS.forEach(k => {
    const truth = bTruth(k);
    const a = showingAnswer ? truth : paint[k];
    const cls = showingAnswer ? bCls(truth) : S.buildMode === "vs" ? "v" + a : a;
    const wrong = checked && !showingAnswer && !truth.includes(paint[k]);
    const name = S.buildMode === "vs" ? ({ "3": "3-bet", C: "call", F: "fold" })[a] || "混合" : ({ R: "raise", F: "fold", L: "limp", RF: "raise 或 fold" })[a];
    h += `<div class="cell ${cls}${wrong ? " wrong" : ""}" data-k="${k}" role="gridcell" tabindex="${k === focusKey ? 0 : -1}" aria-label="${k}: ${name}${wrong ? ", 错误" : ""}">${k}</div>`;
  });
  const hadFocus = document.activeElement && document.activeElement.closest && document.activeElement.closest("#paintGrid");
  $("#buildGrid").innerHTML = h + "</div>";
  if (hadFocus) $(`#paintGrid [data-k="${focusKey}"]`).focus();
}
function paintAt(x, y) {
  const el = document.elementFromPoint(x, y), c = el && el.closest && el.closest("#paintGrid .cell");
  if (!c || paint[c.dataset.k] === brush) return;
  paint[c.dataset.k] = brush;
  c.className = "cell " + (S.buildMode === "vs" ? "v" + brush : brush);
}
$("#buildGrid").addEventListener("pointerdown", e => {
  if (!e.target.closest("#paintGrid")) return;
  if (showingAnswer || checked) { checked = false; showingAnswer = false; $("#buildResult").hidden = true; drawBuildGrid(); }
  painting = true; paintAt(e.clientX, e.clientY); e.preventDefault();
});
window.addEventListener("pointermove", e => { if (painting) paintAt(e.clientX, e.clientY); });
$("#buildGrid").addEventListener("keydown", e => {
  const c = e.target.closest && e.target.closest("#paintGrid .cell"); if (!c) return;
  const i = ALL_KEYS.indexOf(c.dataset.k), r = Math.floor(i / 13), col = i % 13;
  const move = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
  if (move) {
    e.preventDefault();
    const nr = Math.min(12, Math.max(0, r + move[0])), nc = Math.min(12, Math.max(0, col + move[1]));
    c.tabIndex = -1; focusKey = ALL_KEYS[nr * 13 + nc];
    const n = $(`#paintGrid [data-k="${focusKey}"]`); n.tabIndex = 0; n.focus();
  } else if (e.key === " " || e.key === "Enter") {
    e.preventDefault(); focusKey = c.dataset.k;
    if (showingAnswer || checked) { checked = false; showingAnswer = false; $("#buildResult").hidden = true; }
    paint[focusKey] = brush; drawBuildGrid();
  }
});
$("#buildGrid").addEventListener("focusin", e => { const c = e.target.closest && e.target.closest("#paintGrid .cell"); if (c) focusKey = c.dataset.k; });
window.addEventListener("pointerup", () => painting = false);
window.addEventListener("pointercancel", () => painting = false);
$("#brushes").addEventListener("click", e => { const b = e.target.closest("[data-b]"); if (!b) return; brush = b.dataset.b; renderBuild(); });
$("#buildSeg").addEventListener("click", e => { const b = e.target.closest("[data-m]"); if (!b || b.dataset.m === S.buildMode) return; S.buildMode = b.dataset.m; save(); resetPaint(); renderBuild(); });
$("#buildChips").addEventListener("click", e => { const b = e.target.closest("[data-p]"); if (!b) return;
  if (S.buildMode === "vs") S.buildVs = b.dataset.p; else S.buildPos = b.dataset.p; save(); resetPaint(); renderBuild(); });
$("#bClear").onclick = () => { resetPaint(); drawBuildGrid(); };
$("#bCheck").onclick = () => {
  let union = 0, right = 0, missing = 0, extra = 0, wrongAct = 0;
  ALL_KEYS.forEach(k => {
    const t = bTruth(k), p = paint[k], w = combosOf(k);
    if (p === "F" && (t === "F" || t.includes("F"))) return; // folding a fold or a borderline hand: neutral
    union += w;
    if (t.includes(p)) right += w;
    else if (p === "F") missing++; else if (t === "F") extra++; else wrongAct++;
  });
  const score = union ? Math.round(right / union * 100) : 0;
  checked = true; showingAnswer = false; drawBuildGrid();
  const id = bId(); S.buildBest[id] = Math.max(S.buildBest[id] || 0, score); save();
  $("#buildResult").className = "result " + (score >= 85 ? "good" : score >= 65 ? "close" : "bad");
  $("#bIcon").textContent = score >= 85 ? "✓" : score >= 65 ? "≈" : "✕";
  $("#bTitle").textContent = `正确率 ${score}%`;
  $("#bSub").textContent = `历史最高：${S.buildBest[id]}%`;
  const parts = [];
  if (missing) parts.push(`漏选了 ${missing} 手应该玩的牌`);
  if (extra) parts.push(`多选了 ${extra} 手太弱的牌`);
  if (wrongAct) parts.push(`有 ${wrongAct} 手牌选错了动作`);
  $("#bWhy").textContent = parts.length ? parts.join("，") + "。错误的格子已用斜线标出。" : "完美！所有手牌都正确。";
  $("#bAnswer").textContent = "显示正确答案";
  $("#buildResult").hidden = false;
};
$("#bAnswer").onclick = () => {
  showingAnswer = !showingAnswer; drawBuildGrid();
  $("#bAnswer").textContent = showingAnswer ? "返回我的 range" : "显示正确答案";
};

// ===== Progress =====
const pct = b => b.n ? Math.round(b.c / b.n * 100) : null;
function bars(entries) {
  return entries.map(([name, b]) => { const v = pct(b);
    return `<div class="bar"><span>${name}</span><div class="track"><div class="fill" style="width:${v || 0}%"></div></div><b>${v === null ? "–" : v + "%"}</b></div>`; }).join("");
}
function renderStats() {
  const st = S.stats;
  const tile = (n, b) => `<div class="tile"><span>${n}</span><b>${pct(b) === null ? "–" : pct(b) + "%"}</b><small>已完成 ${b.n}</small></div>`;
  $("#tiles").innerHTML = tile("训练", st.pre) + tile("胜率估算", st.eq) + tile("pot odds", st.odds) + tile("call 或 fold", st.dec);
  $("#pfBars").innerHTML = bars(PF_STACKS.map(x => [x + "bb", st.pf[x]]));
  $("#postStats").hidden = !HAS_POST;
  const postKeys = [...new Set(POST_LIST.flatMap(x => x.k.map(k => `${x.s}:${k}`)))].sort();
  $("#postBars").innerHTML = bars(postKeys.map(x => [postStatName(x), st.post[x] || { n: 0, c: 0 }]));
  const hs = st.handStreet || {};
  $("#handStats").hidden = !(st.hand && st.hand.n) && !(window.FH && FH.index);
  $("#handBars").innerHTML = bars([["Flop", hs.flop], ["Turn", hs.turn], ["River", hs.river]].map(([n, b]) => [n, b || { n: 0, c: 0 }]));
  const bb = Object.entries(S.buildBest);
  $("#buildBars").innerHTML = bb.length ? bb.map(([id, v]) => `<div class="bar"><span>${id.includes("_vs_") ? spotLabel(id) : id}</span><div class="track"><div class="fill" style="width:${v}%"></div></div><b>${v}%</b></div>`).join("")
    : `<p class="note" style="margin:0">还没有尝试过，可以去“构建”标签页开始。</p>`;
  $("#posBars").innerHTML = bars(POSITIONS.map(p => [p, st.pos[p]]));
  $("#vsBars").innerHTML = bars(VS_SPOTS.map(x => [spotLabel(x.id), st.vs[x.id]]));
  const miss = Object.entries(st.miss).sort((a, b) => b[1] - a[1]).slice(0, 8);
  $("#missList").innerHTML = miss.length ? miss.map(([k, n]) => {
    const [p, h] = k.split("|"), vs = p.includes("_vs_");
    if (p.startsWith("POST")) {
      const ci = p.indexOf(":"), fi = +p.slice(4, ci), path = p.slice(ci + 1), x = POST_LIST[fi];
      if (!x) return "";
      const f = POST[fi], node = f && f.n[path], fr = node && node.s[h];
      const best = fr ? ` <span>最佳：${actLabel(node.a[fr.indexOf(Math.max(...fr))], f, path, node.p)[0]}</span>` : "";
      return `<li><b dir="ltr">${comboCards(h).map(c => RANKS[c >> 2] + SUIT_CH[c & 3]).join("")}</b> 在 <span dir="ltr">${x.b.replace(/(..)(?=.)/g, "$1 ")}</span>，${(POST_SPOTS[x.s] || { name: x.s }).name}，${KIND_NAME[nodeKind(path)]}${best}<em>${n}×</em></li>`;
    }
    if (p.startsWith("PF")) {
      const role = p.slice(2, 6), stk = +p.slice(6), ev = pfEV(role, stk, h);
      return `<li><b>${h}</b> ${stk}bb ${role === "push" ? "SB" : "BB"} <span>最佳：${Math.abs(ev) < PF_CLOSE ? "均可" : ev > 0 ? (role === "push" ? "all-in" : "call") : "fold"}</span><em>${n}×</em></li>`;
    }
    const best = vs ? vsAction(p, h).split("").map(x => ({ "3": reName(p), C: "call", F: "fold" })[x]).join(" 或 ") : ({ R: "raise", M: "raise 或 fold", F: "fold" })[actionOf(p, h)];
    return `<li><b>${h}</b> ${vs ? spotLabel(p) : p + " 位"} <span>最佳：${best}</span><em>${n}×</em></li>`;
  }).join("") : `<li class="empty">还没有错题，可以去“训练”标签页开始。</li>`;
}
$("#resetBtn").onclick = () => { if (!confirm("确定要重置全部进度吗？")) return; S.stats = freshStats(); save(); renderStats(); };

// ===== Routing, keys, theme =====
const VIEWS = ["train", "build", "math", "learn", "charts", "stats"];
function route() {
  const h = location.hash.slice(1).split("/")[0], v = VIEWS.includes(h) ? h : "train", tab = v === "charts" ? "learn" : v;
  document.querySelectorAll(".view").forEach(el => el.hidden = el.dataset.view !== v);
  document.querySelectorAll(".tabs a").forEach(a => a.setAttribute("aria-current", a.getAttribute("href") === "#" + tab ? "page" : "false"));
  if (v === "learn" && window.LESSONS) renderLearn();
  if (v === "charts") renderCharts();
  if (v === "build") renderBuild();
  if (v === "math") renderMath();
  if (v === "stats") { renderStats(); renderOffline(); }
  try { window.scrollTo(0, 0); } catch (e) {}
}
window.addEventListener("hashchange", route);
// back on Train with the landing showing: redraw the path card (progress may have changed on Math or in a lesson)
window.addEventListener("hashchange", () => { if ((location.hash.slice(1) || "train").split("/")[0] === "train" && window.PATH_READY && trainView().classList.contains("picking")) renderPathCard(); });
document.addEventListener("keydown", e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return; // Ctrl/Cmd+F, +R, +C are browser shortcuts, not answers
  if ($("#gloss").open || $("#welcome").open || (location.hash.slice(1) || "train") !== "train") return;
  if (document.querySelector('.view[data-view="train"]').classList.contains("picking")) return;   // no answers on the picker
  const k = e.key.toLowerCase();
  if (!answered && spot && spot.hand) {
    if (hand && hand.ord && +k >= 1 && +k <= hand.ord.length) answer(String(hand.ord[+k - 1]));
  } else if (!answered && spot.post) {
    const ord = postOrder(POST[spot.flop].n[spot.path].a);
    if (+k >= 1 && +k <= ord.length) answer(String(ord[+k - 1]));
  } else if (!answered) {
    if (k === "f") answer("F");
    else if (k === "l" && !spot.vs && !spot.pf && limpsFrom(spot.pos)) answer("L");
    else if (spot.pf) { if (k === "a" || k === "c" || k === "r") answer("A"); }
    else if (k === "r") answer(spot.vs ? "3" : "R");
    else if (k === "c" && spot.vs) answer("C");
  } else if (e.key === " " || e.key === "Enter") {
    if (e.target.closest && e.target.closest("button, a, input, [tabindex]")) return; // let the focused control handle it
    e.preventDefault(); $("#nextBtn").onclick();
  }
});
$("#themeBtn").onclick = () => {
  const dark = document.documentElement.dataset.theme ? document.documentElement.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
  document.documentElement.dataset.theme = S.theme = dark ? "light" : "dark";
  save();
};
if (S.theme) document.documentElement.dataset.theme = S.theme;

if (!HAS_POST) { if (S.mode === "post") S.mode = "rfi"; if (S.drill === "post") S.drill = "rfi"; }
renderGlossary(); resetPaint(); nextSpot(); newEquity(); newOdds(); newDecision(); route();
if (!S.welcomed) $("#welcome").showModal();

// Offline + "Add to Home Screen" when served over http(s) (#11). Opening the file directly still works, just without this.
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(() => {});
