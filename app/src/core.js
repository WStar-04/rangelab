// ===== Core logic (no DOM) =====
const RANKS = "23456789TJQKA"; // index 0..12
const SUITS = ["s", "h", "d", "c"];
const POSITIONS = ["UTG", "HJ", "CO", "BTN", "SB"];
const SEATS = ["UTG", "HJ", "CO", "BTN", "SB", "BB"];

function classKey(hi, lo, suited) {
  if (hi === lo) return RANKS[hi] + RANKS[lo];
  const a = Math.max(hi, lo), b = Math.min(hi, lo);
  return RANKS[a] + RANKS[b] + (suited ? "s" : "o");
}
// grid cell (row, col) -> key ; rows/cols go A..2
function cellKey(r, c) {
  const hi = 12 - r, lo = 12 - c;
  if (r === c) return classKey(hi, hi);
  if (r < c) return classKey(hi, lo, true); // upper-right suited
  return classKey(lo, hi, false);
}
function combosOf(key) { return key.length === 2 ? 6 : key[2] === "s" ? 4 : 12; }
const ALL_KEYS = [];
for (let r = 0; r < 13; r++) for (let c = 0; c < 13; c++) ALL_KEYS.push(cellKey(r, c));

function parseRange(str) {
  const out = new Set();
  str.split(",").map(t => t.trim()).filter(Boolean).forEach(tok => {
    const plus = tok.endsWith("+");
    const t = plus ? tok.slice(0, -1) : tok;
    const a = RANKS.indexOf(t[0]), b = RANKS.indexOf(t[1]);
    if (a < 0 || b < 0) throw new Error("bad token " + tok);
    if (a === b) {
      if (plus) for (let r = a; r <= 12; r++) out.add(classKey(r, r));
      else out.add(classKey(a, a));
      return;
    }
    const suited = t[2] === "s";
    if (plus) for (let l = b; l < a; l++) out.add(classKey(a, l, suited));
    else out.add(classKey(a, b, suited));
  });
  return out;
}

// Simplified baseline open-raise (RFI) ranges, 6-max cash, 100bb
const RANGE_SRC = {
  UTG: { r: "55+, ATs+, A5s, A4s, KTs+, QTs+, JTs, AJo+, KQo",
         m: "44, 33, 22, A9s, A8s, A7s, A6s, A3s, A2s, K9s, T9s, 98s, ATo, KJo" },
  HJ:  { r: "33+, A2s+, K9s+, Q9s+, J9s+, T9s, 98s, ATo+, KJo+, QJo",
         m: "22, K8s, 87s, 76s, A9o, KTo, QTo" },
  CO:  { r: "22+, A2s+, K6s+, Q8s+, J8s+, T8s+, 97s+, 87s, 76s, 65s, A8o+, KTo+, QTo+, JTo",
         m: "K5s, Q7s, 86s, 75s, 54s, A7o, A5o, K9o, Q9o, J9o, T9o" },
  BTN: { r: "22+, A2s+, K2s+, Q4s+, J6s+, T6s+, 96s+, 85s+, 74s+, 64s+, 53s+, 43s, A2o+, K8o+, Q9o+, J9o+, T9o",
         m: "Q3s, Q2s, J5s, J4s, 63s, 52s, 42s, K7o, K6o, K5o, Q8o, J8o, T8o, 98o, 87o" },
  SB:  { r: "22+, A2s+, K4s+, Q6s+, J7s+, T7s+, 97s+, 86s+, 75s+, 65s, 54s, A4o+, K9o+, QTo+, JTo",
         m: "K3s, K2s, Q5s, Q4s, J6s, T6s, 96s, 85s, 64s, 53s, A3o, A2o, K8o, Q9o, J9o, T9o" }
};
const RANGES = {};
for (const p of POSITIONS) {
  const r = parseRange(RANGE_SRC[p].r), m = parseRange(RANGE_SRC[p].m);
  m.forEach(k => r.delete(k));
  RANGES[p] = { r, m };
}
// "R" raise, "L" limp, "F" fold, "M" a mix (the solver data, when present, gives the exact split)
function actionOf(pos, key) {
  const R = RANGES[pos];
  return R.r.has(key) ? "R" : R.m.has(key) ? "M" : R.l && R.l.has(key) ? "L" : "F";
}
function rangeStats(pos) {
  let raise = 0, mixed = 0, limp = 0;
  if (RFI_FREQ[pos]) {
    ALL_KEYS.forEach(k => { const f = RFI_FREQ[pos][k]; raise += combosOf(k) * f[0] / 100; limp += combosOf(k) * f[1] / 100; });
    return { raise, mixed: 0, limp, pct: raise / 1326 * 100, limpPct: limp / 1326 * 100 };
  }
  ALL_KEYS.forEach(k => {
    const a = actionOf(pos, k);
    if (a === "R") raise += combosOf(k);
    if (a === "M") mixed += combosOf(k);
  });
  return { raise, mixed, limp: 0, pct: (raise + mixed / 2) / 1326 * 100, limpPct: 0 };
}
// hands on the border of the range teach the most
const EDGES = {};
function buildEdges() {
for (const p of POSITIONS) {
  const list = [];
  for (let r = 0; r < 13; r++) for (let c = 0; c < 13; c++) {
    const k = cellKey(r, c), a = actionOf(p, k);
    let edge = a === "M";
    [[1,0],[-1,0],[0,1],[0,-1]].forEach(([dr, dc]) => {
      const rr = r + dr, cc = c + dc;
      if (rr >= 0 && rr < 13 && cc >= 0 && cc < 13 && actionOf(p, cellKey(rr, cc)) !== a) edge = true;
    });
    if (edge) list.push(k);
  }
  EDGES[p] = list;
}
}
buildEdges();
function weightedKey(keys) {
  let tot = 0; keys.forEach(k => tot += combosOf(k));
  let x = Math.random() * tot;
  for (const k of keys) { x -= combosOf(k); if (x <= 0) return k; }
  return keys[keys.length - 1];
}
function sampleSpot(positions) {
  const pos = positions[Math.floor(Math.random() * positions.length)];
  const key = Math.random() < 0.55 ? weightedKey(EDGES[pos]) : weightedKey(ALL_KEYS);
  return { pos, key };
}
// concrete cards for a hand class: card = rank*4 + suit
function cardsForKey(key) {
  const a = RANKS.indexOf(key[0]), b = RANKS.indexOf(key[1]);
  const s1 = Math.floor(Math.random() * 4);
  let s2 = s1;
  if (key.length === 2 || key[2] === "o") while (s2 === s1) s2 = Math.floor(Math.random() * 4);
  return [a * 4 + s1, b * 4 + s2];
}

// ===== 7-card evaluator =====
function straightHigh(m) {
  for (let h = 12; h >= 4; h--) { const need = 0x1F << (h - 4); if ((m & need) === need) return h; }
  return (m & 0x100F) === 0x100F ? 3 : -1;
}
function enc(cat, ks) {
  let s = cat;
  for (let i = 0; i < 5; i++) s = s * 16 + (ks[i] !== undefined ? ks[i] : 0);
  return s;
}
function eval7(cards) {
  const rc = new Array(13).fill(0), sc = [0,0,0,0], sm = [0,0,0,0];
  let mask = 0;
  for (const c of cards) { const r = c >> 2, s = c & 3; rc[r]++; sc[s]++; sm[s] |= 1 << r; mask |= 1 << r; }
  let fs = -1; for (let s = 0; s < 4; s++) if (sc[s] >= 5) fs = s;
  if (fs >= 0) { const sf = straightHigh(sm[fs]); if (sf >= 0) return enc(8, [sf]); }
  const quads = [], trips = [], pairs = [], singles = [];
  for (let r = 12; r >= 0; r--) {
    if (rc[r] === 4) quads.push(r); else if (rc[r] === 3) trips.push(r);
    else if (rc[r] === 2) pairs.push(r); else if (rc[r] === 1) singles.push(r);
  }
  if (quads.length) {
    const q = quads[0]; let k = -1;
    for (let r = 12; r >= 0; r--) if (r !== q && rc[r] > 0) { k = r; break; }
    return enc(7, [q, k]);
  }
  if (trips.length && (trips.length > 1 || pairs.length)) {
    const t = trips[0];
    const p = Math.max(trips.length > 1 ? trips[1] : -1, pairs.length ? pairs[0] : -1);
    return enc(6, [t, p]);
  }
  if (fs >= 0) {
    const ks = []; for (let r = 12; r >= 0 && ks.length < 5; r--) if (sm[fs] & (1 << r)) ks.push(r);
    return enc(5, ks);
  }
  const st = straightHigh(mask); if (st >= 0) return enc(4, [st]);
  if (trips.length) return enc(3, [trips[0], ...singles.slice(0, 2)]);
  if (pairs.length >= 2) {
    const rest = [...pairs.slice(2), ...singles].sort((x, y) => y - x);
    return enc(2, [pairs[0], pairs[1], rest[0]]);
  }
  if (pairs.length) return enc(1, [pairs[0], ...singles.slice(0, 3)]);
  return enc(0, singles.slice(0, 5));
}
function equity(h1, h2, iters) {
  const used = new Set([...h1, ...h2]);
  const deck = []; for (let c = 0; c < 52; c++) if (!used.has(c)) deck.push(c);
  let win = 0, tie = 0;
  const n = deck.length;
  for (let i = 0; i < iters; i++) {
    for (let j = 0; j < 5; j++) { const k = j + Math.floor(Math.random() * (n - j)); const t = deck[j]; deck[j] = deck[k]; deck[k] = t; }
    const b = deck.slice(0, 5);
    const a = eval7([...h1, ...b]), c = eval7([...h2, ...b]);
    if (a > c) win++; else if (a === c) tie++;
  }
  return (win + tie / 2) / iters * 100;
}

// each player's share of the pot in % (ties split), any number of players, exact: every remaining board is dealt
// (at most ~1.7M boards, heads-up before the flop). iters and rng are kept for callers but no longer used.
// Used by the example-hand replays, where the bars must not move unless a card or a player changes.
function equityMulti(hands, board, iters, rng) {
  const n = hands.length, used = new Set([...hands.flat(), ...board]), deck = [];
  for (let c = 0; c < 52; c++) if (!used.has(c)) deck.push(c);
  const share = new Array(n).fill(0), b = board.slice(), need = 5 - board.length, v = new Array(n);
  let runs = 0;
  const deal = (from, left) => {
    if (!left) {
      let best = -1, w = 0;
      for (let i = 0; i < n; i++) { v[i] = eval7(hands[i].concat(b)); if (v[i] > best) { best = v[i]; w = 1; } else if (v[i] === best) w++; }
      for (let i = 0; i < n; i++) if (v[i] === best) share[i] += 1 / w;
      runs++; return;
    }
    for (let k = from; k <= deck.length - left; k++) { b.push(deck[k]); deal(k + 1, left - 1); b.pop(); }
  };
  deal(0, need);
  return share.map(x => x / runs * 100);
}

// ===== Odds questions =====
const BET_SIZES = [[0.25,"1/4 底池"],[0.33,"1/3 底池"],[0.5,"1/2 底池"],[0.66,"2/3 底池"],[0.75,"3/4 底池"],[1,"满池"],[1.5,"超池，150% 底池"],[2,"超池，200% 底池"]];
const OUTS = [[2,"口袋对等待中 set"],[4,"卡顺听牌（gutshot）"],[5,"一对等待两对或三条"],[6,"两张高牌（overcards）"],
  [8,"两头顺听牌（OESD）"],[9,"同花听牌（flush draw）"],[12,"同花听牌加一张高牌"],[15,"同花顺双听牌（flush + OESD）"]];
// Real cards for each draw, so the question can be seen, not only read. Suits a-d are shuffled each time.
// [hand, flop, turn card, outs ("*a" = every card of suit a not in sight, "7*" = every 7 not in sight)]
const OUT_CARDS = {
  2: ["6a6b", "Kc9d2a", "Jb", ["6c", "6d"]],
  4: ["9a8b", "6c5dKa", "2b", ["7*"]],
  5: ["Aa7b", "7cJd2a", "4b", ["7a", "7d", "Ab", "Ac", "Ad"]],
  6: ["AaKb", "7c4d2a", "9b", ["Ab", "Ac", "Ad", "Ka", "Kc", "Kd"]],
  8: ["9a8b", "7c6dKa", "2b", ["T*", "5*"]],
  9: ["Ja8a", "Ka5a2c", "Qd", ["*a"]],
  12: ["Aa8a", "Ja5a3c", "Kd", ["*a", "Ab", "Ac", "Ad"]],
  15: ["9a8a", "7a6a2c", "Kd", ["*a", "T*", "5*"]],
};
function outsExample(o, cardsToCome, rng = Math.random) {
  const t = OUT_CARDS[o]; if (!t) return null;
  const perm = [0, 1, 2, 3]; for (let i = 3; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]]; }
  const card = rs => RANKS.indexOf(rs[0]) * 4 + perm["abcd".indexOf(rs[1])];
  const split = s => s.match(/../g).map(card);
  const hand = split(t[0]), board = split(t[1]).concat(cardsToCome === 1 ? [card(t[2])] : []);
  const seen = new Set([...hand, ...board]), outs = new Set();
  for (const pat of t[3]) for (let c = 0; c < 52; c++) {
    if (seen.has(c)) continue;
    if (pat[0] === "*" ? (c & 3) === perm["abcd".indexOf(pat[1])] : pat[1] === "*" ? (c >> 2) === RANKS.indexOf(pat[0]) : c === card(pat)) outs.add(c);
  }
  return { hand, board, outs: [...outs] };
}
// Don't ask the same math question again soon. mem = { recent: [keys], right: { key: times answered right } }:
// skip the last MATH_RECENT questions and any answered right MATH_KNOWN times; relax those rules only if nothing else turns up.
const MATH_RECENT = 30, MATH_KNOWN = 3;
function freshQuestion(gen, mem) {
  mem = mem || { recent: [], right: {} };
  let q = gen();
  for (const known of [true, false]) for (let i = 0; i < 80; i++) {
    if (!mem.recent.includes(q.key) && !(known && (mem.right[q.key] || 0) >= MATH_KNOWN)) return q;
    q = gen();
  }
  return q;
}
function rememberQuestion(mem, key, ok) {
  mem.recent = mem.recent.filter(k => k !== key).concat(key).slice(-MATH_RECENT);
  if (ok) mem.right[key] = (mem.right[key] || 0) + 1;
  return mem;
}
function makeOptions(correct, far = []) {
  // four answers; with "far" (the rule-of-4-and-2 estimate), the wrong ones stay 10+ points from it and from the answer,
  // so quick math is enough to pick the right one
  const opts = new Set([correct]), gap = far.length ? 10 : 3;
  const deltas = far.length ? [-20, -16, -12, -10, 10, 12, 16, 20, 24] : [-12, -8, -5, 5, 8, 12, -16, 16];
  for (let t = 0; opts.size < 4 && t < 500; t++) {
    const d = deltas[Math.floor(Math.random() * deltas.length)];
    const v = correct + d;
    if (v > 1 && v < 99 && [...opts].every(o => Math.abs(o - v) >= gap) && far.every(x => Math.abs(x - v) >= 10)) opts.add(v);
  }
  return [...opts].sort((a, b) => a - b);
}
// The price of a call by bet size, the table players remember: a bet of f × pot needs f ÷ (1 + 2f) to break even.
// 1/4 → 17, 1/3 → 20, 1/2 → 25, 2/3 → 29, 3/4 → 30, pot → 33 (overbets 1.5 → 38, 2 → 40).
const EXACT_FRAC = f => ({ 0.33: 1 / 3, 0.66: 2 / 3 }[f] || f);
const PRICE = f => Math.round(EXACT_FRAC(f) / (1 + 2 * EXACT_FRAC(f)) * 100);
const PRICE_POTS = [12, 24, 36, 48];   // every bet size of these is a whole number of big blinds
function oddsQuestion() {
  if (Math.random() < 0.5) {
    const [f, label] = BET_SIZES[Math.floor(Math.random() * BET_SIZES.length)];
    const pot = PRICE_POTS[Math.floor(Math.random() * PRICE_POTS.length)], bet = pot * EXACT_FRAC(f), ans = PRICE(f);
    const others = [...new Set(BET_SIZES.map(b => PRICE(b[0])))].filter(v => v !== ans).sort(() => Math.random() - 0.5).slice(0, 3);
    return { type: "pot", key: `p:${f}:${pot}`, pot, bet, frac: f, label, answer: ans, options: [ans, ...others].sort((a, b) => a - b) };
  }
  const [o, label] = OUTS[Math.floor(Math.random() * OUTS.length)];
  const flop = Math.random() < 0.5;
  const exact = flop ? 1 - ((47 - o) * (46 - o)) / (47 * 46) : o / 46;
  const ans = Math.round(exact * 100), rule = o * (flop ? 4 : 2);
  return { type: "outs", key: `o:${o}:${flop ? 2 : 1}`, outs: o, label, flop, answer: ans, rule, options: makeOptions(ans, [rule]) };
}

// Call or fold with a draw: compare the chance to hit (rule of 4 and 2) with the price (pot odds).
// "allin": the opponent is all-in, so a flop call sees both the turn and the river.
// Only questions where the quick rule and the exact math agree, and the answer isn't a coin flip.
function decisionQuestion() {
  for (let tries = 0; tries < 200; tries++) {
    const [o, label] = OUTS[Math.floor(Math.random() * OUTS.length)];
    const street = Math.random() < 0.6 ? "flop" : "turn";
    const allin = street === "flop" && Math.random() < 0.4;
    const [f, size] = BET_SIZES.filter(b => b[0] <= 1)[Math.floor(Math.random() * 6)];
    const pot = PRICE_POTS[Math.floor(Math.random() * PRICE_POTS.length)], bet = pot * EXACT_FRAC(f);
    const need = PRICE(f);
    const unseen = street === "flop" ? 47 : 46;
    const hit = (allin ? 1 - ((47 - o) * (46 - o)) / (47 * 46) : o / unseen) * 100;
    const rule = o * (allin ? 4 : 2);
    // never a near coin flip (6+ points apart), and the quick rule must agree with the exact math
    if (Math.abs(Math.round(hit) - need) < 6 || (rule >= need) !== (hit >= need)) continue;
    // the key is the situation, not the numbers: the same draw against the same bet size doesn't come back soon
    return { type: "dec", key: `d:${o}:${street}:${allin ? 1 : 0}:${f}`, outs: o, label, street, allin, pot, bet, frac: f, size, need, hit: Math.round(hit), rule,
      answer: hit >= need ? "call" : "fold" };
  }
  return { type: "dec", key: "d:fallback", outs: 9, label: "同花听牌（flush draw）", street: "flop", allin: true, pot: 12, bet: 6, frac: 0.5, size: "1/2 底池", need: 25, hit: 35, rule: 36, answer: "call" };
}

// ===== Why a hand plays the way it does (facing a raise) =====
// A plain-words reason from the hand's type and the solver's top play, so the feedback says *why* instead of
// listing percentages (the bars show those). Types: premium, strong, pair, wheel ace (A5s-A2s), suited ace,
// suited broadway, suited connector, offsuit broadway, weak offsuit ace, other.
function handClass(key) {
  const a = RANKS.indexOf(key[0]), b = RANKS.indexOf(key[1]), s = key[2] === "s";
  if (a === b) return a >= 10 ? "premium" : a >= 8 ? "strong" : "pair";
  if (key === "AKs" || key === "AKo") return "premium";
  if (["AQs", "AQo", "AJs", "KQs"].includes(key)) return "strong";
  if (a === 12 && s) return b <= 3 ? "wheel" : "sace";
  if (s && a >= 8 && b >= 8) return "sbroad";
  if (s && a - b <= 2 && b >= 2) return "sconn";
  if (!s && a >= 8 && b >= 8) return "obroad";
  if (!s && a === 12) return "oace";
  return "other";
}
const WHY = {
  premium: { "3": "价值（value）：这手牌领先几乎所有会继续的牌，因此 re-raise 做大底池。",
    C: "足够强可以继续，但在这里 re-raise 后跟注的大多是更好的牌。call 可以把对手较弱的牌留在底池里。",
    F: "即使是不错的牌，面对如此紧的 range 也无法继续。" },
  strong: { "3": "价值（value）：这手牌领先大部分会 call re-raise 的牌。",
    C: "太强不能 fold，但 re-raise 后跟注的大多是更强的牌（AA、KK、AK）。call 可以控制底池大小。",
    F: "面对如此强的 range，它经常被压制（dominated）：输给更大的对子和更大的 A。" },
  pair: { "3": "re-raise 通常能直接收下底池；即使被 call，对子仍有不错的胜率。",
    C: "抓 set（set mining）：口袋对主要靠中 set 赢大底池，大约每 8 个 flop 中一次，这个价格划算。",
    F: "大约每 8 个 flop 才中一次 set，当前价格不足以覆盖没中的次数。" },
  wheel: { "3": "带阻断牌（blocker）的诈唬：手里的 A 降低了对手拿到 AA 和 AK 的概率；即使被 call，也能听 A-2-3-4-5 顺子或坚果同花。",
    C: "Flop 后打起来很舒服：以合理的价格去听坚果同花或小顺子。",
    F: "太弱不适合 call，这里也有更适合用来诈唬的牌。" },
  sace: { "3": "半诈唬（semi-bluff）：A 阻断对手最强的牌，同花色在被 call 时还能听坚果同花。",
    C: "同花 A 能听坚果同花和顶对，这个价格可以 call。",
    F: "中了一对 A 时常常输给更大的 A，而同花出现得太少不足以弥补。" },
  sbroad: { "3": "足够强可以 re-raise，同时阻断 open 者最强的高牌组合。",
    C: "能击中顶对、顺子和同花：flop 后可玩性很好。",
    F: "经常被 open 者更好的高牌（AK、AQ、KQ）压制（dominated）。" },
  sconn: { "3": "有发展潜力的诈唬：即使被 call，依然有机会中顺子或同花。",
    C: "能击中赢大底池的顺子和同花，而且 call 的价格足够便宜可以看 flop。",
    F: "这类牌需要便宜的价格或有利位置（position）才能盈利；这里两者都没有，所以 fold。" },
  obroad: { "3": "足够强，可以对这个 open 者的许多弱牌做价值 re-raise。",
    C: "它击中的对子带不错的 kicker；这个价格 call 没问题。",
    F: "经常被压制（dominated）：当 open 者有更大的 A 或 K 时，赢小底池、输大底池。" },
  oace: { "3": "作为诈唬 re-raise：A 阻断了 open 者最强的牌。",
    C: "面对较宽的 open 者，A 往往是更好的牌，而且价格不错。",
    F: "kicker 太弱：击中一对 A 时经常输给踢脚更好的 A。" },
  other: { "3": "低频诈唬：open 者 fold 的频率足够高，偶尔可以这样做。",
    C: "赔率太好了，连这手牌也有足够的胜率去 call。",
    F: "几乎很难击中强牌，而且价格不足以弥补。" },
};
const RFI_WHY = {
  premium: { R: "顶级强牌，任何位置都必须 open raise 做大底池拿价值。", L: "顶级强牌在这里 limp 用来平衡保护过牌范围并诱捕加注。", F: "这手牌几乎从不弃牌。" },
  strong: { R: "强成牌/强高牌，面对后面位置有明显的牌力优势，直接 open。", L: "强牌低频 limp 保护 limp 范围。", F: "前面位置极紧，边缘强牌偶尔也会控制频率。" },
  pair: { R: "口袋对既能直接拿池，翻后还能抓 set（约每 8 次中 1 次）赢大底池。", L: "口袋对便宜 limp 看 flop 抓 set，降低被 3-bet 逼退的风险。", F: "前面位置后面人数多，小口袋对容易被 3-bet 赶出底池，直接 fold。" },
  wheel: { R: "带 A 阻断牌且能听坚果同花和小顺子，可玩性很好，适合 open。", L: "便宜 limp 看 flop 去听坚果同花或隐藏顺子。", F: "位置太靠前，容易被更强的 A 压制或遭遇 3-bet。" },
  sace: { R: "同花 A 阻断对手强牌且翻后能听坚果同花，非常适合主动 open。", L: "便宜 limp 保留看 flop 听同花的机会。", F: "在较早位置后面还有多位玩家，弱 kicker 同花 A 容易陷入被动。" },
  sbroad: { R: "同花大牌翻后能中顶对、顺子和同花，综合可玩性极佳。", L: "便宜 limp 看 flop，利用同花大牌的可玩性。", F: "位置太差时容易被更大的高牌压制。" },
  sconn: { R: "同花连牌有很好的隐含赔率，在有利位置适合作为均衡 open 牌。", L: "低成本 limp 看 flop，击中顺子/同花能赢大底池。", F: "前面位置后面玩家多、容易被 3-bet，同花连牌更适合后位 open。" },
  obroad: { R: "高牌面值强，在这个位置已经领先对手大多数弃牌/防守牌。", L: "这里偶尔 limp 保留翻后打小底池的机会。", F: "非同花高牌在前面位置容易被更大的 A/K 压制，翻后难打。" },
  oace: { R: "在靠后位置面对的对手变少，A 阻断牌和顶对潜力足够 open。", L: "低成本 limp，避免非同花弱 A 被 3-bet 孤立。", F: "kicker 太弱且非同花：中了 A 容易输给更大 kicker 的 A。" },
  other: { R: "在极靠后的位置（如 BTN/SB）只需要面对很少对手，可以偷盲 open。", L: "便宜 limp 看 flop，利用后位/盲注位底池赔率。", F: "牌力和可玩性都太弱，长期 open 会稳定亏损。" },
};
function rfiWhy(key, pos, action) {
  const cls = handClass(key);
  const act = action.length > 1 ? action[0] : action;
  const base = (RFI_WHY[cls] && RFI_WHY[cls][act]) || "";
  if (action.length > 1) return `接近的边缘手牌：完美策略会混合处理。${base}`;
  return base;
}

const PLAY_WORD = { "3": "re-raise", C: "call", F: "fold" };
// freqs: [re-raise, call, fold] in %
function handWhy(key, freqs) {
  const order = ["3", "C", "F"], top = order[freqs.indexOf(Math.max(...freqs))];
  let why = WHY[handClass(key)][top];
  const second = order.filter(x => x !== top).sort((x, y) => freqs[order.indexOf(y)] - freqs[order.indexOf(x)])[0];
  if (freqs[order.indexOf(second)] >= 15) why = `接近的边缘手牌：完美策略会混合 ${PLAY_WORD[top]} 和 ${PLAY_WORD[second]}，两者 EV 相近。` + why;
  return why;
}


// ===== Facing an open raise =====
// action strings: "3" 3-bet, "C" call, "F" fold, two letters = mixed
const VS_SPOTS = [
  { id: "BTN_vs_UTG", hero: "BTN", opener: "UTG", threeTo: 7.5, parts: [
    ["3", "QQ+, AKs, AKo, A5s"], ["3C", "JJ, AQs, KQs"], ["3F", "A4s"],
    ["C", "22+, ATs+, KTs+, QTs+, JTs, T9s, 98s, 87s, AQo"],
    ["CF", "A9s, K9s, 76s, 65s, AJo, KQo"]] },
  { id: "BTN_vs_CO", hero: "BTN", opener: "CO", threeTo: 7.5, parts: [
    ["3", "QQ+, AKs, AKo, AQs, A5s, A4s"], ["3C", "JJ, TT, AJs, KQs, AQo"], ["3F", "K9s, Q9s, A3s"],
    ["C", "22+, A6s+, KTs+, QTs+, J9s+, T9s, 98s, 87s, 76s, 65s, AJo, KQo"],
    ["CF", "A2s, T8s, 97s, 54s, ATo, KJo"]] },
  { id: "SB_vs_BTN", hero: "SB", opener: "BTN", threeTo: 11, parts: [
    ["3", "TT+, ATs+, KJs+, QJs, AQo+, A5s, A4s"],
    ["3F", "99, 88, 77, 66, A9s, A8s, A7s, A3s, A2s, KTs, K9s, QTs, JTs, T9s, 98s, AJo, ATo, KQo, KJo"]] },
  { id: "BB_vs_UTG", hero: "BB", opener: "UTG", threeTo: 11, parts: [
    ["3", "QQ+, AKs, AKo"], ["3C", "JJ, AQs, A5s"],
    ["C", "22+, A2s+, K9s+, Q9s+, J9s+, T8s+, 98s, 87s, 76s, 65s, AQo, AJo, KQo"],
    ["CF", "54s, K8s, K7s, Q8s, J8s, 97s, ATo, KJo, QJo"]] },
  { id: "BB_vs_BTN", hero: "BB", opener: "BTN", threeTo: 11, parts: [
    ["3", "QQ+, AKs, AKo, AQs, A5s"], ["3C", "JJ, TT, AJs, KQs, AQo, A4s, K5s"],
    ["C", "22+, A2s+, K2s+, Q2s+, J4s+, T6s+, 96s+, 85s+, 74s+, 63s+, 53s+, 43s, A2o+, K7o+, Q8o+, J8o+, T8o+, 98o, 87o"],
    ["CF", "J3s, J2s, T5s, 95s, 84s, 73s, 52s, 42s, 32s, K6o, K5o, Q7o, J7o, T7o, 97o, 76o, 65o"]] }
];
const VS = {};
for (const sp of VS_SPOTS) {
  const map = {};
  for (const [a, str] of sp.parts) parseRange(str).forEach(k => { if (!(k in map)) map[k] = a; });
  VS[sp.id] = { ...sp, map };
}
function vsAction(id, key) { return VS[id].map[key] || "F"; }
function vsStats(id) {
  if (VS_FREQ[id]) {
    let three = 0, call = 0;
    ALL_KEYS.forEach(k => { const f = VS_FREQ[id][k]; three += combosOf(k) * f[0] / 100; call += combosOf(k) * f[1] / 100; });
    return { three: three / 1326 * 100, call: call / 1326 * 100, defend: (three + call) / 1326 * 100 };
  }
  let three = 0, call = 0;
  ALL_KEYS.forEach(k => {
    const a = vsAction(id, k), w = combosOf(k) / a.length;
    if (a.includes("3")) three += w;
    if (a.includes("C")) call += w;
  });
  return { three: three / 1326 * 100, call: call / 1326 * 100, defend: (three + call) / 1326 * 100 };
}
const VS_EDGES = {};
function buildVsEdges() {
for (const k in VS_EDGES) delete VS_EDGES[k];
for (const sp of VS_SPOTS) {
  const list = [];
  for (let r = 0; r < 13; r++) for (let c = 0; c < 13; c++) {
    const k = cellKey(r, c), a = vsAction(sp.id, k);
    let edge = a.length > 1;
    [[1,0],[-1,0],[0,1],[0,-1]].forEach(([dr, dc]) => {
      const rr = r + dr, cc = c + dc;
      if (rr >= 0 && rr < 13 && cc >= 0 && cc < 13 && vsAction(sp.id, cellKey(rr, cc)) !== a) edge = true;
    });
    if (edge) list.push(k);
  }
  VS_EDGES[sp.id] = list;
}
}
buildVsEdges();
function sampleVs(ids) {
  const id = ids[Math.floor(Math.random() * ids.length)];
  const key = Math.random() < 0.6 ? weightedKey(VS_EDGES[id]) : weightedKey(ALL_KEYS);
  return { id, key };
}

// ===== Solver-based preflop (GTOpen, issues #8 and #9) =====
// When app/src/preflop_data.js is embedded (PREFLOP), its frequencies replace the hand-written charts:
// every hand keeps its exact percentages for grading, plus a category for the grid and Build mode.
// A play the solver uses at least PRE_MIX percent of the time counts as correct.
const PRE_MIX = 15;
const SEAT_ORDER = ["UTG", "HJ", "CO", "BTN", "SB", "BB"];
const RFI_FREQ = {};   // pos -> hand -> [raise, limp, fold] %
const VS_FREQ = {};    // spot id -> hand -> [3-bet, call, fold] %
// letters for the plays a hand takes at least PRE_MIX % of the time (the top two), in a fixed order
function mixLetters(freqs, letters) {
  const top = letters.map((x, i) => [x, freqs[i]]).filter(([, v]) => v >= PRE_MIX).sort((a, b) => b[1] - a[1]).slice(0, 2).map(x => x[0]);
  const best = letters[freqs.indexOf(Math.max(...freqs))];
  return letters.filter(x => top.includes(x) || (!top.length && x === best)).join("");
}
// Solver noise: with few iterations, a hand whose plays are worth almost the same can land pure on either side, so a
// row reads "call Q5o, fold Q4o, call Q3o". One cell that plays clearly differently from both kicker neighbours, while
// those two agree, is blended half-way toward them: it shows as mixed and either play is graded right.
// Rows only (same top card, suited or offsuit); pairs and the last kicker are left alone. A5 is kept as solved: it is
// the classic exception (blocks AA/AK, makes the wheel), so it really does play unlike A6 and A4. Mutates; returns the keys changed.
const SMOOTH_PURE = 80, SMOOTH_KEEP = new Set(["A5s", "A5o"]);
function smoothHands(hands) {
  const top = f => f.indexOf(Math.max(...f)), changed = [];
  const orig = {}; for (const k in hands) orig[k] = hands[k];
  for (let hi = 12; hi >= 2; hi--) for (const s of ["s", "o"]) {
    for (let lo = hi - 2; lo >= 1; lo--) {          // a kicker with a neighbour on both sides
      const k = RANKS[hi] + RANKS[lo] + s, a = orig[RANKS[hi] + RANKS[lo + 1] + s], b = orig[RANKS[hi] + RANKS[lo - 1] + s], f = orig[k];
      if (!f || !a || !b || SMOOTH_KEEP.has(k)) continue;
      const t = top(f), ta = top(a), tb = top(b);
      if (ta !== tb || t === ta || f[t] < SMOOTH_PURE || a[ta] < SMOOTH_PURE || b[tb] < SMOOTH_PURE) continue;
      hands[k] = f.map((v, i) => Math.round((v + (a[i] + b[i]) / 2) / 2));
      changed.push(k);
    }
  }
  return changed;
}
function smoothPreflop(P) {
  if (P._smoothed) return P._smoothed;
  const out = [];
  const each = (grp, name) => { for (const id in grp || {}) if (grp[id] && grp[id].hands) smoothHands(grp[id].hands).forEach(k => out.push(name + ":" + id + ":" + k)); };
  each(P.rfi, "rfi"); each(P.vs, "vs"); each(P.vs3, "vs3"); each(P.vs4, "vs4"); each(P.limp, "limp");
  Object.defineProperty(P, "_smoothed", { value: out, enumerable: false });
  return out;
}
function applyPreflop(P) {
  if (!P || !P.rfi) return false;
  smoothPreflop(P);
  for (const p of POSITIONS) {
    const t = P.rfi[p]; if (!t) continue;
    const r = new Set(), m = new Set(), l = new Set();
    RFI_FREQ[p] = {};
    for (const k of ALL_KEYS) {
      const f = t.hands[k] || [0, 0, 100];
      RFI_FREQ[p][k] = f;
      const L = mixLetters(f, ["R", "L", "F"]);
      if (L === "R") r.add(k); else if (L === "L") l.add(k); else if (L.length > 1) m.add(k);
    }
    RANGES[p] = { r, m, l };
  }
  const ids = Object.keys(P.vs || {}).sort((a, b) => {
    const A = P.vs[a], B = P.vs[b];
    return SEAT_ORDER.indexOf(A.hero) - SEAT_ORDER.indexOf(B.hero) || SEAT_ORDER.indexOf(A.opener) - SEAT_ORDER.indexOf(B.opener);
  });
  if (ids.length) {
    VS_SPOTS.length = 0;
    for (const k in VS) delete VS[k];
    for (const id of ids) {
      const t = P.vs[id], map = {};
      VS_FREQ[id] = {};
      for (const k of ALL_KEYS) {
        const f = t.hands[k] || [0, 0, 100];
        VS_FREQ[id][k] = f;
        map[k] = mixLetters(f, ["3", "C", "F"]);
      }
      const sp = { id, hero: t.hero, opener: t.opener, threeTo: t.threeTo, parts: [] };
      VS_SPOTS.push(sp);
      VS[id] = { ...sp, map };
    }
  }
  // the opener facing a 3-bet: same machinery, id "<hero>_vs_<3-bettor>_3B", "3" = 4-bet; opener = the 3-bettor
  const ids3 = Object.keys(P.vs3 || {}).sort((a, b) => {
    const A = P.vs3[a], B = P.vs3[b];
    return SEAT_ORDER.indexOf(A.hero) - SEAT_ORDER.indexOf(B.hero) || SEAT_ORDER.indexOf(A.threebettor) - SEAT_ORDER.indexOf(B.threebettor);
  });
  for (const key of ids3) {
    const t = P.vs3[key], id = key + "_3B", map = {};
    if (!t.fourTo) continue;
    VS_FREQ[id] = {};
    for (const k of ALL_KEYS) {
      const f = t.hands[k] || [0, 0, 100];
      VS_FREQ[id][k] = f;
      map[k] = mixLetters(f, ["3", "C", "F"]);
    }
    const openTo = (P.rfi[t.hero] && P.rfi[t.hero].open) || (t.hero === "SB" ? 3 : 2.5);
    const sp = { id, hero: t.hero, opener: t.threebettor, re: true, openTo, facing: t.threeTo, threeTo: t.fourTo, parts: [] };
    VS_SPOTS.push(sp);
    VS[id] = { ...sp, map };
  }
    // the 3-bettor facing the opener's 4-bet: id "<hero>_vs_<opener>_4B", "3" = 5-bet; opener = the 4-bettor
  for (const key of Object.keys(P.vs4 || {}).sort()) {
    const t = P.vs4[key], id = key + "_4B", map = {};
    if (!t.fiveTo) continue;
    VS_FREQ[id] = {};
    for (const k of ALL_KEYS) {
      const f = t.hands[k] || [0, 0, 100];
      VS_FREQ[id][k] = f;
      map[k] = mixLetters(f, ["3", "C", "F"]);
    }
    const sp = { id, hero: t.hero, opener: t.opener, re4: true, openTo: t.openTo, heroTo: t.threeTo, facing: t.fourTo, threeTo: t.fiveTo, parts: [] };
    VS_SPOTS.push(sp);
    VS[id] = { ...sp, map };
  }
  buildEdges(); buildVsEdges();
  return true;
}

// ===== Multiway Preflop Squeeze (6-max 100bb reference ranges, non-HU solver) =====
const SQZ_SPOTS = [
  { id: "BB_vs_BTN_SB", hero: "BB", opener: "BTN", caller: "SB", openTo: 2.5, sqzTo: 12, cost: 1.5, parts: [
    ["3", "JJ+, AQs+, AKo, A5s, A4s, KQs"], ["3C", "TT, AJs, QJs"], ["3F", "A3s, K9s, Q9s, J9s"],
    ["C", "22+, A2s+, K8s+, Q8s+, J8s+, T8s+, 97s+, 86s+, 75s+, 65s, 54s, AJo, ATo, KQo, KJo, QJo"],
    ["CF", "K7s, K6s, Q7s, J7s, T7s, 96s, 85s, 64s, 53s, A9o, A8o, KTo, QTo, JTo"]] },
  { id: "BB_vs_CO_BTN", hero: "BB", opener: "CO", caller: "BTN", openTo: 2.5, sqzTo: 12, cost: 1.5, parts: [
    ["3", "QQ+, AKs, AKo, AQs, A5s"], ["3C", "JJ, TT, AJs, KQs, AQo"], ["3F", "A4s, KJs"],
    ["C", "22+, A6s+, K9s+, Q9s+, J9s+, T8s+, 98s, 87s, 76s, 65s, 54s, AJo, KQo"],
    ["CF", "A3s, A2s, K8s, Q8s, J8s, T7s, 97s, 86s, 75s, ATo, KJo, QJo"]] },
  { id: "BB_vs_UTG_HJ", hero: "BB", opener: "UTG", caller: "HJ", openTo: 2.5, sqzTo: 12, cost: 1.5, parts: [
    ["3", "QQ+, AKs, AKo"], ["3C", "JJ, AQs"], ["3F", "A5s, A4s"],
    ["C", "22+, A9s+, KTs+, QTs+, J9s+, T9s, 98s, 87s, 76s, 65s, AQo"],
    ["CF", "A8s, A7s, K9s, Q9s, J8s, T8s, 97s, 54s, AJo, KQs, KQo"]] },
  { id: "BTN_vs_UTG_HJ", hero: "BTN", opener: "UTG", caller: "HJ", openTo: 2.5, sqzTo: 10, cost: 2.5, parts: [
    ["3", "QQ+, AKs, AKo"], ["3C", "JJ, AQs, KQs"], ["3F", "A5s, A4s"],
    ["C", "22+, ATs+, KJs+, QJs, JTs, T9s, 98s, 87s, AQo"],
    ["CF", "A9s, KTs, QTs, 76s, 65s, AJo"]] },
];
const SQZ = {};
const SQZ_RANGES = {};
const SQZ_FREQ = {};
for (const sp of SQZ_SPOTS) {
  SQZ[sp.id] = sp;
  SQZ_RANGES[sp.id] = {};
  SQZ_FREQ[sp.id] = {};
  for (const [a, str] of sp.parts) {
    parseRange(str).forEach(k => {
      SQZ_RANGES[sp.id][k] = a;
      SQZ_FREQ[sp.id][k] = a === "3" ? [100, 0, 0] : a === "C" ? [0, 100, 0] : a === "3C" ? [50, 50, 0] : a === "3F" ? [50, 0, 50] : [0, 50, 50];
    });
  }
  for (const k of ALL_KEYS) {
    if (!SQZ_RANGES[sp.id][k]) { SQZ_RANGES[sp.id][k] = "F"; SQZ_FREQ[sp.id][k] = [0, 0, 100]; }
  }
}
const sqzAction = (id, key) => (SQZ_RANGES[id] && SQZ_RANGES[id][key]) || "F";
const sqzIds = () => SQZ_SPOTS.map(x => x.id);
const sqzLabel = id => { const sp = SQZ[id]; return sp ? `${sp.hero} vs ${sp.opener}+${sp.caller}` : id; };
function sampleSqz(ids) {
  const pool = ids && ids.length ? ids : sqzIds();
  const id = pool[Math.floor(Math.random() * pool.length)];
  const played = ALL_KEYS.filter(k => sqzAction(id, k) !== "F");
  const key = Math.random() < 0.7 && played.length ? played[Math.floor(Math.random() * played.length)] : ALL_KEYS[Math.floor(Math.random() * ALL_KEYS.length)];
  return { id, key };
}

if (typeof module !== "undefined") module.exports = { RANKS, RANGES, POSITIONS, ALL_KEYS, cellKey, actionOf, rangeStats, EDGES, sampleSpot, cardsForKey, eval7, outsExample, handClass, handWhy, smoothHands, smoothPreflop, equity, equityMulti, oddsQuestion, decisionQuestion, PRICE, freshQuestion, rememberQuestion, OUTS, parseRange, VS_SPOTS, VS, vsAction, vsStats, sampleVs };
