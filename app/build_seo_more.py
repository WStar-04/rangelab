"""More static pages for build_seo.py (kept apart so the first file stays readable):
  learn/<id>/          every lesson as a static article (from app/lessons_static.json, written by scripts/lesson_pages.js)
  hands/, hands/<key>/ how to play popular starting hands, from the preflop solve and the push/fold Nash data
  preflop-charts/rake-vs-no-rake/   what rake changes, from the two preflop solves
  bb-defense-chart/    the Big Blind against every open, with the grids
  c-bet-chart/         Button vs Big Blind c-bets by flop texture, from 1,755 solved flops (app/seo_extra.json)
  poker-odds-chart/    exact preflop matchups and flop odds
  data/                the charts as JSON and CSV, free to reuse (MIT)
Numbers come from D (app/seo_data.js) and X (app/seo_extra.json, made by app/seo_extra.js and cached because it takes
about two minutes). Delete app/seo_extra.json to compute it again.

All visible text is Simplified Chinese, keeping standard poker terms (bb, BTN, open, 3-bet, c-bet, etc.).
The English strings in seo_extra.json (flop group names, matchup names) are data keys: they stay as they are and are
translated for display with the maps below (KH, mname).
"""
import csv
import io
import json
import os
import re
import subprocess
import sys

import build_seo as B
from build_seo import E, pct, table, legend, grid, rfi_grid, vs_grid, order_keys, hand_list, cards, POS, SITE, LEG_RFI, LEG_SB, LEG_VS

here = B.here
SUIT = {"s": "♠", "h": "♥", "d": "♦", "c": "♣"}
SEAT_HE = {"UTG": "UTG", "HJ": "HJ", "CO": "CO", "BTN": "BTN", "SB": "SB", "BB": "BB"}
FROM_HE = {"UTG": "从 UTG", "HJ": "从 HJ", "CO": "从 CO", "BTN": "从 BTN", "SB": "从 SB", "BB": "从 BB"}
RANK_NAME = {"A": "A", "K": "K", "Q": "Q", "J": "J", "T": "10", "9": "9", "8": "8", "7": "7", "6": "6", "5": "5", "4": "4", "3": "3", "2": "2"}
PAIR_NAME = {"A": "AA", "K": "KK", "Q": "QQ", "J": "JJ", "T": "TT", "9": "99", "8": "88", "7": "77", "6": "66", "5": "55", "4": "44", "3": "33", "2": "22"}
HANDS = ["AA", "KK", "QQ", "JJ", "TT", "77", "AKs", "AKo", "AQs", "AQo", "AJo", "KQo", "A5s", "KJs", "QJs", "T9s", "76s", "K9o"]
ACTION_HE = {"3-bet": "3-bet", "Call": "call", "Fold": "fold", "All-in": "all-in"}
# flop group names in seo_extra.json (English data keys) -> Chinese display text
KH = {"Ace-high": "A 高牌面", "King-high": "K 高牌面", "Queen-high": "Q 高牌面", "Jack-high": "J 高牌面", "Ten-high": "T 高牌面",
      "Nine-high or lower": "9 高或更低",
      "Three suits (rainbow)": "三花色（彩虹面）", "Two suits (flush draw possible)": "两花色（听花面）", "One suit (monotone)": "单色面",
      "Paired": "公对面", "Connected (straight draws)": "连张面（顺子听牌）", "Unconnected": "非连张面"}


def L(x):
    """Latin notation, numbers and seat codes always read left to right."""
    return f'<bdi dir="ltr">{x}</bdi>'


def seat(p):
    return L(p)


def mname(n):
    """'AA vs KK' (data key) -> display text."""
    return " vs ".join(L(x) for x in n.split(" vs "))


def extra():
    p = os.path.join(here, "seo_extra.json")
    if not os.path.isfile(p):
        out = subprocess.run(["node", os.path.join(here, "seo_extra.js")], capture_output=True, text=True, encoding="utf-8")
        if out.returncode:
            sys.exit("seo_extra.js failed:\n" + out.stderr)
        open(p, "w", encoding="utf-8", newline="\n").write(out.stdout)
    return json.load(open(p, encoding="utf-8"))


def fit(*titles):
    return next((t for t in titles if len(t) <= 60), titles[-1][:60])


def trim(s, n=155):
    return s if len(s) <= n else s[:n - 1].rsplit(" ", 1)[0] + "…"


def plain(h):
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", h)).strip()


def board(b):
    return " ".join(("10" if c[0] == "T" else c[0]) + SUIT[c[1]] for c in re.findall("..", b))


def hand_name(k):
    if k[0] == k[1]:
        return f"口袋对 {PAIR_NAME[k[0]]}"
    return f"{RANK_NAME[k[0]]}-{RANK_NAME[k[1]]} {'suited' if k[2] == 's' else 'offsuit'}"


# ---------------------------------------------------------------- lessons
def lesson_pages(P):
    p = os.path.join(here, "lessons_static.json")
    if not os.path.isfile(p):
        return []
    L_ = json.load(open(p, encoding="utf-8"))
    for i, l in enumerate(L_):
        thumbs = re.findall(r'<p class="thumb"><b>(.*?)</b>(.*?)</p>', l["html"], re.S)
        answer = E(l["blurb"]) + (f" <b>{E(plain(thumbs[0][0]))}</b> " + E(plain(thumbs[0][1])) if thumbs else "")
        body = '<article class="lesson">\n' + l["html"] + "\n</article>\n"
        faqs = []
        if l.get("check"):
            q, opts, ai, why = l["check"]
            body += (f'<div class="q"><h2>自我检测</h2><h3>{E(q)}</h3><ol type="A">' + "".join(f"<li>{E(o)}</li>" for o in opts)
                     + f'</ol><details><summary>显示答案</summary><p><b>{E(opts[ai])}。</b>{E(why)}</p></details></div>\n')
            faqs = [(q, f"{opts[ai]}。{why}")]
        nav = []
        if i:
            nav.append(f'<a href="../{L_[i - 1]["id"]}/">‹ {E(L_[i - 1]["title"])}</a>')
        nav.append('<a href="../../learn-poker/">全部课程</a>')
        if i + 1 < len(L_):
            nav.append(f'<a href="../{L_[i + 1]["id"]}/">{E(L_[i + 1]["title"])} ›</a>')
        body += f'<h2>第 {i + 1} / {len(L_)} 课</h2>\n<p>{" &middot; ".join(nav)}</p>\n'
        t = l["title"].replace("’", "'")
        P(slug="learn/" + l["id"], crumb=t, nav=t, trail=[("学习扑克", SITE + "learn-poker/")],
          title=fit(f"{t} | 免费扑克课程", f"{t} | 扑克课程", t),
          desc=trim(f"{l['blurb']} 免费扑克课程，包含真实牌例与 solver 数据" + (f"：{plain(thumbs[0][1])}" if thumbs else "。"), 155),
          h1=t, answer=answer, body=body, faqs=faqs, kind="Article",
          cta=[("打开互动课程", f"#learn/{l['id']}"), ("免费练习", "#train")])
    return L_


# ---------------------------------------------------------------- hands
def hand_pages(D, X, P):
    R, N = D["rfi"], D["nash"]
    rows_hub = []
    for k in HANDS:
        name = hand_name(k)
        rrows, first = [], None
        for p in POS:
            r, l, f = R[p]["hands"][k]["f"]
            rrows.append([seat(p), f"{r}%"] + [f"{l}%" if p == "SB" else "—"] + [f"{f}%"])
            if first is None and r >= 50:
                first = p
        vrows = []
        for s in D["vs"]:
            t, c, f = s["hands"][k]["f"]
            best = max([("3-bet", t), ("Call", c), ("Fold", f)], key=lambda x: x[1])[0]
            vrows.append([f'{L(s["hero"])} vs {L(s["opener"])} open', f"{t}%", f"{c}%", f"{f}%", ACTION_HE[best]])
        prows = [[f"{st}bb", L(f'{N[str(st)]["push"]["ev"][k]:+.2f}bb'), ACTION_HE["All-in"] if N[str(st)]["push"]["ev"][k] > 0 else ACTION_HE["Fold"],
                  L(f'{N[str(st)]["call"]["ev"][k]:+.2f}bb'), ACTION_HE["Call"] if N[str(st)]["call"]["ev"][k] > 0 else ACTION_HE["Fold"]] for st in D["stacks"]]
        bb = next(s for s in D["vs"] if s["id"] == "BB_vs_BTN")["hands"][k]["f"]
        btn3 = next(s for s in D["vs"] if s["id"] == "BTN_vs_CO")["hands"][k]["f"]
        opens = "从所有位置都会 open" if first == "UTG" else (f"{FROM_HE[first]} 及之后位置 open" if first else "除了 SB 的部分情况外全部 fold")
        push_from = next((st for st in sorted(D["stacks"], reverse=True) if N[str(st)]["push"]["ev"][k] > 0), None)
        ans = (f"{name} ({k}) 在 6-max 100bb 中：solver {opens}。在 BTN 面对 CO open 时，{btn3[0]}% 做 3-bet，{btn3[1]}% 做 call；"
               f"在 BB 面对 BTN open 时：{bb[0]}% 做 3-bet，{bb[1]}% 做 call，{bb[2]}% 做 fold。"
               + (f" 在 SB 持有 {push_from}bb 或更少时应直接 all-in。" if push_from else ""))
        body = f"<h2>无人 open 时用 {L(k)} 开池</h2>\n" + table(["位置", "raise", "limp", "fold"], rrows, f"{L(k)}：solver 在各位置的 open 频率（6-max，100bb）", (1, 2, 3))
        body += f"<h2>面对 open：{L(k)} 的 3-bet、call 或 fold</h2>\n" + table(["场景", "3-bet", "call", "fold", "最高频"], vrows, f"{L(k)} 面对 2.5bb open", (1, 2, 3))
        body += f"<h2>{L(k)} 短筹码策略（push/fold）</h2>\n" + table(["筹码深度", "SB all-in EV", "动作", "BB call EV", "动作"], prows,
                                                                       "单挑 Nash 均衡（SB vs BB，无 ante），EV 相对 fold。", (1, 3))
        mm = [m for m in X["matchups"] if k in (m["name"].split(" vs ")[0], m["name"].split(" vs ")[1])]
        if mm:
            body += f"<h2>{L(k)} 翻前 all-in 胜率对比</h2>\n" + table(["对局", "第一手胜率", "第二手胜率"],
                                                                         [[mname(m["name"]), pct(m["ea"], 1), pct(m["eb"], 1)] for m in mm], "枚举全部公共牌的精确 preflop all-in 胜率", (1, 2))
        others = " &middot; ".join(f'<a href="../{o.lower()}/">{o}</a>' for o in HANDS if o != k)
        body += f"<h2>更多起手牌</h2>\n<p>{others} &middot; <a href=\"../\">全部起手牌</a> &middot; <a href=\"../../preflop-charts/\">Preflop 图表</a></p>\n"
        P(slug="hands/" + k.lower(), crumb=k, nav=k, trail=[("起手牌", SITE + "hands/")],
          title=fit(f"{name} ({k}) preflop 怎么打", f"{k} preflop 怎么打", f"{k} 翻前策略"),
          desc=trim(f"{name} ({k}) 在 6-max 中的 preflop 打法：各位置 open、3-bet、call/fold 以及短筹码 push/fold 数据。"),
          h1=f"{name} ({k}) preflop 怎么打", answer=ans, body=body,
          cta=[("免费练习起手牌", "#train"), ("打开互动图表", "#charts")],
          faqs=[(f"UTG 可以用 {k} open 吗？", f"在 solver 解中，UTG 持有 {k} 时 {R['UTG']['hands'][k]['f'][0]}% 选择 raise，{R['UTG']['hands'][k]['f'][2]}% 选择 fold。"),
                (f"BB 面对 BTN open 拿 {k} 应该 3-bet 还是 call？", f"在 6-max 100bb 解中：3-bet {bb[0]}%，call {bb[1]}%，fold {bb[2]}%。")])
        rows_hub.append([f'<a href="{k.lower()}/">{k}</a>', E(name), SEAT_HE[first] if first else "仅 SB", L(f"{bb[0]}% / {bb[1]}%")])
    body = "<h2>常见起手牌</h2>\n" + table(["手牌", "名称", "最早 open 位置", "BB vs BTN：3-bet / call"], rows_hub, "至少 50% 频率 open 的最早位置", (3,))
    body += '<p>查看全部 169 手牌请前往 <a href="../preflop-charts/">Preflop 图表</a> 和 <a href="../hand-rankings/">起手牌排名</a>。</p>\n'
    P(slug="hands", crumb="起手牌", nav="起手牌",
      title="起手牌怎么打：6-max preflop 指南",
      desc=f"{len(HANDS)} 手常见起手牌（从 AA 到 76s）的 preflop 打法：各位置 open、3-bet 或 call、以及短筹码 push/fold。",
      h1="常见起手牌 preflop 打法",
      define="一手牌怎么打取决于位置：同一手牌在 BTN 可能是 raise，在 UTG 却是 fold。",
      answer=("每一页展示 6-max 100bb solver 对一手常见起手牌的打法：各位置 open 频率、面对 open 时 3-bet/call/fold 比例，以及短筹码何时 all-in。"
              "AA 从所有位置都 open；像 76s 和 K9o 则只在靠后的位置 open。"),
      body=body, cta=[("免费练习起手牌", "#train"), ("打开互动图表", "#charts")])


# ---------------------------------------------------------------- rake vs no rake
def rake_page(D, X, P):
    R, NR = D["rfi"], X["norake"]
    rows = [[seat(p), pct(R[p]["pct"], 1), pct(NR["rfi"][p]["pct"], 1), L(f"{NR['rfi'][p]['pct'] - R[p]['pct']:+.1f}")] for p in POS]
    vrows = [[f'{L(s["hero"])} vs {L(s["opener"])}', pct(s["defend"], 1), pct(NR["vs"][s["id"]]["defend"], 1), L(f"{NR['vs'][s['id']]['defend'] - s['defend']:+.1f}"),
              pct(s["call"], 1), pct(NR["vs"][s["id"]]["call"], 1)] for s in D["vs"] if s["id"] in NR["vs"]]
    changed = []
    for p in POS:
        for k, v in R[p]["hands"].items():
            d = NR["hands"][p][k][0] - v["f"][0]
            if abs(d) >= 30:
                changed.append((abs(d), p, k, v["f"][0], NR["hands"][p][k][0]))
    changed.sort(reverse=True)
    crows = [[f"{L(k)} ({FROM_HE[p]})", f"{a}%", f"{b}%"] for _, p, k, a, b in changed[:14]]
    btn_d = NR["rfi"]["BTN"]["pct"] - R["BTN"]["pct"]
    bbv = next(s for s in D["vs"] if s["id"] == "BB_vs_BTN")
    body = "<h2>有抽水 vs 无抽水的 open range</h2>\n" + table(["位置", "5% 抽水（封顶 3bb）", "无抽水", "变化（百分点）"], rows, "前面全 fold 时 open 的手牌占比", (1, 2, 3))
    body += "<h2>面对 open 的防守频率</h2>\n" + table(["场景", "防守（有抽水）", "防守（无抽水）", "变化", "call（有抽水）", "call（无抽水）"], vrows, "3-bet 或 call 的总占比", (1, 2, 3, 4, 5))
    body += "<h2>为什么抽水会影响策略</h2>\n<p>抽水只从进入 flop 的底池收取，因此对边缘 call 打击最大：原本微盈利的 call 扣掉抽水后会变成亏损。因此有抽水时，solver 会减少 call、弃掉更多边缘牌，并更倾向于在翻前通过 3-bet 直接收下底池（翻前收池不抽水）。</p>\n"
    if crows:
        body += "<h2>变化最大的手牌</h2>\n" + table(["手牌", "raise（有抽水）", "raise（无抽水）"], crows, "两套解之间 raise 频率差距最大的手牌", (1, 2))
    body += '<p>在练习选项中可以随时切换有抽水/无抽水。相关图表：<a href="../">Preflop 图表</a> &middot; <a href="../../3-bet-chart/">3-bet 图表</a>。</p>\n'
    P(slug="preflop-charts/rake-vs-no-rake", crumb="抽水 vs 无抽水", nav="抽水 vs 无抽水", trail=[("Preflop 图表", SITE + "preflop-charts/")],
      title="抽水（rake）如何改变 preflop range",
      desc=trim("对比 6-max 100bb 的两套 preflop 解（5% 抽水 vs 无抽水）：open 与防守范围对比，以及变化最大的手牌。"),
      h1="抽水（rake）如何改变 preflop range",
      define="抽水（rake）是赌场或平台从底池收取的手续费，它会让建议打法变得更紧。",
      answer=(f"对比 6-max 100bb 的两套解（5% 抽水封顶 3bb vs 无抽水）：BTN 在有抽水时 open {pct(R['BTN']['pct'], 1)}，无抽水时 open {pct(NR['rfi']['BTN']['pct'], 1)}（{btn_d:+.1f} 个百分点）。"
              f"抽水对 call 影响最大：BB 面对 BTN open 时，有抽水 call {pct(bbv['call'], 1)}，无抽水 call {pct(NR['vs']['BB_vs_BTN']['call'], 1)}。"),
      body=body, cta=[("免费练习 preflop", "#train"), ("打开互动图表", "#charts")],
      faqs=[("抽水会改变 preflop 策略吗？", "会。抽水会让边缘 call 变成亏损，因此在有抽水的局里 solver 会更少 call、更多 fold，尤其是在盲注位。"),
            ("RangeLab 默认使用多少抽水？", "默认使用 5% 抽水（封顶 3bb），这是线上常见水平。练习选项里也可以切换到无抽水解。")])


# ---------------------------------------------------------------- BB defense
def bb_page(D, P):
    S = [s for s in D["vs"] if s["hero"] == "BB"]
    rows = [[seat(s["opener"]), pct(s["three"], 1), pct(s["call"], 1), pct(s["defend"], 1), pct(100 - s["defend"], 1)] for s in S]
    body = "<h2>BB 面对各位置 open 的防守比例</h2>\n" + table(["open 位置", "3-bet", "call", "总防守", "fold"], rows, "BB 面对 2.5bb open 的手牌占比（6-max，100bb）", (1, 2, 3, 4))
    body += f"<h2>为什么 BB 防守如此宽</h2>\n<p>BB 已经投入 1bb，而且在 preflop 最后一个行动。面对 2.5bb open、SB fold 时，底池有 4bb，call 只需再补 1.5bb，只需 {L('1.5 ÷ 5.5 = 27%')} 胜率即可回本。"
    body += '面对靠后位置的宽 open range，大多数手牌都有足够的 equity。但由于 flop 后不利位置，最弱的那部分牌仍需 fold。详见 <a href="../pot-odds-chart/">pot odds 表</a>。</p>\n'
    for s in S:
        body += f'<h2 id="{s["id"].lower()}">BB vs {SEAT_HE[s["opener"]]} open</h2>\n<div dir="ltr">' + vs_grid(D, s) + "</div>" + legend(LEG_VS)
        body += f'<p>约 {pct(s["three"])} 做 3-bet，约 {pct(s["call"])} 做 call，其余 fold。</p>\n'
    btn = next(s for s in S if s["opener"] == "BTN")
    utg = next(s for s in S if s["opener"] == "UTG")
    P(slug="bb-defense-chart", crumb="BB 防守图表", nav="BB 防守图表",
      title="BB 防守图表：面对 open 哪些牌继续打（6-max）",
      desc=trim(f"6-max 100bb 的 BB 防守图表：面对 BTN open 防守 {pct(btn['defend'])}，面对 UTG 防守 {pct(utg['defend'])}，附完整 3-bet 与 call 网格。"),
      h1="BB 防守图表（6-max，100bb）",
      define="BB 防守是指你已经强制投入 1bb 后，面对 open 决定用哪些手牌继续（call 或 3-bet）。",
      answer=(f"对手 open 的位置越靠后，BB 防守越宽：面对 BTN open 防守约 {pct(btn['defend'])}（call {pct(btn['call'])}，3-bet {pct(btn['three'])}）；"
              f"面对 UTG open 只防守约 {pct(utg['defend'])}。面对 2.5bb open 只需约 27% 胜率，因此 BB 会用大量手牌跟注。"),
      body=body, cta=[("免费练习 BB 防守", "#train"), ("打开互动图表", "#charts")],
      faqs=[("BB 通常应该防守多少手牌？", f"在 6-max 100bb 解中，面对 BTN open 约 {pct(btn['defend'])}，面对 UTG open 约 {pct(utg['defend'])}。"),
            ("BB 防守主要是 call 还是 3-bet？", f"主要是 call：面对 BTN open 时，约 {pct(btn['call'])} 选择 call，约 {pct(btn['three'])} 选择 3-bet（包括强牌和部分适合诈唬的同花牌）。")])


# ---------------------------------------------------------------- c-bet chart
def cbet_page(X, P):
    C = X["cbet"]
    body = "<h2>按牌面结构的 c-bet 频率</h2>\n"
    labels = {"high": "Flop 最高牌", "suits": "Flop 花色", "shape": "对子与连张"}
    order = {"high": ["Ace-high", "King-high", "Queen-high", "Jack-high", "Ten-high", "Nine-high or lower"]}
    for g in ["high", "suits", "shape"]:
        items = C["groups"][g]
        keys = order.get(g, sorted(items, key=lambda k: -items[k]["share"]))
        rows = [[KH[k], pct(items[k]["bet"], 1), pct(items[k]["small"], 1), pct(items[k]["big"], 1), pct(items[k]["share"], 1)] for k in keys if k in items]
        body += table(["Flop 类型", "c-bet", "小注（33% 底池）", "大注（75% 底池）", "牌面占比"], rows, labels[g] + "：BB check 后 BTN 的 c-bet 频率", (1, 2, 3, 4))
    body += "<h2>典型 flop 示例</h2>\n" + table(["Flop", "c-bet", "小注", "大注"], [[L(board(e["b"])), pct(e["bet"]), pct(e["small"]), pct(e["big"])] for e in C["pick"]], "BTN 下注手牌占比", (1, 2, 3))
    body += "<h2>c-bet 最高和最低的 flop</h2>\n" + table(["最高 c-bet", "频率", "最低 c-bet", "频率"],
                                                                      [[L(board(a["b"])), pct(a["bet"]), L(board(b["b"])), pct(b["bet"])] for a, b in zip(C["most"], C["least"])], "", (1, 3))
    body += (f"<h2>如何使用这张表</h2>\n<ul><li><b>单高牌干燥面</b>（{L('K-7-2')}）：高频下小注，加注者的高牌优势非常明显。</li><li><b>低牌公对面</b>（{L('6-2-2')}）：几乎全 range 下小注。</li>"
             f"<li><b>中等连张面</b>（{L('9-8-7')}）：增加 check，下注时多用大尺度配合强牌和好听牌。</li>"
             "<li><b>公对面或单色面</b>：偏小注；单色面需要更多 check。</li></ul>\n")
    body += "<p>数据来源：使用 TexasSolver 对 BTN open、BB call（100bb，两种下注尺度）的全部 1,755 个战略等价 flop 进行求解，精度约 0.5% 底池，并按出现权重加权平均。</p>\n"
    body += '<p>延伸阅读：<a href="../learn/cbet/">c-bet 课程</a> &middot; <a href="../learn/bet-size/">下注尺度课程</a>。</p>\n'
    a = C["all"]
    ms = C["groups"]["suits"]["One suit (monotone)"]
    hi = C["groups"]["high"]
    hi_top, hi_low = max(hi, key=lambda k: hi[k]["bet"]), min(hi, key=lambda k: hi[k]["bet"])
    P(slug="c-bet-chart", crumb="c-bet 图表", nav="c-bet 图表",
      title="什么是 c-bet？按 flop 牌面分类的 c-bet 图表（solver）",
      desc=trim(f"基于 1,755 个已求解 flop 的 c-bet 频率表：BTN 对抗 BB 平均 c-bet {pct(a['bet'])}，并按牌面区分小注与大注比例。"),
      h1="c-bet 图表：不同 flop 应该多频繁下注",
      define="c-bet（continuation bet，持续下注）是 preflop 加注者在 flop 上的第一次下注。",
      answer=(f"在全部 1,755 个已求解 flop 中，BB check 后 BTN 平均用 {pct(a['bet'])} 的 range 做 c-bet：其中 {pct(a['small'])} 为小注（1/3 底池），{pct(a['big'])} 为大注。"
              f"按最高牌看，{KH[hi_top]}下注最多（{pct(C['groups']['high'][hi_top]['bet'])}），{KH[hi_low]}最少（{pct(C['groups']['high'][hi_low]['bet'])}）；单色面仅为 {pct(ms['bet'])}。"),
      body=body, cta=[("免费练习 flop c-bet", "#train"), ("阅读 c-bet 课程", "learn/cbet/")],
      faqs=[("通常应该多频繁 c-bet？", f"在 BTN vs BB 中平均约 {pct(a['bet'])}，但不同 flop 范围很大，从约 {pct(C['least'][0]['bet'])} 到 {pct(C['most'][0]['bet'])} 不等。"),
            ("c-bet 该打小还是打大？", f"整体以小注为主：{pct(a['small'])} 用 1/3 底池，{pct(a['big'])} 用 3/4 底池。大注主要出现在两极化的连张牌面。"),
            ("什么是 c-bet？", "c-bet（持续下注）：preflop 的加注者在 flop 上继续主动下注。")])


# ---------------------------------------------------------------- odds chart
def odds_page(X, P):
    F = X["flopOdds"]
    pre = [("任意口袋对", 78 / 1326), ("AA（或任意指定口袋对）", 6 / 1326), ("AK（同花或杂色）", 16 / 1326), ("任意同花两张", 312 / 1326), ("两张 T 或以上的牌", (20 * 19 / 2) / 1326)]
    body = "<h2>Preflop all-in 常见对局胜率</h2>\n" + table(["对局", "第一手", "第二手"], [[mname(m["name"]), pct(m["ea"], 1), pct(m["eb"], 1)] for m in X["matchups"]],
                                                      "枚举全部公共牌的精确胜率（平分底池计一半）", (1, 2))
    body += f"<p>经验法则：口袋对 vs 两张高牌约 55% vs 45%；大对 vs 小对约 80% vs 20%；被压制的高牌（如 {L('AQ')} vs {L('AK')}）胜率仅约 25%。</p>\n"
    body += "<h2>Flop 击中概率</h2>\n" + table(["起手牌", "Flop 击中", "概率"], [
        ["口袋对", "set 或更强", pct(F["setOrBetterWithPair"], 1)],
        ["两张不同点数牌", "至少击中一对", pct(F["pairOrBetterUnpaired"], 1)],
        ["同花两张", "直接成同花", pct(F["flushWithSuited"], 2)],
        ["同花两张", "同花听牌（再出两张同花）", pct(F["flushDrawWithSuited"], 1)],
        ["同花两张", "后门同花听牌（再出一张同花）", pct(F["backdoorWithSuited"], 1)]], "精确计算（19,600 种可能 flop）", (2,))
    body += "<h2>发到特定起手牌的概率</h2>\n" + table(["起手牌", "概率", "大约每多少手一次"], [[n, pct(p * 100, 2), f"{1 / p:.0f}"] for n, p in pre], "基于 1,326 种两张底牌组合", (1, 2))
    body += '<p>延伸阅读：<a href="../poker-outs/">outs 表</a> &middot; <a href="../rule-of-2-and-4/">4-2 法则</a> &middot; <a href="../pot-odds-chart/">pot odds 表</a> &middot; <a href="../hand-rankings/">牌型大小与概率</a>。</p>\n'
    m = {x["name"]: x for x in X["matchups"]}
    P(slug="poker-odds-chart", crumb="扑克概率表", nav="扑克概率表",
      title="扑克概率表：翻前对局胜率与 flop 击中率",
      desc=trim(f"精确扑克概率：AA vs KK {pct(m['AA vs KK']['ea'])}，QQ vs AK {pct(m['QQ vs AKo']['ea'])}，口袋对中 set {pct(F['setOrBetterWithPair'], 1)}，同花听牌 {pct(F['flushDrawWithSuited'], 1)}。"),
      h1="扑克概率表：翻前胜率与 flop 击中率",
      define="扑克概率表展示两手牌正面对抗时的胜率，以及在 flop 击中特定牌型的概率。",
      answer=(f"精确概率：preflop all-in 时 AA 胜 KK 约 {pct(m['AA vs KK']['ea'], 1)}，QQ 胜 AKo 约 {pct(m['QQ vs AKo']['ea'], 1)}，22 胜 AKo 约 {pct(m['22 vs AKo']['ea'], 1)}。"
              f"口袋对在 flop 中 set 或更强的概率为 {pct(F['setOrBetterWithPair'], 1)}（约每 8.5 次一次），同花两张拿到同花听牌的概率为 {pct(F['flushDrawWithSuited'], 1)}。"),
      body=body, cta=[("免费练习胜率估算", "#math"), ("打开训练器", "#train")],
      faqs=[("口袋对在 flop 中 set 的概率是多少？", f"{pct(F['setOrBetterWithPair'], 1)}，大约每 8.5 个 flop 中一次。"),
            ("AK 打 QQ 是领先方吗？", f"不是。QQ 对 AKo 胜率为 {pct(m['QQ vs AKo']['ea'], 1)}，对 AKs 胜率为 {pct(m['QQ vs AKs']['ea'], 1)}。"),
            ("AA 对 KK 胜率是多少？", f"Preflop all-in 时 AA 胜率约 {pct(m['AA vs KK']['ea'], 1)}。")])


# ---------------------------------------------------------------- data downloads
def data_files(D):
    out = {}
    pre = {"source": "RangeLab, " + B.REPO, "license": "MIT", "meta": D["meta"],
           "open": {p: {k: v["f"] for k, v in D["rfi"][p]["hands"].items()} for p in POS},
           "facing_open": {s["id"]: {k: v["f"] for k, v in s["hands"].items()} for s in D["vs"]},
           "columns": {"open": ["raise", "limp", "fold"], "facing_open": ["3bet", "call", "fold"]}}
    out["data/rangelab-preflop-6max-100bb.json"] = json.dumps(pre, separators=(",", ":"))
    b = io.StringIO()
    w = csv.writer(b, lineterminator="\n")
    w.writerow(["spot", "hand", "raise_or_3bet_pct", "limp_or_call_pct", "fold_pct"])
    for p in POS:
        for k in [k for row in D["grid"] for k in row]:
            w.writerow([f"{p}_open", k] + D["rfi"][p]["hands"][k]["f"])
    for s in D["vs"]:
        for k in [k for row in D["grid"] for k in row]:
            w.writerow([s["id"], k] + s["hands"][k]["f"])
    out["data/rangelab-preflop-6max-100bb.csv"] = b.getvalue()
    b = io.StringIO()
    w = csv.writer(b, lineterminator="\n")
    w.writerow(["stack_bb", "hand", "sb_push_ev_bb", "bb_call_ev_bb"])
    for st in D["stacks"]:
        for k in [k for row in D["grid"] for k in row]:
            w.writerow([st, k, round(D["nash"][str(st)]["push"]["ev"][k], 4), round(D["nash"][str(st)]["call"]["ev"][k], 4)])
    out["data/rangelab-push-fold-nash.csv"] = b.getvalue()
    for path, text in out.items():
        B.write(os.path.join(here, *path.split("/")), text)
    return list(out)


def dataset_ld(files):
    return {"@type": "Dataset", "@id": SITE + "about/#data", "name": "RangeLab 扑克图表：6-max preflop 解与 Nash push/fold",
            "description": "每手牌的 open 与面对 open 频率（GTOpen 6-max，100bb，5% 抽水），以及 5–20bb 单挑 Nash push/fold EV。",
            "inLanguage": "zh-CN", "license": "https://opensource.org/licenses/MIT", "creator": {"@id": SITE + "about/#raz"}, "isAccessibleForFree": True,
            "keywords": ["扑克", "preflop range", "GTO", "push/fold", "Nash 均衡"],
            "distribution": [{"@type": "DataDownload", "encodingFormat": "text/csv" if f.endswith(".csv") else "application/json", "contentUrl": SITE + f} for f in files]}


def data_html(files):
    return "<h2 id=\"data\">下载数据</h2>\n<p>以上图表以 MIT 协议免费开放使用，欢迎注明来源 RangeLab。</p>\n<ul>" + "".join(
        f'<li><a href="../{f}" dir="ltr">{f.split("/")[-1]}</a></li>' for f in files) + "</ul>\n"


def more_pages(D, P):
    X = extra()
    lessons = lesson_pages(P)
    hand_pages(D, X, P)
    rake_page(D, X, P)
    bb_page(D, P)
    cbet_page(X, P)
    odds_page(X, P)
    return lessons, data_files(D)
