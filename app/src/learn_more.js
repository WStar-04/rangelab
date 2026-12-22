// ===== Learn, part 2: lessons added after the map, and each lesson's closing check question =====
// Kept apart from learn.js so lesson text and lesson audio (which reads learn.js lessons) stay untouched.

// value sizing: how much to bet with a strong hand (numbers come from the solved flops when the lesson opens)
LESSONS.splice(LESSONS.findIndex(l => l.id === "bet-size") + 1, 0,
  { id: "value-sizing", title: "拿着强牌：该下注多大？", blurb: "干燥牌面打小留住弱牌，湿润连张面打大向听牌收费。",
    body: () => `<p>你拿着强牌，想让对手投入更多筹码。核心问题不是“被 call 能赢多少？”，而是“<b>哪些更弱的牌还会 call，它们愿意付多少？</b>”</p>
      <h3>Preflop：尺度永远保持一致</h3>
      <p>完美策略无论是 AA 还是 76s，都会 open 到同样的 2.5bb。如果你拿强牌就加注更大，高手一眼就能通过尺度读出你的牌。强牌应该在 flop 后对手击中对子时继续收价值。</p>
      <h3>干燥牌面：下小注</h3>
      <p>在 K♠7♥2♦ 上几乎没有听牌，能 call 的主要是更弱的 K、7 或小口袋对。下大注它们会 fold；下小注它们会 call，而且常常在 turn 继续支付。Solver 拿着 set 和强 K 时大多选择<b>小注</b>。</p>
      ${flopHandEx("BTN_BB", "Ks7h2d", "CHECK", "7s7d", "干燥牌面上的 77 set：大多数时候下小注。下大注会逼走愿意支付的弱 K 和 7。")}
      <h3>湿润连张面：下大注</h3>
      <p>在 8♠7♥4♦ 上对手有很多顺子听牌和带听牌的对子，它们什么尺度都会 call，而且在 turn 很可能反超你。所以强牌要下<b>大注</b>：让听牌付出高昂代价，同时从无法 fold 的两对、对子身上拿更多价值。</p>
      ${flopHandEx("BTN_BB", "8s7h4d", "CHECK", "4c4h", "同样的牌型（set），但在连张牌面上大多下大注：听牌必须付钱才能看下一张。")}
      ${flopHandEx("BTN_BB", "9s8h7d", "CHECK", "JsTs", "9-8-7 上的顺子：几乎总是下大注。两对、set 和听牌都会 call。")}
      <h3>核心原则</h3>
      <ul>
        <li><b>听牌少、能 call 的牌少：</b>下小注，让更弱的牌留在底池，后续街再继续收价值。</li>
        <li><b>听牌多、强牌多：</b>下大注，向听牌收费，同时从强跟注牌身上拿满价值。</li>
      </ul>
      ${thumb("干燥牌面：强牌下小注。湿润多听牌牌面：强牌下大注。")}
      <p>面对过度跟注的玩家，无论什么牌面都可以打得更大：参考“对抗较弱的玩家”。</p>
      ${practice("练习：flop 后率先下注", { mode: "post", postKinds: ["first", "vsCheck"] })}` });

// one question at the end of each lesson; a right answer marks the lesson ✓ on the map
// [question, [choices], index of the right one, why]
var LESSON_CHECKS = {
  basics: ["你的底牌是红桃 K 和梅花 10，这手牌怎么写？", ["KTs", "KTo", "TKo"], 1, "高牌在前，花色不同所以用 o。"],
  "raise-first": ["前面全 fold 到你在 BTN，完美策略几乎从不做什么？", ["raise", "fold", "limp（只补齐 BB）"], 2, "除了 SB 之外，所有位置基本都是 raise 或 fold。"],
  position: ["从 UTG 到 BTN 这几个位置里，哪个位置 open 最宽？", ["UTG（第一个行动）", "BTN（庄位）", "大家一样宽"], 1, "BTN 在 flop 后最后行动，而且身后只剩两个盲注。"],
  "three-or-fold": ["你在 BTN，CO open 了。为什么完美策略几乎不 call？", ["规则不允许 call", "盲注位在身后还可以再 raise", "BTN 总是 fold"], 1, "call 容易被盲注位 squeeze，而 3-bet 常常直接收下底池。"],
  mixing: ["Solver 对某手牌 60% raise、40% fold。你选择了 fold，这算失误吗？", ["算，必须永远 raise", "不算，两种动作都可以", "只在盲注位才算对"], 1, "只要 solver 使用频率 ≥ 15%，都算正确。"],
  "pot-odds": ["对手下注 2/3 底池，你至少需要多少胜率才能 call？", ["20%", "29%", "40%"], 1, "2/3 底池需要 29% 胜率，与底池绝对大小无关。"],
  "quick-math": ["Flop 上同花听牌（9 outs），对手 all-in。到 river 中牌概率大约是多少？", ["18%", "36%", "50%"], 1, "确定能看两张牌：9 × 4 = 36%。"],
  ev: ["一个 call 平均 EV 为 +2bb，但这手你输掉了。这是坏决定吗？", ["是，因为输了", "不是，它长期是盈利的", "无法判断"], 1, "我们评判的是决策质量，而不是单手输赢。"],
  "facing-3bet": ["你在 UTG 用 AJo open，BTN 3-bet。完美策略通常怎么做？", ["4-bet", "call", "fold"], 2, "3-bet range 里经常有 AQ、AK，AJo 严重被压制。"],
  "push-fold": ["SB 持有 8bb，前面全 fold 到你。通常最佳打法是什么？", ["小额 raise", "all-in 或 fold", "limp"], 1, "短筹码下 all-in 施压最大，且不会被对手在翻后诈唬。"],
  cbet: ["Flop 是 K♠7♥2♦，你是 preflop 加注者。完美策略如何下注？", ["高频、小注", "低频、大注", "从不下注"], 0, "加注者在这里有更多 K 和大对子，小注就足够有效。"],
  "bet-size": ["在以下哪个牌面上，加注者更倾向使用大注？", ["K-K-5", "K-7-2", "8-7-4"], 2, "中等连张牌面上 range 两极化：极强牌和听牌打大注。"],
  "value-sizing": ["你在 8♠7♥4♦ 上中了 set，为什么要下大注？", ["让所有人都 fold", "听牌和对子会 call，正好向它们多收钱", "大注总是更好"], 1, "听牌和两对什么尺度都会 call，而且它们在 turn 有机会反超你。"],
  "which-hands": ["在 K♠7♥2♦ 上，哪手牌是最好的诈唬？", ["5♣4♣", "J♠10♠", "A♣Q♣"], 1, "J♠10♠ 带后门顺子和后门同花听牌，被 call 后还有改进空间。"],
  textures: ["Flop 三张牌花色完全相同（单色面），加注者会怎么做？", ["更频繁下注", "更多 check", "永远下大注"], 1, "对手也有很多同花和同花听牌，双方 range 更接近。"],
  defend: ["对手下注半池，你至少需要用多大比例的 range 继续防守？", ["约 1/3", "约 2/3", "全部"], 1, "半池诈唬需要 33% 弃牌率，所以防守约 67%。"],
  "check-raise": ["在以下哪个 flop 上，BB 最常 check-raise？", ["A-K-6", "6-5-2", "K-K-5"], 1, "低牌连张面非常契合 BB 的宽防守 range。"],
  "three-bet-pots": ["BB 3-bet，BTN call。Flop 上通常是哪一方更常率先下注？", ["BB", "BTN", "双方都 check"], 0, "Preflop 最后加注的一方拥有更强的 range。"],
  slowplay: ["你在 UTG 拿到 AA，完美策略怎么做？", ["limp 设陷阱", "raise", "fold"], 1, "永远 raise：拿着最好的牌应该做大底池。"],
  "weak-players": ["对手总是过度 call，你应该如何调整？", ["多诈唬", "少诈唬，强牌下更大", "不调整"], 1, "跟注站会给你的价值下注买单，但很难被诈唬走。"],
  "turn-cards": ["BTN open，BB call，turn 发出一张 A。这张牌更利好谁？", ["BTN", "BB", "两边一样"], 0, "Preflop 加注者的 range 里有更多 A 和 K。"],
  "full-hand": ["River 对手 check 给你，你拿着中等牌力。完美策略经常怎么做？", ["下大注", "check 摊牌", "fold"], 1, "River 下注是两极化的（极强牌或诈唬），中等牌适合 check。"],
};
