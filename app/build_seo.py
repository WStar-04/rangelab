"""Static topic pages for search engines and answer engines (SEO / GEO / AEO), generated from the app's own data.

Called from build.py. Runs `node app/seo_data.js` (the app's core.js + preflop_data.js + nash_data.js, evaluated by Node so
every number is computed exactly the way the trainer computes it), then writes, into app/ (committed, like app/index.html):
  <slug>/index.html        one page per topic (answer box, real HTML tables, FAQ, JSON-LD, links into the trainer)
  robots.txt, llms.txt, llms-full.txt
and adds the topic pages to app/sitemap.xml (keeping the home and /videos/ entries that build_videos.py writes).

SITE_URL is the one place the site's address lives: canonicals, Open Graph, sitemap, robots, llms.txt, the video pages and
the app's own <head> (build.py fills {{SITE_URL}} in shell.html) all come from it. To move to a custom domain, change it
here (or set RANGELAB_SITE_URL) and rebuild; docs/seo/domain-switch.md has the full checklist.

The site is in Simplified Chinese (html lang="zh-CN" dir="ltr"); URLs and slugs stay English.

  python app/build_seo.py           build the pages (build.py does this)
  python app/build_seo.py --list    print the files and folders the Pages workflow must copy into the site
"""
import datetime as dt
import hashlib
import html
import json
import math
import os
import re
import subprocess
import sys

SITE_URL = os.environ.get("RANGELAB_SITE_URL", "https://rlpoker.org").rstrip("/")
SITE = SITE_URL + "/"
OLD_BASES = ["https://razhadas.github.io/rangelab/"]  # earlier addresses, rewritten to SITE in committed video pages
CHANNEL = "https://www.youtube.com/@RangeLabPoker"
REPO = "https://github.com/RazHadas/rangelab"
AUTHOR = "Raz Hadas"
AUTHOR_HE = "Raz Hadas"
AUTHOR_URL = "https://github.com/RazHadas"
ORG_ID = SITE + "#org"
here = os.path.dirname(os.path.abspath(__file__))
E = lambda s: html.escape(str(s), quote=True)
POS = ["UTG", "HJ", "CO", "BTN", "SB"]
SEAT_LONG = {"UTG": "UTG", "HJ": "HJ", "CO": "CO", "BTN": "BTN", "SB": "SB", "BB": "BB"}
SEAT_WHERE = {"UTG": "在 UTG", "HJ": "在 HJ", "CO": "在 CO", "BTN": "在 BTN", "SB": "在 SB"}
THE = {p: SEAT_LONG[p] for p in SEAT_LONG}
OPENER = {p: p + " 玩家" for p in SEAT_LONG}
EXTRA_FILES = ["robots.txt", "llms.txt", "llms-full.txt", "data"]


def pct(x, d=0):
    return ("%." + str(d) + "f%%") % x


def load_data():
    out = subprocess.run(["node", os.path.join(here, "seo_data.js")], capture_output=True, text=True, encoding="utf-8")
    if out.returncode:
        sys.exit("seo_data.js failed:\n" + out.stderr)
    return json.loads(out.stdout)


# ---------------------------------------------------------------- exact odds
def turn_only(o):        # flop -> turn: one card from 47 unseen
    return o / 47 * 100


def river_only(o):       # turn -> river: one card from 46 unseen
    return o / 46 * 100


def flop_to_river(o):    # both cards (only when no more betting, e.g. an all-in)
    return (1 - (47 - o) * (46 - o) / (47 * 46)) * 100


def odds_against(p):     # percentage -> "x to 1"
    return (100 - p) / p


# ---------------------------------------------------------------- shared HTML
SHELL = open(os.path.join(here, "src", "shell.html"), encoding="utf-8").read()
FONT_CSS = SHELL[SHELL.index("/* Barlow and Barlow Condensed"):SHELL.index("*,*::before,*::after")]
ANALYTICS = open(os.path.join(here, "src", "analytics_head.html"), encoding="utf-8").read()
THEME_JS = '<script>try{var t=JSON.parse(localStorage.getItem("rangelab.v1")||"{}").theme;if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}</script>'
PAGE_CSS = """
:root{padding:0}
*,*::before,*::after{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:17px/1.5 "Barlow","PingFang SC","Microsoft YaHei","Noto Sans SC",system-ui,-apple-system,"Segoe UI",Arial,sans-serif}
a{color:var(--ink);text-decoration-color:var(--accent);text-underline-offset:3px}
a:hover{text-decoration-thickness:2px}
:focus-visible{outline:3px solid var(--focus);outline-offset:2px}
.bar{display:flex;align-items:center;gap:14px;padding:10px 16px;border-bottom:1px solid var(--line);background:var(--bg);position:sticky;top:0;z-index:5;flex-wrap:wrap}
.bar .brand{font-family:"Barlow Condensed","Barlow",sans-serif;font-weight:700;font-size:24px;text-decoration:none;direction:ltr;unicode-bidi:isolate}
.bar .brand i{font-style:normal;color:var(--accent)}
.bar nav{margin-inline-start:auto;display:flex;gap:14px;font-weight:600;font-size:15px;flex-wrap:wrap}
.bar nav a{text-decoration:none}.bar nav a:hover{text-decoration:underline}
main{max-width:800px;margin:0 auto;padding:18px 16px 48px}
h1{font-family:"Barlow Condensed","Barlow",sans-serif;font-weight:700;font-size:clamp(30px,6vw,42px);line-height:1.1;margin:6px 0 14px}
h2{font-family:"Barlow Condensed","Barlow",sans-serif;font-weight:700;font-size:26px;line-height:1.15;margin:32px 0 10px}
h3{font-size:18px;margin:20px 0 6px}
.crumb{font-size:14.5px;color:var(--muted);margin:0}.crumb a{color:var(--muted)}
.answer{font-size:19px;line-height:1.45;background:color-mix(in srgb,var(--accent) 12%,var(--surface));border:1px solid color-mix(in srgb,var(--accent) 55%,var(--line));border-radius:14px;padding:14px 16px;margin:0 0 18px;box-shadow:var(--shadow)}
.meta{font-size:14.5px;color:var(--muted)}
.tw{overflow-x:auto;margin:10px 0 6px}
table.t{border-collapse:collapse;width:100%;background:var(--surface);border:1px solid var(--line);border-radius:12px;font-variant-numeric:tabular-nums;font-size:16px}
table.t th,table.t td{padding:7px 10px;border-bottom:1px solid var(--line);text-align:start;vertical-align:top}
table.t thead th{background:var(--surface2);font-weight:700;font-size:14.5px}
table.t caption{caption-side:top;text-align:start;font-weight:600;padding:0 0 6px;color:var(--muted);font-size:14.5px}
table.t td.n,table.t th.n{text-align:end;white-space:nowrap}
table.t td.n{direction:ltr}
table.rg{direction:ltr;border-collapse:separate;border-spacing:2px;width:100%;max-width:560px;table-layout:fixed;font:600 clamp(8.5px,2.3vw,12.5px)/1 "Barlow Condensed","Barlow",sans-serif;margin:8px 0}
table.rg caption{direction:ltr;caption-side:top;text-align:start;font:600 14.5px "Barlow","PingFang SC","Microsoft YaHei","Noto Sans SC",Arial,sans-serif;color:var(--muted);padding:0 0 6px}
table.rg td{background:var(--fold-cell);color:var(--fold-cell-ink);text-align:center;padding:0;height:clamp(22px,6.3vw,38px);border-radius:3px;overflow:hidden}
table.rg td.r{background:var(--raise);color:var(--on-color)}
table.rg td.c{background:var(--call);color:var(--on-color)}
table.rg td.m{background:linear-gradient(135deg,var(--raise) 50%,var(--fold-cell) 50%);color:var(--ink)}
table.rg td.rc{background:linear-gradient(135deg,var(--raise) 50%,var(--call) 50%);color:var(--on-color)}
table.rg td.cf{background:linear-gradient(135deg,var(--call) 50%,var(--fold-cell) 50%);color:var(--ink)}
bdi[dir=ltr],.ltr{direction:ltr;unicode-bidi:isolate}
.legend{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:14.5px;color:var(--muted);margin:4px 0 10px;padding:0;list-style:none}
.legend li::before{content:"";display:inline-block;width:12px;height:12px;border-radius:3px;margin-inline-end:6px;vertical-align:-1px;background:var(--k)}
.cta{display:flex;flex-wrap:wrap;gap:10px;margin:18px 0}
.btn{display:inline-block;text-decoration:none;font-weight:700;font-size:17px;border-radius:14px;padding:12px 18px;background:var(--ink);color:var(--bg);border:1px solid var(--ink)}
.btn.alt{background:var(--surface);color:var(--ink);border-color:var(--line)}
.btn:hover{border-color:var(--accent);box-shadow:0 0 0 2px var(--accent)}
.faq h3{margin:16px 0 2px}.faq p{margin:0}
details{background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:8px 14px;margin:8px 0}
details summary{cursor:pointer;font-weight:600}
.cards{display:grid;gap:10px;margin:10px 0;padding:0;list-style:none;grid-template-columns:repeat(auto-fill,minmax(220px,1fr))}
.cards a{display:block;height:100%;text-decoration:none;background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:12px 14px}
.cards a:hover{border-color:var(--ink)}
.cards b{display:block;font-size:17.5px}.cards span{display:block;color:var(--muted);font-size:15px;margin-top:3px}
.q{background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:4px 16px 10px;margin:12px 0}
.q ol{margin:6px 0;padding-inline-start:22px}
dl.gl dt{font-weight:700;margin-top:14px;scroll-margin-top:70px}dl.gl dd{margin:2px 0 0;margin-inline-start:0}
dl.gl dt a{color:var(--muted);text-decoration:none;font-weight:400;margin-inline-start:6px}
.lesson .thumb{background:color-mix(in srgb,var(--accent) 16%,var(--surface));border-inline-start:4px solid var(--accent);border-radius:10px;padding:10px 12px}
.lesson .ex{background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:4px 14px 10px;margin:14px 0}
ul.hl{display:flex;flex-wrap:wrap;gap:4px 14px;list-style:none;padding:0;margin:4px 0 10px}
.foot{max-width:800px;margin:0 auto;padding:0 16px 40px;color:var(--muted);font-size:14.5px}
.foot a{color:var(--muted)}
.foot ul{display:flex;flex-wrap:wrap;gap:4px 14px;padding:0;margin:8px 0;list-style:none}
"""

# (slug, nav label, short description) for the footer and the hub lists; filled as pages are defined
PAGES = []


def rel_of(slug):
    return "../" * (slug.count("/") + 1)


def ld_json(obj):
    return json.dumps(obj, ensure_ascii=False, indent=1).replace("</", "<\\/")


SITE_DESC = ("RangeLab 是一个免费开源的 6-max 无限制德州扑克训练器：包含 solver preflop range 图表、push/fold、pot odds 与 outs，以及简短的新手课程。无注册、无广告、支持手机。")
KEYWORDS = "扑克, 德州扑克, 扑克新手, 德州扑克教学, 扑克规则, 扑克训练, 免费扑克"


def org():
    return {"@type": "Organization", "@id": ORG_ID, "name": "RangeLab", "alternateName": "RangeLab Poker", "url": SITE,
            "description": SITE_DESC, "logo": SITE + "icon-512.png", "sameAs": [CHANNEL, REPO]}


def website():
    return {"@type": "WebSite", "@id": SITE + "#site", "name": "RangeLab", "alternateName": "RangeLab 扑克训练", "url": SITE, "inLanguage": "zh-CN",
            "description": SITE_DESC, "publisher": {"@id": ORG_ID}}


def person():
    return {"@type": "Person", "@id": SITE + "about/#raz", "name": AUTHOR_HE, "alternateName": AUTHOR, "url": SITE + "about/", "sameAs": [AUTHOR_URL]}


def crumbs_ld(trail):
    return {"@type": "BreadcrumbList", "itemListElement": [
        {"@type": "ListItem", "position": i + 1, "name": n, "item": u} for i, (n, u) in enumerate(trail)]}


def faq_ld(faqs, url):
    return {"@type": "FAQPage", "@id": url + "#faq", "mainEntity": [
        {"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}} for q, a in faqs]}


def words(s):
    return len(re.sub(r"<[^>]+>", " ", s).split())


def render(p, today):
    """p: dict(slug, title, desc, h1, answer, body, faqs, trail, cta, ld_extra, kind)."""
    slug, rel = p["slug"], rel_of(p["slug"])
    url = SITE + slug + "/"
    trail = [("RangeLab", SITE)] + p.get("trail", []) + [(p["crumb"], url)]
    page_type = p.get("kind", "WebPage")
    extra = p.get("ld_extra", [])
    graph = [org(), website()] + ([] if any(x.get("@id") == SITE + "about/#raz" for x in extra) else [person()]) + [
             {"@type": page_type, "@id": url + "#page", "url": url, "name": p["title"], "description": p["desc"], "inLanguage": "zh-CN",
              "keywords": p.get("kw", KEYWORDS), "about": [{"@type": "Thing", "name": n} for n in ["扑克", "德州扑克"] + p.get("about", [])],
              **({"abstract": p["define"]} if p.get("define") else {}),
              "speakable": {"@type": "SpeakableSpecification", "cssSelector": [".answer"]},
              "isPartOf": {"@id": SITE + "#site"},
              "publisher": {"@id": ORG_ID}, "author": {"@id": SITE + "about/#raz"}, "dateModified": today,
              "primaryImageOfPage": SITE + "og-image.jpg", **({"headline": p["h1"], "image": SITE + "og-image.jpg", "datePublished": "2026-12-13"} if page_type == "Article" else {})},
             crumbs_ld(trail)]
    if p.get("faqs"):
        graph.append(faq_ld(p["faqs"], url))
    graph += p.get("ld_extra", [])
    nav = (f'<a href="{rel}texas-holdem-rules/">扑克规则</a><a href="{rel}preflop-charts/">图表</a><a href="{rel}pot-odds-chart/">扑克数学</a>'
           f'<a href="{rel}learn-poker/">学习</a><a href="{rel}#train">训练器</a>')
    crumb_html = " &rsaquo; ".join(
        [f'<a href="{rel}">RangeLab</a>'] + [f'<a href="{rel}{u[len(SITE):]}">{E(n)}</a>' for n, u in p.get("trail", [])] + [E(p["crumb"])])
    faq_html = ""
    if p.get("faqs"):
        faq_html = '<section class="faq" id="faq"><h2>常见问题</h2>\n' + "".join(
            f"<h3>{E(q)}</h3>\n<p>{E(a)}</p>\n" for q, a in p["faqs"]) + "</section>\n"
    define_html = f'<strong>{p["define"]}</strong> ' if p.get("define") else ""
    cta_html = '<div class="cta">' + "".join(
        f'<a class="btn{" alt" if i else ""}" href="{h if h.startswith("http") else rel + h}">{E(l)}</a>' for i, (l, h) in enumerate(p["cta"])) + "</div>\n"
    foot_links = "".join(f'<li><a href="{rel}{s}/">{E(lbl)}</a></li>' for s, lbl, _ in PAGES if "/" not in s)
    css = FONT_CSS.replace("url(fonts/", "url(" + rel + "fonts/")
    return f"""<!doctype html>
<html lang="zh-CN" dir="ltr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>{E(p["title"])}</title>
<meta name="description" content="{E(p["desc"])}">
<link rel="canonical" href="{E(url)}">
<meta name="robots" content="index,follow,max-snippet:-1,max-image-preview:large">
<meta name="author" content="{E(AUTHOR_HE)}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="RangeLab">
<meta property="og:locale" content="zh_CN">
<meta property="og:title" content="{E(p["title"])}">
<meta property="og:description" content="{E(p["desc"])}">
<meta property="og:url" content="{E(url)}">
<meta property="og:image" content="{SITE}og-image.jpg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{E(p["title"])}">
<meta name="twitter:description" content="{E(p["desc"])}">
<meta name="twitter:image" content="{SITE}og-image.jpg">
<meta name="theme-color" content="#0f4a42">
<link rel="icon" href="{rel}icon-192.png">
<link rel="apple-touch-icon" href="{rel}icon-192.png">
<link rel="preload" href="{rel}fonts/barlow-400.woff2" as="font" type="font/woff2" crossorigin>
<script type="application/ld+json">
{ld_json({"@context": "https://schema.org", "@graph": graph})}
</script>
{THEME_JS}
{ANALYTICS}<style>
{css}{PAGE_CSS}</style>
</head>
<body>
<header class="bar"><a class="brand" href="{rel}">Range<i>Lab</i></a><nav aria-label="站点导航">{nav}</nav></header>
<main>
<p class="crumb">{crumb_html}</p>
<h1>{E(p["h1"])}</h1>
<p class="answer">{define_html}{p["answer"]}</p>
{cta_html}{p["body"]}
{faq_html}<h2>在免费训练器中练习</h2>
<p>RangeLab 是一个免费的扑克训练器：无注册、无广告，支持手机和离线使用。本页的每个数字都来自训练器判分所用的同一套数据。</p>
{cta_html}<p class="meta">作者：<a href="{rel}about/">{E(AUTHOR_HE)}</a> &middot; 更新于 <bdi dir="ltr">{today}</bdi> &middot; <a href="{rel}about/#method">数据来源与方法</a></p>
</main>
<footer class="foot"><nav aria-label="主题"><ul>{foot_links}<li><a href="{rel}videos/">视频课程</a></li></ul></nav>
<p>RangeLab 是一个免费开源的 6-max 无限制德州扑克训练器。<a href="{rel}">打开训练器</a> &middot; <a href="{E(CHANNEL)}">YouTube</a> &middot; <a href="{E(REPO)}">GitHub</a></p></footer>
</body>
</html>
"""


# ---------------------------------------------------------------- range grids
def legend(items):
    return '<ul class="legend">' + "".join(f'<li style="--k:{k}">{E(t)}</li>' for k, t in items) + "</ul>\n"


LEG_RFI = [("var(--raise)", "raise"), ("linear-gradient(135deg,var(--raise) 50%,var(--fold-cell) 50%)", "混合（raise 或 fold）"), ("var(--fold-cell)", "fold")]
LEG_SB = [("var(--raise)", "raise"), ("var(--call)", "limp（补 0.5bb）"), ("linear-gradient(135deg,var(--raise) 50%,var(--call) 50%)", "raise 或 limp"),
          ("linear-gradient(135deg,var(--call) 50%,var(--fold-cell) 50%)", "limp 或 fold"), ("var(--fold-cell)", "fold")]
LEG_VS = [("var(--raise)", "3-bet"), ("var(--call)", "call"), ("linear-gradient(135deg,var(--raise) 50%,var(--call) 50%)", "3-bet 或 call"),
          ("linear-gradient(135deg,var(--raise) 50%,var(--fold-cell) 50%)", "3-bet 或 fold"), ("linear-gradient(135deg,var(--call) 50%,var(--fold-cell) 50%)", "call 或 fold"), ("var(--fold-cell)", "fold")]


def cls_rfi(a):
    return {"R": "r", "L": "c", "F": ""}.get(a, {"RL": "rc", "RF": "m", "LF": "cf"}.get(a, "m"))


def cls_vs(a):
    return {"3": "r", "C": "c", "F": "", "3C": "rc", "3F": "m", "CF": "cf"}.get(a, "m")


def grid(D, cell, caption):
    """cell(key) -> (css class, tooltip)."""
    rows = []
    for row in D["grid"]:
        tds = []
        for k in row:
            c, tip = cell(k)
            tds.append(f'<td{" class=" + chr(34) + c + chr(34) if c else ""} title="{E(tip)}">{k}</td>')
        rows.append("<tr>" + "".join(tds) + "</tr>")
    return f'<table class="rg"><caption>{E(caption)}</caption><tbody>' + "\n".join(rows) + "</tbody></table>\n"


def rfi_grid(D, p):
    H = D["rfi"][p]["hands"]
    def cell(k):
        r, l, f = H[k]["f"]
        tip = f"{k}: raise {r}%" + (f", limp {l}%" if l else "") + f", fold {f}%"
        return cls_rfi(H[k]["a"]), tip
    return grid(D, cell, f"{p} open range（6-max，100bb，前面全 fold）")


def vs_grid(D, s):
    H = s["hands"]
    def cell(k):
        t, c, f = H[k]["f"]
        return cls_vs(H[k]["a"]), f"{k}: 3-bet {t}%, call {c}%, fold {f}%"
    return grid(D, cell, f"{s['hero']} vs {s['opener']} open：3-bet、call 或 fold")


def hand_list(keys):
    """Hand notation always reads left to right."""
    return '<bdi dir="ltr">' + ", ".join(keys) + "</bdi>" if keys else "无"


def order_keys(D, keys):
    flat = [k for row in D["grid"] for k in row]
    return sorted(keys, key=flat.index)


def table(head, rows, caption="", num_cols=()):
    h = "".join(f'<th scope="col"{" class=n" if i in num_cols else ""}>{c}</th>' for i, c in enumerate(head))
    b = "".join("<tr>" + "".join(
        (f'<th scope="row">{c}</th>' if i == 0 else f'<td{" class=n" if i in num_cols else ""}>{c}</td>') for i, c in enumerate(r)) + "</tr>\n" for r in rows)
    cap = f"<caption>{caption}</caption>" if caption else ""
    return f'<div class="tw"><table class="t">{cap}<thead><tr>{h}</tr></thead><tbody>\n{b}</tbody></table></div>\n'


def cards(items, rel):
    return '<ul class="cards">' + "".join(f'<li><a href="{rel}{h}"><b>{E(t)}</b><span>{E(d)}</span></a></li>' for h, t, d in items) + "</ul>\n"


# ---------------------------------------------------------------- the pages
def build_pages(D):
    M = D["meta"]
    rake = f'{M["rake_pct"]}% 抽水，封顶 {M["rake_cap"]}bb'
    src_line = (f'数据来源：RangeLab 运行的 GTOpen preflop 解（{M["players"]}-max，{M["stack"]}bb，open {M["open"][0]}bb，允许 limp，{rake}）。'
                f'Solver 使用频率 ≥ {D["preMix"]}% 的动作计为混合策略。')
    R = D["rfi"]
    op = {p: R[p]["pct"] for p in POS}
    sb_total = R["SB"]["pct"] + R["SB"]["limpPct"]
    pages = []

    def P(**kw):
        pages.append(kw)

    # ---- preflop charts hub
    rows = [[f'<a href="{p.lower()}/">{p}</a>', pct(op[p], 1), pct(R[p]["limpPct"], 1) if R[p]["limpPct"] else "0%",
             E(D["seatTip"][p])] for p in POS]
    body = "<h2>各位置 open range（6-max，100bb）</h2>\n" + table(
        ["位置", "open raise", "limp", "原因"], rows, "前面全 fold 时，solver 从 1,326 种起手牌组合中 open 的比例", (1, 2))
    body += f'<p>{E(src_line)} SB 是唯一会 limp 的位置：{pct(R["SB"]["pct"])} raise，{pct(R["SB"]["limpPct"])} limp，合计玩约 {pct(sb_total)} 的手牌。</p>\n'
    body += "<h2>如何阅读 preflop 图表</h2>\n<p>每张图表都是 13×13 的网格，包含全部 169 种起手牌。口袋对位于从 AA 到 22 的对角线上；同花（s）在右上三角，杂色（o）在左下三角。有颜色的格子表示会玩，灰色表示 fold。下图为 BTN 的图表；点击各位置可查看完整网格及混合手牌的精确百分比。</p>\n"
    body += rfi_grid(D, "BTN") + legend(LEG_RFI)
    for p in POS:
        H = R[p]["hands"]
        edge = order_keys(D, [k for k in H if 15 <= H[k]["f"][0] <= 85])[:12]
        body += f'<h2 id="{p.lower()}">{p} open range</h2>\n'
        body += f'<p>大约 open <b>{pct(op[p])}</b> 的手牌。边缘手牌（15–85% 频率 raise）：{hand_list(edge)}。<a href="{p.lower()}/">查看 {p} 完整图表及百分比</a>。</p>\n'
    body += '<p>更多：<a href="rake-vs-no-rake/">抽水如何改变 range</a> &middot; <a href="../hands/">常见起手牌怎么打</a> &middot; <a href="../about/#data">下载图表数据 (CSV/JSON)</a>。</p>\n'
    body += '<h2>Open 之后：面对 raise</h2>\n<p>本页图表仅适用于无人 open 时的首次加注。面对他人 open 请查看 <a href="../3-bet-chart/">各位置 3-bet 与 call 图表</a>；20bb 或更少请查看 <a href="../push-fold-chart/">push/fold 图表</a>。</p>\n'
    P(slug="preflop-charts", crumb="Preflop 图表", nav="Preflop 图表",
      title="Preflop 图表：各位置应该 open 哪些手牌（6-max）",
      desc=f"免费 6-max 100bb preflop solver 图表：UTG ({pct(op['UTG'])})、HJ、CO、BTN ({pct(op['BTN'])}) 与 SB 的 13×13 open 网格及精确频率。",
      h1="Preflop 图表：各位置 open range（6-max，100bb）",
      define="Preflop 图表是一张 169 手牌网格，展示从各个位置应该用哪些牌 open raise。",
      about=["preflop", "open range"], kw="preflop 图表, 起手牌表, open range, 6-max, 扑克位置",
      answer=(f"在 6-max 100bb 现金局中，越靠前的位置 open 越紧。solver 在 UTG open 约 {pct(op['UTG'])}，"
              f"HJ 约 {pct(op['HJ'])}，CO 约 {pct(op['CO'])}，BTN 约 {pct(op['BTN'])}。"
              f"SB 约 {pct(R['SB']['pct'])} raise、{pct(R['SB']['limpPct'])} limp，其他位置基本不 limp。"),
      body=body, cta=[("免费练习 preflop range", "#train"), ("打开互动图表", "#charts")],
      faqs=[("什么是 preflop 图表？", "Preflop 图表展示某个位置在特定场景下，169 种起手牌各自应该 raise、call 还是 fold。它以 13×13 网格呈现：对子在对角线上，同花在右上，杂色在左下。"),
            ("6-max 各位置应该 open 多少手牌？", f"根据 6-max 100bb solver 解：UTG 约 {pct(op['UTG'])}，HJ 约 {pct(op['HJ'])}，CO 约 {pct(op['CO'])}，BTN 约 {pct(op['BTN'])}；SB 约 {pct(R['SB']['pct'])} raise 加 {pct(R['SB']['limpPct'])} limp。"),
            ("这些图表是 GTO 吗？", f"它们来自 GTOpen solver 计算（6-max，100bb，open 2.5bb，{rake}）。它通过翻后胜率实现率估计而非逐 flop 求解，因此边缘混合频次为近似值，但整体 range 是 solver 输出而非人工手写。"),
            ("Preflop 应该 limp 吗？", f"仅在 SB。本解中其他位置基本不 limp；SB 因为身后只剩 BB 且已投入 0.5bb，约 {pct(R['SB']['limpPct'])} 的手牌选择 limp。"),
            ("如何记住 preflop 图表？", "建议一次专注一个位置，从 BTN 和 UTG 开始，重点练习每个 range 的边缘手牌直到形成直觉。RangeLab 的训练器会优先抽考边缘手牌。")],
      ld_extra=[])

    # ---- per-position subpages
    for p in POS:
        H = R[p]["hands"]
        pure = order_keys(D, [k for k in H if H[k]["f"][0] >= 99.5])
        mixed = order_keys(D, [k for k in H if k not in pure and H[k]["f"][2] < 99.5 and H[k]["f"][1] < 99.5])
        limps = order_keys(D, [k for k in H if H[k]["a"] == "L"])
        body = rfi_grid(D, p) + legend(LEG_SB if p == "SB" else LEG_RFI)
        body += f"<p>{E(src_line)}</p>\n"
        body += f"<h2>{p} 位 100% raise 的手牌</h2>\n<p>solver 总是 raise 的手牌：{hand_list(pure)}</p>\n"
        if limps:
            body += f"<h2>SB 位 limp 的手牌</h2>\n<p>{hand_list(limps)}</p>\n"
        if mixed:
            mrows = [[k, f'{H[k]["f"][0]}%'] + ([f'{H[k]["f"][1]}%'] if p == "SB" else []) + [f'{H[k]["f"][2]}%'] for k in mixed]
            body += f"<h2>混合手牌与高频率 raise 手牌</h2>\n<p>solver 会在多个动作间按比例分配以下手牌。RangeLab 将使用频率 ≥ {D['preMix']}% 的动作都判为正确。</p>\n"
            body += table(["手牌", "raise"] + (["limp"] if p == "SB" else []) + ["fold"], mrows, f"{p}：混合手牌与各动作频率", (1, 2, 3))
        defs = [s for s in D["vs"] if s["opener"] == p]
        if defs:
            drows = [[f'{s["hero"]}', pct(s["three"]), pct(s["call"]), pct(s["defend"])] for s in defs]
            body += f"<h2>当 {p} open 时：身后位置如何应对</h2>\n" + table(
                ["身后位置", "3-bet", "call", "总防守"], drows, f"面对 {p} open 时的应对比例", (1, 2, 3))
            body += '<p>完整面对 open 网格：<a href="../../3-bet-chart/">3-bet 图表</a>。</p>\n'
        others = " &middot; ".join(f'<a href="../{q.lower()}/">{q}</a>' for q in POS if q != p)
        body += f"<h2>其他位置</h2>\n<p>{others} &middot; <a href=\"../\">查看全部位置</a></p>\n"
        n_pure = len(pure)
        title = f"{p} open 哪些手牌？{p} preflop 图表"
        if p == "SB":
            ans = (f"在 6-max 100bb 中，前面全 fold 到 SB 时，solver 约 {pct(R['SB']['pct'])} raise、约 {pct(R['SB']['limpPct'])} limp，"
                   f"合计玩约 {pct(sb_total)} 的手牌。SB 是唯一会大量 limp 的位置，因为身后只剩 BB 且已投入 0.5bb。")
        else:
            ans = (f"在 6-max 100bb 中，前面全 fold 到 {p} 时，大约 open {pct(op[p])} 的手牌。"
                   f"其中 {n_pure} 类手牌总是 raise，{len(mixed)} 类为混合策略，其余 fold。{D['seatTip'][p]}")
        faqs = [(f"{p} 位应该 open 多少比例的手牌？", f"在 6-max 100bb 解中，约 {pct(op[p])}" + (f"，另加约 {pct(R['SB']['limpPct'])} limp。" if p == "SB" else "。")),
                (f"{p} 位可以 limp 吗？", "可以：SB 是 solver 唯一会大量 limp 的位置。" if p == "SB" else "不建议。solver 在该位置只用 raise 或 fold，limp 会让盲注便宜入池并放弃主动权。"),
                (f"{p} 位拿 A5s 要 raise 吗？", f"在 solver 解中 A5s：raise {H['A5s']['f'][0]}%" + (f"，limp {H['A5s']['f'][1]}%" if H['A5s']['f'][1] else "") + f"，fold {H['A5s']['f'][2]}%。")]
        P(slug="preflop-charts/" + p.lower(), crumb=p, nav=f"{p} 图表", trail=[("Preflop 图表", SITE + "preflop-charts/")],
          title=title,
          desc=f"{p} 位在 6-max 100bb 中的 solver open range：约 {pct(op[p])} 的手牌，含全部混合手牌与精确 raise/fold 频率。",
          h1=f"{p} preflop 图表：6-max open range", answer=ans, body=body, faqs=faqs,
          cta=[(f"免费练习 {p} open", "#train"), ("打开互动图表", "#charts")])

    # ---- 3-bet chart (facing an open)
    rows = [[f'<a href="#{s["id"].lower()}">{s["hero"]} vs {s["opener"]}</a>', pct(s["three"], 1), pct(s["call"], 1), pct(s["defend"], 1)] for s in D["vs"]]
    body = "<h2>各场景 3-bet、call 与防守比例</h2>\n" + table(
        ["你的位置 vs open 位置", "3-bet", "call", "总防守"], rows, "面对 2.5bb open 时的手牌占比", (1, 2, 3))
    body += f"<p>{E(src_line)} 3-bet 尺度：有利位置 3 倍 open，不利位置 4 倍 open。</p>\n"
    bvb = {s["id"]: s for s in D["vs"]}
    body += "<h2>为什么大多数位置 3-bet 或 fold，而 BB 大量 call</h2>\n<p>不在盲注位时，call 会把身后可能 squeeze 的玩家留在池里，因此 solver 大多选择 3-bet 或 fold。BB 已投入 1bb 且关闭行动，赔率好，因此面对 BTN open 会防守约 " + pct(bvb["BB_vs_BTN"]["defend"]) + " 的手牌。</p>\n"
    for s in D["vs"]:
        H = s["hands"]
        threes = order_keys(D, [k for k in H if H[k]["f"][0] >= 50])
        calls = order_keys(D, [k for k in H if H[k]["f"][1] >= 50])
        body += f'<h2 id="{s["id"].lower()}">{s["hero"]} vs {s["opener"]} open</h2>\n'
        body += f'<p>约 {pct(s["three"])} 做 3-bet，' + (f'约 {pct(s["call"])} 做 call' if s["call"] >= 1 else "几乎不 call") + f'，其余 fold。主要 3-bet：{hand_list(threes)}。' + (f"主要 call：{hand_list(calls)}。" if calls else "") + "</p>\n"
        body += f"<details><summary>展开 {s['hero']} vs {s['opener']} 网格</summary>\n" + vs_grid(D, s) + legend(LEG_VS) + "</details>\n"
    P(slug="3-bet-chart", crumb="3-bet 图表", nav="3-bet 图表",
      title="3-bet 图表：各位置面对 open 怎么打（6-max）",
      desc=f"免费 6-max 15 个场景的 3-bet 图表：面对 open 时何时 3-bet、call 或 fold。BB vs BTN 防守 {pct(bvb['BB_vs_BTN']['defend'])}。",
      h1="3-bet 图表：面对 open 何时 3-bet、call 或 fold",
      define="3-bet 是 preflop 有人 open 后的再加注；3-bet 图表展示各位置面对 open 的应对策略。",
      about=["3-bet"], kw="3-bet, 3-bet 图表, 面对 open, 3-bet range",
      answer=(f"在 6-max 面对 open 时，非盲注位大多 3-bet 或 fold：BTN 对 CO open 约 {pct(bvb['BTN_vs_CO']['three'])} 做 3-bet，几乎不 call。"
              f"BB 则不同：已投入 1bb 且关闭行动，面对 BTN open 约 {pct(bvb['BB_vs_BTN']['call'])} call，约 {pct(bvb['BB_vs_BTN']['three'])} 3-bet。"),
      body=body, cta=[("免费练习面对 raise", "#train"), ("打开互动图表", "#charts")],
      faqs=[("什么是 3-bet？", "3-bet 是 preflop 的第一次再加注：盲注算第 1 注，open 是第 2 注，再加注就是 3-bet。"),
            ("通常应该用多少手牌做 3-bet？", "取决于位置：在 6-max 100bb 解中，范围从约 " + pct(min(s["three"] for s in D["vs"])) + " 到 " + pct(max(s["three"] for s in D["vs"])) + "（BB vs SB 最高，面对早位 open 最低）。"),
            ("为什么 BB 会 call 这么多？", "BB 已投入 1bb 且关闭行动，身后无人能再加注。面对 2.5bb 的 BTN open 只需要约 27% 胜率就能回本。"),
            ("BTN 面对 CO open 应该多 call 吗？", f"很少。solver 在 BTN 对 CO open 只 call 约 {pct(bvb['BTN_vs_CO']['call'], 1)}，其余选择 3-bet（约 {pct(bvb['BTN_vs_CO']['three'])}）或 fold。")])

    # ---- pot odds chart
    B = D["betSizes"]
    frac_name = {0.25: "¼ 底池", 0.33: "⅓ 底池", 0.5: "½ 底池", 0.66: "⅔ 底池", 0.75: "¾ 底池", 1: "满池", 1.5: "1.5× 底池（超池）", 2: "2× 底池（超池）"}
    rows = []
    for b in B:
        f = b["exact"]
        rows.append([frac_name[b["f"]], f"{(1 + f) / f:.1f} : 1".replace(".0 :", " :"), f"{b['price']}%", f"{f / (1 + 2 * f) * 100:.1f}%", f"{1 / (1 + f) * 100:.0f}%"])
    body = "<h2>按押注比例查 pot odds</h2>\n" + table(
        ["下注尺度", "底池赔率", "所需胜率", "精确值", "最小防守频率 (MDF)"], rows,
        "call 所需胜率 = 下注 ÷ (底池 + 下注 + 你的 call)。MDF = 底池 ÷ (底池 + 下注)。", (1, 2, 3, 4))
    body += "<h2>如何计算 pot odds</h2>\n<ol><li>算出 call 后的总底池：原底池 + 对手下注 + 你的 call。</li><li>用你的 call 除以这个总底池。</li><li>如果真实胜率高于结果就 call，否则 fold。</li></ol>\n"
    body += "<p><b>例子：</b>底池 24bb，对手下注 16bb（2/3 底池）。call 后总底池 24 + 16 + 16 = 56bb，所需胜率 16 ÷ 56 = 29%。如果对手 all-in 且你是同花听牌（看两张牌约 35%），call 盈利。</p>\n"
    body += "<p><b>Preflop 例子：</b>BTN open 到 2.5bb，SB fold。当前底池 4bb，BB 再补 1.5bb。总底池 5.5bb，所需胜率 1.5 ÷ 5.5 = 27%。</p>\n"
    body += '<h2>pot odds 与 equity、outs、潜在赔率</h2>\n<p>pot odds 是“价格”，equity 是“赢率”。用 <a href="../poker-outs/">outs 表</a> 和 <a href="../rule-of-2-and-4/">4-2 法则</a> 可以快速把听牌换算成赢率。若击中后还能额外赢到筹码（潜在赔率 implied odds），可以略低于赔率线跟注。</p>\n'
    P(slug="pot-odds-chart", crumb="pot odds 表", nav="pot odds",
      title="pot odds 表：不同下注尺度需要多少胜率",
      desc="pot odds 对照表：从 ¼ 底池 (17%) 到满池 (33%) 的所需胜率、MDF、公式与例题。",
      h1="pot odds 表：call 所需胜率速查",
      define="pot odds（底池赔率）是 call 成本与底池大小的比例，决定了盈亏平衡所需的最低胜率。",
      about=["pot odds", "概率"], kw="pot odds, 底池赔率, 扑克概率, 所需胜率, MDF",
      answer=("pot odds 告诉你至少要赢多少次才不亏：你的 call ÷ call 后的总底池。"
              "面对 1/4 底池需要 17%，1/3 需要 20%，半池 25%，2/3 需要 29%，3/4 需要 30%，满池 33%。"),
      body=body, cta=[("免费练习 pot odds", "#math"), ("阅读 pot odds 课程", "#learn/pot-odds")],
      faqs=[("如何计算 pot odds？", "两步：先算所需胜率 = 你的 call ÷ call 后的总底池；再用 outs × 2（一张牌）或 × 4（两张牌）估算中牌率。若中牌率 > 所需胜率则 call 划算。"),
            ("pot odds 的公式是什么？", "对于 f 倍底池的下注，所需胜率 = f ÷ (1 + 2f)。例如半池下注 f = 0.5，0.5 ÷ 2 = 25%。"),
            ("同花听牌需要什么 pot odds？", "9 outs 下一张牌约 19%，看两张牌约 35%。单看一张牌时仅适合跟约 1/4 池；若对手 all-in 看两张牌，连满池也可以 call。"),
            ("pot odds 和潜在赔率有什么区别？", "pot odds 只计算当前池里的筹码；潜在赔率（implied odds）还会加上击中后预计能在后续街赢到的额外筹码。"),
            ("什么是 MDF？", "最小防守频率（Minimum Defense Frequency）= 底池 ÷ (底池 + 下注)。半池下注时约为 67%。")],
      ld_extra=[])

    # ---- outs
    rows = []
    for o in range(1, 21):
        ex = next((x["label"] for x in D["outs"] if x["outs"] == o), "")
        rows.append([str(o), E(ex) if ex else "", pct(turn_only(o), 1), pct(river_only(o), 1), pct(flop_to_river(o), 1),
                     f"{odds_against(turn_only(o)):.1f} : 1"])
    body = "<h2>outs 表：补牌数换算百分比</h2>\n" + table(
        ["outs", "常见听牌", "flop → turn", "turn → river", "flop → river（两张）", "赔率（单张）"], rows,
        "精确中牌率。单张：flop 除 47，turn 除 46；两张：1 − (47−outs)(46−outs) ÷ (47×46)。", (2, 3, 4, 5))
    body += "<h2>如何数 outs</h2>\n<p>outs 是能让你成最佳牌的剩余牌张，不要重复计算：</p>\n<ul>"
    for x in D["outs"]:
        body += f"<li>{E(x['label'])}：<b>{x['outs']}</b> outs</li>"
    body += "</ul>\n<p>同时要扣除可能让对手反超的“脏 outs”，比如会让牌面配对形成葫芦的同花牌。</p>\n"
    body += '<p>决策时把中牌率与 <a href="../pot-odds-chart/">pot odds 表</a> 对比，或用 <a href="../rule-of-2-and-4/">4-2 法则</a> 快速估算。</p>\n'
    body += (f'<h2 id="flush-draw">同花听牌应该 call 吗？</h2>\n<p>同花听牌 turn 中牌率 {pct(turn_only(9), 1)}，river 中牌率 {pct(river_only(9), 1)}。'
             f"如果对手 turn 还能下注，只看单张 {pct(turn_only(9), 1)}；对手 all-in 时看两张 {pct(flop_to_river(9), 1)}。</p>\n")
    frows = [[frac_name[b["f"]], f"{b['price']}%", "call" if turn_only(9) >= b["price"] else "fold（除非有潜在赔率）",
              "call" if flop_to_river(9) >= b["price"] else "fold"] for b in B]
    body += table(["下注尺度", "所需胜率", f"单张 ({pct(turn_only(9), 1)})", f"all-in 两张 ({pct(flop_to_river(9), 1)})"], frows,
                  "Flop 同花听牌：纯数学 call / fold", (1,))
    P(slug="poker-outs", crumb="outs 表", nav="outs 表",
      title="扑克 outs 表：flop、turn、river 中牌率",
      desc="1–20 张 outs 对照表：turn、river 与两张全看的精确中牌率、赔率以及常见听牌。",
      h1="扑克 outs 表：补牌数换算百分比",
      define="outs 是牌堆里能让你的手牌反超的剩余张数；outs 表把补牌数换算成精确百分比。",
      about=["outs"], kw="outs, 补牌表, 同花听牌, 顺子听牌, 扑克概率",
      answer=(f"剩一张牌时，中牌率 = outs ÷ 47（flop）或 ÷ 46（turn）。"
              f"同花听牌（9 outs）在 turn 中牌率 {pct(turn_only(9), 1)}，river {pct(river_only(9), 1)}，看两张 {pct(flop_to_river(9), 1)}；"
              f"两头顺听牌（8 outs）看两张约 {pct(flop_to_river(8), 1)}。"),
      body=body, cta=[("免费练习 outs", "#math"), ("阅读速算课程", "#learn/quick-math")],
      faqs=[("什么是 outs？", "剩余牌堆中能让你反超成最佳牌的牌张。常见：同花听牌 9 outs，两头顺 8 outs，卡顺 4 outs。"),
            ("同花听牌有多少 outs？", f"9 张：13 张同花色减去已见的 4 张。下一张约 {pct(turn_only(9), 1)}，看两张约 {pct(flop_to_river(9), 1)}。"),
            ("两头顺听牌有多少 outs？", f"8 张（例如 9-8-7-6 需要 T 或 5）。turn 约 {pct(turn_only(8), 1)}，看两张约 {pct(flop_to_river(8), 1)}。"),
            ("卡顺听牌有多少 outs？", f"4 张。单张约 {pct(turn_only(4), 1)}，看两张约 {pct(flop_to_river(4), 1)}。"),
            ("如何把 outs 换成百分比？", "精确：单张除以 47/46；快速估算：单张 × 2，两张 × 4（4-2 法则）。")])

    # ---- rule of 2 and 4
    rows = []
    for o in [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18]:
        rows.append([str(o), f"{2 * o}%", pct(turn_only(o), 1), f"{4 * o}%", pct(flop_to_river(o), 1), f"{4 * o - flop_to_river(o):+.1f}"])
    body = "<h2>4-2 法则 vs 精确概率</h2>\n" + table(
        ["outs", "×2 法则", "精确单张", "×4 法则", "精确两张", "×4 误差（百分点）"], rows,
        "单张：flop 到 turn（outs ÷ 47）。两张：保证看到 turn 和 river。", (1, 2, 3, 4, 5))
    body += "<h2>何时用 ×4，何时用 ×2</h2>\n<p>只有确定能看到两张牌（通常是对手 all-in）时才乘 4。若对手 turn 还能下注，就只能乘 2。</p>\n"
    body += "<h2>例子</h2>\n<ul><li><b>Flop 同花听牌面对半池：</b>需要 25%，单张 9 × 2 = 18%，纯按赔率 fold。</li><li><b>同上但对手 all-in：</b>看两张 9 × 4 = 36% &gt; 25%，call。</li><li><b>Turn 同花听牌面对 1/4 池：</b>需要 17%，9 × 2 = 18%（精确 " + pct(river_only(9), 1) + "），call。</li><li><b>卡顺面对 2/3 池：</b>4 × 2 = 8% vs 29%，fold。</li></ul>\n"
    body += f"<p>对于大听牌 ×4 会略微高估：15 outs 时给出 60%，精确值为 {pct(flop_to_river(15), 1)}。常见修正是在超过 8 outs 时减去 (outs − 8)。</p>\n"
    P(slug="rule-of-2-and-4", crumb="4-2 法则", nav="4-2 法则",
      title="扑克 4-2 法则：快速心算胜率与误差对照",
      desc="4-2 法则把 outs 快速换算成胜率：单张 ×2，两张 ×4。附 1–18 outs 精确误差对照表。",
      h1="扑克 4-2 法则：牌桌速算指南",
      define="4-2 法则是快速估算听牌中牌率的口诀：outs × 2（看一张牌）或 × 4（看两张牌）。",
      about=["4-2 法则", "outs"], kw="4-2 法则, 2-4 法则, 扑克心算, outs",
      answer=(f"剩一张牌用 outs × 2，确定看两张牌用 outs × 4。例如同花听牌（9 outs）约 18%（单张）/ 36%（两张），"
              f"精确值为 {pct(turn_only(9), 1)} 和 {pct(flop_to_river(9), 1)}。"),
      body=body, cta=[("免费练习 call 或 fold", "#math"), ("阅读速算课程", "#learn/quick-math")],
      faqs=[("什么是 4-2 法则？", "把 outs 快速换成百分比的口诀：单张 × 2，两张 × 4。"),
            ("4-2 法则准确吗？", f"8 outs 以内误差在 1 个百分点左右。大听牌会略高估：15 outs × 4 = 60%，精确值为 {pct(flop_to_river(15), 1)}。"),
            ("什么时候用 ×4？", "仅在确定能看到 turn 和 river（如对手 all-in）时使用，否则只用 ×2。"),
            ("叫 2-4 法则还是 4-2 法则？", "都是同一个口诀：flop 看两张 ×4，单张 ×2。")],
      ld_extra=[])

    # ---- hand rankings
    C = math.comb
    counts = [("皇家同花顺", "A♠ K♠ Q♠ J♠ T♠", "同花色的 A-K-Q-J-T", 4),
              ("同花顺", "9♥ 8♥ 7♥ 6♥ 5♥", "五张同花色且连续", 10 * 4 - 4),
              ("四条", "Q♣ Q♦ Q♥ Q♠ 7♦", "四张相同点数", 13 * 48),
              ("葫芦", "K♠ K♦ K♥ 4♣ 4♠", "三条加一对", 13 * C(4, 3) * 12 * C(4, 2)),
              ("同花", "A♦ J♦ 8♦ 5♦ 2♦", "五张同花色不连续", C(13, 5) * 4 - 40),
              ("顺子", "T♣ 9♦ 8♠ 7♥ 6♣", "五张连续不同花", 10 * 4 ** 5 - 40),
              ("三条", "7♠ 7♦ 7♥ K♣ 2♦", "三张相同点数", 13 * C(4, 3) * C(12, 2) * 16),
              ("两对", "J♠ J♦ 5♥ 5♣ A♦", "两组不同的对子", C(13, 2) * 36 * 44),
              ("一对", "9♠ 9♥ A♦ Q♣ 4♠", "两张相同点数", 13 * 6 * C(12, 3) * 64),
              ("高牌", "A♠ Q♦ 9♣ 6♥ 3♠", "以上皆非", (C(13, 5) - 10) * (4 ** 5 - 4))]
    total = C(52, 5)
    assert sum(c[3] for c in counts) == total
    rows = [[f"{i + 1}. {n}", f'<bdi dir="ltr">{E(ex)}</bdi>', E(d), f"{c:,}", f"{c / total * 100:.4f}%" if c / total < 0.01 else f"{c / total * 100:.2f}%"] for i, (n, ex, d, c) in enumerate(counts)]
    body = "<h2>扑克牌型大小对照表</h2>\n" + table(["牌型", "示例", "说明", "5 张组合数", "概率"], rows,
                                                         f"从最强到最弱（随机 5 张牌，共 {total:,} 种组合）。", (3, 4))
    body += "<h2>平局判定（比大小规则）</h2>\n<ul><li>花色不分大小：完全相同的两手牌平分底池。</li><li>同牌型比点数：如 K 高同花大于 Q 高同花。</li><li>同对子比 kicker（踢脚牌）：最大单张决定胜负。</li><li>德州扑克从 2 张底牌 + 5 张公共牌中选出最强 5 张。</li><li>A 既可作最大也可作最小：A-2-3-4-5 最小顺，T-J-Q-K-A 最大顺。</li></ul>\n"
    # preflop tiers from the solver's opening ranges
    tiers = {p: [] for p in ["UTG", "HJ", "CO", "BTN"]}
    rest = []
    for k in [k for row in D["grid"] for k in row]:
        for p in ["UTG", "HJ", "CO", "BTN"]:
            if R[p]["hands"][k]["f"][0] >= 50:
                tiers[p].append(k)
                break
        else:
            rest.append(k)
    trows = []
    for i, p in enumerate(["UTG", "HJ", "CO", "BTN"]):
        n = sum(D["combos"][k] for k in tiers[p])
        trows.append([f"第 {i + 1} 梯队：从 {p} 起 open", hand_list(tiers[p]), f"{n / 1326 * 100:.1f}%"])
    body += "<h2>Preflop 起手牌分级</h2>\n<p>按 6-max solver 最早 open 位置划分（≥ 50% 频率 raise）：能从 UTG open 的属于第一梯队，越靠后位置补充越弱的手牌。</p>\n"
    body += table(["梯队", "手牌", "占全部手牌比例"], trows, "基于 RangeLab 6-max 100bb preflop 解", (2,))
    body += f'<p>其余 {len(rest)} 类手牌在 BTN 也选择 fold（SB 会玩其中一部分）。详见 <a href="../preflop-charts/">Preflop 图表</a> 与 <a href="../texas-holdem-rules/">德州扑克规则</a>。</p>\n'
    P(slug="hand-rankings", crumb="牌型大小", nav="牌型大小",
      title="德州扑克牌型大小顺序表与概率",
      desc="德州扑克牌型排行：从皇家同花顺到高牌，附示例、组合数、概率与平局比大小规则。",
      h1="德州扑克牌型大小（从强到弱）",
      define="牌型大小决定摊牌时的胜负：皇家同花顺最强，高牌最弱。",
      about=["牌型大小", "起手牌"], kw="牌型大小, 德州扑克牌型, 同花顺, 葫芦, 同花, 顺子",
      answer=("从强到弱：皇家同花顺、同花顺、四条、葫芦、同花、顺子、三条、两对、一对、高牌。"
              "同花大于顺子，葫芦大于同花。花色永远不分大小，平局比较点数或 kicker。"),
      body=body, cta=[("免费学习基础课程", "#learn/basics"), ("测测胜率估算", "#math")],
      faqs=[("德州扑克牌型顺序是什么？", "从强到弱：皇家同花顺、同花顺、四条、葫芦、同花、顺子、三条、两对、一对、高牌。"),
            ("同花和顺子哪个大？", f"同花大于顺子。同花更稀有（{counts[4][3]:,} 种 vs 顺子 {counts[5][3]:,} 种）。"),
            ("葫芦和同花哪个大？", "葫芦（三条加一对）大于同花。"),
            ("三条和两对哪个大？", "三条大于两对。"),
            ("德州扑克最强起手牌是什么？", "口袋对 A（AA），在所有位置都是最强 open 牌。"),
            ("什么牌能赢四条？", "只有同花顺（含皇家同花顺）。"),
            ("花色影响牌型大小吗？", "不影响，德州扑克中四种花色完全平等。")])

    # ---- positions
    order_pre = ["UTG", "HJ", "CO", "BTN", "SB", "BB"]
    rows = []
    for i, p in enumerate(order_pre):
        post = ["SB", "BB", "UTG", "HJ", "CO", "BTN"].index(p) + 1
        opn = pct(op[p]) + (f" + {pct(R['SB']['limpPct'])} limp" if p == "SB" else "") if p in op else "—（防守位）"
        rows.append([p, str(i + 1), str(post), opn, E(D["seatTip"][p])])
    body = "<h2>6-max 牌桌的 6 个位置</h2>\n" + table(
        ["位置", "preflop 顺序", "flop 后顺序", "open 频率（solver）", "说明"], rows,
        "行动顺序与 open range（6-max，100bb）", (1, 2))
    body += "<h2>为什么位置如此重要</h2>\n<p>靠后行动意味着你能先看到对手怎么做再做决定，这在 flop 后每条街都是巨大优势。因此同一手牌在 BTN 可能是 raise，在 UTG 却是 fold。</p>\n"
    body += "<h2>9 人满员桌位置</h2>\n<p>满员桌在 HJ 之前多了三个早位：UTG、UTG+1、UTG+2。后面几个位置名称不变（HJ、CO、BTN、SB、BB）。RangeLab 的 6-max 图表等价于满员桌前三人 fold 后的局面。</p>\n"
    P(slug="poker-positions", crumb="位置", nav="位置",
      title="德州扑克位置详解：UTG、HJ、CO、BTN、SB、BB",
      desc=f"6-max 德州扑克位置说明：行动顺序、各位置优势以及 solver open 频率（{pct(op['UTG'])} 到 {pct(op['BTN'])}）。",
      h1="德州扑克位置详解（6-max）",
      define="位置是指你相对 BTN（庄位）的座位顺序，决定了每轮何时行动——越靠后信息越多。",
      about=["位置", "BTN"], kw="扑克位置, UTG, HJ, CO, BTN, SB, BB, 6-max",
      answer=(f"6-max 按 preflop 行动顺序为：UTG、HJ、CO、BTN、SB、BB。"
              f"Flop 后盲注位先行动、BTN 最后行动，因此 BTN 是最佳位置（solver open {pct(op['BTN'])}，而 UTG 仅 {pct(op['UTG'])}）。"),
      body=body, cta=[("免费练习各位置 open", "#train"), ("阅读位置课程", "#learn/position")],
      faqs=[("什么是 BTN？", "BTN（Button，庄位）每手牌顺时针移动一位，在 flop 后每条街最后行动，是全桌最佳位置。"),
            ("什么是 SB 和 BB？", "SB（0.5bb）和 BB（1bb）是发牌前强制投入的盲注，位于 BTN 左侧，flop 后最先行动。"),
            ("哪个位置最好？", f"BTN。因为 flop 后全程最后行动，可以 open 最宽的 range（约 {pct(op['BTN'])}）。"),
            ("什么是 UTG？", "UTG（枪口位）是 preflop 第一个行动的位置，身后还有 5 名玩家，因此只玩最紧的 range。"),
            ("HJ 和 CO 在哪里？", "CO 在 BTN 前一位，HJ 在 CO 前一位。"),
            ("Flop 后谁先行动？", "SB（或仍在底池中最靠 BTN 左侧的玩家）最先行动，BTN 最后行动。")])

    # ---- Texas Hold'em rules
    rank_rows = [[f"{i + 1}. {n}", f'<bdi dir="ltr">{E(ex)}</bdi>', E(d)] for i, (n, ex, d, _) in enumerate(counts)]
    body = "<h2>游戏准备</h2>\n<p>使用不含大小王的 52 张扑克牌和筹码，通常 2–10 人游玩（6-max 最多 6 人）。最常见的<b>无限注（No-Limit）</b>规则允许随时下注至全部筹码（all-in）。</p>\n"
    body += "<h2>BTN 与盲注</h2>\n<p>每手牌由 <b>BTN</b> 标记庄家位置，顺时针轮转。左侧两名玩家强制下<b>盲注</b>形成初始底池。</p>\n"
    body += table(["位置", "发牌前操作", "行动特点"], [
        ["BTN", "不放盲注，庄家位", "flop 后最后行动"],
        ["SB", "强制投入 0.5bb", "flop 后最先行动"],
        ["BB", "强制投入 1bb", "preflop 最后行动"]], "每手牌的 BTN 与盲注")
    body += '<p>座位顺序决定策略，详见 <a href="../poker-positions/">扑克位置详解</a>。</p>\n'
    body += "<h2>发牌与四条街</h2>\n<p>每名玩家发 2 张暗牌（底牌），随后分三次发出 5 张公共牌（board）。</p>\n"
    body += table(["街", "发出公共牌", "谁先行动"], [
        ["1. Preflop", "无公共牌", "UTG（BB 左侧）先动，BB 最后动"],
        ["2. Flop", "3 张公共牌", "BTN 左侧仍在池中的第一位"],
        ["3. Turn", "第 4 张公共牌", "同上"],
        ["4. River", "第 5 张公共牌", "同上"]], "德州扑克四轮下注")
    body += "<h2>你的可选动作</h2>\n" + table(["动作", "说明", "何时可用"], [
        ["fold", "弃牌，放弃底池", "随时"],
        ["check", "过牌，不下注", "本轮无人下注时"],
        ["bet", "率先下注", "本轮无人下注时"],
        ["call", "跟注，匹配当前下注", "本轮已有人下注时"],
        ["raise", "加注，投入更多筹码", "本轮已有人下注时"],
        ["all-in", "全下全部筹码", "随时"]], "六种基本动作")
    body += "<h2>摊牌（Showdown）</h2>\n<p>若 river 下注结束后仍有两名及以上玩家，则亮牌比大小。每人从“2 张底牌 + 5 张公共牌”中选出最强 5 张组合，牌力最大者赢下底池，相同则平分。</p>\n"
    body += "<h2>牌型大小（从强到弱）</h2>\n" + table(["牌型", "示例", "说明"], rank_rows, "完整概率与平局规则见牌型大小页")
    body += '<p>查看完整概率与平局规则：<a href="../hand-rankings/">德州扑克牌型大小</a>。</p>\n'
    body += '<h2>下一步学什么</h2>\n<ul><li><a href="../learn-poker/">新手学习路线</a></li><li><a href="../poker-positions/">位置详解</a></li><li><a href="../hand-rankings/">牌型大小</a></li><li><a href="../glossary/">术语表</a></li><li><a href="../preflop-charts/">Preflop 图表</a></li></ul>\n'
    steps = [("下盲注", "SB 下 0.5bb，BB 下 1bb，BTN 标记庄位。"),
             ("发底牌", "每人发两张暗牌，开始 preflop 下注。"),
             ("Flop", "发出 3 张公共牌并下注。"),
             ("Turn", "发出第 4 张公共牌并下注。"),
             ("River", "发出第 5 张公共牌并下注。"),
             ("摊牌", "剩余玩家亮牌，最强 5 张组合赢下底池。")]
    howto = {"@type": "HowTo", "name": "如何玩一手德州扑克", "inLanguage": "zh-CN", "step": [
        {"@type": "HowToStep", "position": i + 1, "name": n, "text": t} for i, (n, t) in enumerate(steps)]}
    P(slug="texas-holdem-rules", crumb="德州扑克规则", nav="扑克规则", trail=[("学习扑克", SITE + "learn-poker/")],
      title="德州扑克规则：新手完整入门指南",
      desc="德州扑克规则中文讲解：盲注、发牌、四条街下注、fold/call/raise、摊牌与牌型大小。",
      h1="德州扑克规则：新手一步步学会怎么玩",
      define="德州扑克是最流行的扑克玩法：每人 2 张暗牌、桌面上 5 张公共牌，组成最强 5 张牌者胜。",
      about=["扑克规则", "德州扑克"], kw="德州扑克规则, 扑克规则, 怎么玩德州扑克, 新手入门",
      answer=("一手德州扑克分为四轮下注：preflop、flop（3 张公共牌）、turn（第 4 张）和 river（第 5 张）。"
              "每轮可选择 fold、check、call、bet 或 raise。摊牌时从 7 张牌中选最强 5 张赢下底池。"),
      body=body, cta=[("免费练习德州扑克", "#train"), ("从基础课程开始", "#learn/basics")], ld_extra=[howto],
      faqs=[("德州扑克怎么玩？", "每人发 2 张暗牌，依次发出 3+1+1 张公共牌，每阶段进行一轮下注。最后剩余玩家用最强 5 张组合比大小。"),
            ("每人发几张牌？", "每人 2 张暗牌，外加桌面 5 张共享公共牌。"),
            ("什么是盲注？", "发牌前强制下的赌注：SB 0.5bb，BB 1bb，用来形成初始底池。"),
            ("call 和 raise 有什么区别？", "call 是跟上当前下注额；raise 是进一步提高下注额，其他人必须重新决策。"),
            ("牌型大小怎么排？", "皇家同花顺 > 同花顺 > 四条 > 葫芦 > 同花 > 顺子 > 三条 > 两对 > 一对 > 高牌。"),
            ("什么是无限注（No-Limit）？", "可以随时下注任意金额直至全部筹码（all-in），没有单轮上限。")])

    # ---- push/fold hub + per-stack pages
    N = D["nash"]
    rows = [[f'<a href="{st}bb/">{st}bb</a>', pct(N[str(st)]["push"]["pct"], 1), pct(N[str(st)]["call"]["pct"], 1)] for st in D["stacks"]]
    body = "<h2>各筹码深度 push/fold 范围</h2>\n" + table(["有效筹码", "SB all-in", "BB call"], rows,
                                                             "单挑 Nash 均衡（SB vs BB，无 ante）的手牌占比", (1, 2))
    body += "<p>计算方法：枚举每对起手牌的精确 all-in 胜率，通过 fictitious play 求解至任何一方无法通过单手调整获利。EV 距 0 不足 0.08bb 的边缘牌在训练器中两个动作均判正确。</p>\n"
    body += "<h2>适用范围说明</h2>\n<p>图表精确对应“SB vs BB、前面全 fold、无 ante”场景。有 ante 会让双方更宽，多人未弃牌会更紧，锦标赛 ICM 压力也会让策略更紧。</p>\n"
    body += "<h2>按筹码查看</h2>\n<p>" + " &middot; ".join(f'<a href="{st}bb/">{st}bb push/fold 图表</a>' for st in D["stacks"]) + "</p>\n"
    P(slug="push-fold-chart", crumb="push/fold 图表", nav="push/fold",
      title="push/fold 图表：5–20bb 精确 Nash 均衡范围",
      desc=f"单挑 Nash push/fold 图表：10bb SB 推 {pct(N['10']['push']['pct'])}，BB 跟 {pct(N['10']['call']['pct'])}。涵盖 5/8/10/12/15/20bb。",
      h1="push/fold 图表（短筹码 Nash 均衡）",
      define="push/fold 是约 20bb 或更少短筹码下的策略：每手牌直接 all-in 或 fold。",
      about=["all-in", "短筹码"], kw="push/fold, 短筹码, all-in 表, Nash 均衡, 扑克图表",
      answer=(f"筹码很短时，SB 面对全 fold 的最佳选择通常是 all-in 或 fold。精确单挑 Nash 解（无 ante）中，"
              f"10bb SB 推 {pct(N['10']['push']['pct'])}，20bb 推 {pct(N['20']['push']['pct'])}；"
              f"BB 分别 call {pct(N['10']['call']['pct'])} 和 {pct(N['20']['call']['pct'])}。"),
      body=body, cta=[("免费练习 push/fold", "#train"), ("阅读短筹码课程", "#learn/push-fold")],
      faqs=[("什么是 push/fold 图表？", "展示短筹码时用哪些牌直接 all-in（push）或 fold，以及面对 all-in 时用哪些牌 call 的参考表。"),
            ("什么时候用 push/fold？", "通常在 15bb 或更少时（20bb 以内也常适用）。常规加注已套池大半，all-in 可以最大化施压并避免翻后被诈唬。"),
            ("为什么 BB 的 call range 比 SB push 紧？", "push 方有机会让对手弃牌直接收盲；call 方没有弃牌率，必须承担全下摊牌风险。"),
            ("适合锦标赛吗？", "这是精确的 chip-EV 单挑盲注战解。若有 ante 或 ICM 奖金压力，需在此基础上适当调整。")])
    for st in D["stacks"]:
        s = str(st)
        def pf_cell(role):
            def cell(k):
                ev = N[s][role]["ev"][k]
                c = ("r" if role == "push" else "c") if ev >= 0.08 else "" if ev <= -0.08 else ("m" if role == "push" else "cf")
                return c, f"{k}: {'all-in' if role == 'push' else 'call'} EV {ev:+.2f}bb (vs fold)"
            return cell
        edge = {role: order_keys(D, [k for k, v in N[s][role]["ev"].items() if abs(v) < 0.08]) for role in ("push", "call")}
        body = f"<h2>SB：在 {st}bb all-in 或 fold</h2>\n" + grid(D, pf_cell("push"), f"{st}bb SB push range（前面全 fold）")
        body += legend([("var(--raise)", "all-in"), ("linear-gradient(135deg,var(--raise) 50%,var(--fold-cell) 50%)", "边缘（±0.08bb）"), ("var(--fold-cell)", "fold")])
        body += f"<p>推约 <b>{pct(N[s]['push']['pct'], 1)}</b> 的手牌。临界手牌：{hand_list(edge['push'])}。</p>\n"
        body += f"<h2>BB：面对 {st}bb all-in call 或 fold</h2>\n" + grid(D, pf_cell("call"), f"{st}bb BB call range（vs SB all-in）")
        body += legend([("var(--call)", "call"), ("linear-gradient(135deg,var(--call) 50%,var(--fold-cell) 50%)", "边缘（±0.08bb）"), ("var(--fold-cell)", "fold")])
        body += f"<p>跟注约 <b>{pct(N[s]['call']['pct'], 1)}</b> 的手牌。临界手牌：{hand_list(edge['call'])}。</p>\n"
        body += "<h2>其他筹码深度</h2>\n<p>" + " &middot; ".join(f'<a href="../{x}bb/">{x}bb</a>' for x in D["stacks"] if x != st) + ' &middot; <a href="../">全部深度</a></p>\n'
        ev = N[s]
        P(slug=f"push-fold-chart/{st}bb", crumb=f"{st}bb", nav=f"{st}bb push/fold", trail=[("push/fold 图表", SITE + "push-fold-chart/")],
          title=f"{st}bb push/fold 图表：Nash 均衡范围",
          desc=f"{st}bb 单挑 Nash push/fold 图表：SB 推 {pct(ev['push']['pct'], 1)}，BB 跟 {pct(ev['call']['pct'], 1)}，附每手牌 EV。",
          h1=f"{st}bb push/fold 图表（SB vs BB）",
          answer=(f"有效筹码 {st}bb、前面全 fold 到 SB 时，Nash 均衡建议推约 {pct(ev['push']['pct'], 1)} 的手牌，"
                  f"BB 用约 {pct(ev['call']['pct'], 1)} 跟注。这是精确的 chip-EV 解（无 ante）。"),
          body=body, cta=[("免费练习 push/fold", "#train"), ("打开互动图表", "#charts")],
          faqs=[(f"{st}bb SB 推哪些牌？", f"网格中 EV 为正的 {pct(ev['push']['pct'], 1)} 手牌；双色边缘牌 EV 距 0 不足 0.08bb。"),
                (f"{st}bb BB 跟哪些牌？", f"网格中约 {pct(ev['call']['pct'], 1)} 的绿色手牌，因为跟注方无法不摊牌直接赢盲注。")])

    # ---- glossary
    G = D["glossary"]
    gid = lambda t: "g-" + (re.sub(r"[^a-z0-9֐-׿]+", "-", t.lower()).strip("-") or hashlib.sha1(t.encode("utf-8")).hexdigest()[:8])
    body, terms, cur, gdef = "", [], None, {}
    for row in G:
        t, d = row[0], row[1]
        key = row[2] if len(row) > 2 and row[2] else t
        if d is None:
            if cur is not None:
                body += "</dl>\n"
            body += f"<h2>{E(t)}</h2>\n<dl class=\"gl\">\n"
            cur = t
            continue
        plain_d = re.sub(r"<[^>]+>", "", d)
        body += f'<dt id="{gid(key)}">{E(t)}<a href="#{gid(key)}" aria-label="链接到 {E(t)}">#</a></dt><dd>{d}</dd>\n'
        terms.append({"@type": "DefinedTerm", "@id": SITE + "glossary/#" + gid(key), "name": t, "termCode": key, "alternateName": [key] if key != t else [],
                      "description": plain_d, "inLanguage": "zh-CN", "url": SITE + "glossary/#" + gid(key), "inDefinedTermSet": SITE + "glossary/#terms"})
        gdef[key] = (t, plain_d)
    body += "</dl>\n"
    n_terms = len(terms)
    GLOSS_FAQ = [("limp", "limp"), ("blind", "盲注"), ("BB", "BB"), ("flop", "flop"), ("turn", "turn"), ("river", "river"), ("raise", "raise"), ("check", "check"),
                 ("all-in", "all-in"), ("bluff", "诈唬"), ("donk bet", "donk bet"), ("tilt", "上头 (tilt)"), ("flush", "同花"), ("straight", "顺子"),
                 ("four of a kind", "四条"), ("bb", "bb"), ("GTO", "GTO"), ("c-bet", "c-bet")]
    P(slug="glossary", crumb="术语表", nav="术语表",
      title="德州扑克术语表：新手必懂词汇速查",
      desc=f"收录 {n_terms} 个常用德州扑克术语：UTG、BTN、SB、BB、open、3-bet、c-bet、limp、pot odds、outs、GTO、EV 等简洁解释。",
      h1="德州扑克术语表",
      define="德州扑克常用术语速查：每个词汇用一句话清晰解释，保留通用英文缩写。",
      about=["扑克术语"], kw="扑克术语, 德州扑克词汇, bb, btn, open, 3-bet, c-bet, GTO, EV",
      answer=(f"本术语表涵盖新手最先遇到的 {n_terms} 个概念：位置（UTG/HJ/CO/BTN/SB/BB）、动作（open/limp/call/fold/check/raise/all-in）、"
              "四条街（preflop/flop/turn/river）、牌型与数学计算（pot odds/outs/equity）。"),
      body=body, cta=[("打开训练器", "#train"), ("开始第一节课", "#learn/basics")],
      faqs=[(f"什么是 {lbl}？", gdef[k][1]) for k, lbl in GLOSS_FAQ if k in gdef],
      ld_extra=[{"@type": "DefinedTermSet", "@id": SITE + "glossary/#terms", "name": "RangeLab 扑克术语表", "hasDefinedTerm": terms}])

    # ---- quiz
    def rfi_q(p, k):
        r, l, f = R[p]["hands"][k]["f"]
        a = "raise" if r >= 50 else "limp" if l >= 50 else "fold"
        return (f"你{SEAT_WHERE[p]}，前面全 fold，有效筹码 100bb，持有 {k}。raise 还是 fold？",
                ["raise", "fold"] + (["limp"] if p == "SB" else []), a, f"solver 在 {p} 位对 {k}：raise {r}%" + (f"，limp {l}%" if l else "") + f"，fold {f}%。")
    def vs_q(sid, k):
        s = next(x for x in D["vs"] if x["id"] == sid)
        t, c, f = s["hands"][k]["f"]
        best = max([("3-bet", t), ("call", c), ("fold", f)], key=lambda x: x[1])[0]
        return (f"{OPENER[s['opener']]} open 到 2.5bb，你在 {s['hero']} 持有 {k}。3-bet、call 还是 fold？",
                ["3-bet", "call", "fold"], best, f"solver：3-bet {t}%，call {c}%，fold {f}%。")
    def pf_q(st, role, k):
        ev = N[str(st)][role]["ev"][k]
        act = "all-in" if role == "push" else "call"
        q = (f"你持有 {st}bb，在 SB 面对全 fold，手牌 {k}。all-in 还是 fold？" if role == "push"
             else f"有效筹码 {st}bb，SB all-in，你在 BB 持有 {k}。call 还是 fold？")
        return (q, [act, "fold"], act if ev > 0 else "fold", f"Nash {act} EV（相对 fold）：{ev:+.2f}bb。")
    qs = []
    for b, opts in [(B[2], ["17%", "25%", "33%", "50%"]), (B[5], ["25%", "33%", "40%", "50%"]), (B[3], ["20%", "25%", "29%", "40%"])]:
        qs.append((f"对手下注 {b['label']}，call 至少需要多少胜率？", opts, f"{b['price']}%",
                   f"下注 ÷ (底池 + 下注 + call) = {b['exact']:.2f} ÷ {1 + 2 * b['exact']:.2f} = {b['price']}%。"))
    qs.append(("Flop 同花听牌，对手 all-in。到 river 中牌概率大约是多少？", ["19%", "26%", "35%", "45%"],
               "35%", f"精确值：{pct(flop_to_river(9), 1)}。4-2 法则：9 × 4 = 36%。"))
    qs.append(("Turn 两头顺听牌，river 中牌概率大约是多少？", ["9%", "17%", "24%", "32%"],
               "17%", f"精确值：8 ÷ 46 = {pct(river_only(8), 1)}。4-2 法则：8 × 2 = 16%。"))
    qs.append(("Flop 卡顺听牌面对 2/3 底池下注（非 all-in），纯按数学应该 call 还是 fold？", ["call", "fold"],
               "fold", f"需要 29%；卡顺下一张牌仅 4 × 2 = 8%（精确 {pct(turn_only(4), 1)}）。"))
    for p, k in [("UTG", "A5s"), ("BTN", "K8o"), ("CO", "22"), ("HJ", "QJo")]:
        qs.append(rfi_q(p, k))
    for sid, k in [("BB_vs_BTN", "A2o"), ("BB_vs_BTN", "J4s"), ("BTN_vs_CO", "AQo")]:
        qs.append(vs_q(sid, k))
    for st, role, k in [(10, "push", "K7o"), (10, "call", "A7o")]:
        qs.append(pf_q(st, role, k))
    assert len(qs) == 15, len(qs)
    body = "<p>15 道新手测验题，涵盖 pot odds、outs 和 preflop range。先选择答案，再展开查看解析。</p>\n"
    for i, (q, opts, a, why) in enumerate(qs):
        body += f'<div class="q"><h3>{i + 1}. {E(q)}</h3><ol type="A">' + "".join(f"<li>{E(o)}</li>" for o in opts) + f"</ol><details><summary>显示答案</summary><p><b>{E(a)}。</b>{E(why)}</p></details></div>\n"
    body += '<p>还想练更多？训练器提供无限题目：<a href="../#math">pot odds 与 outs</a>、<a href="../#train">preflop 与 push/fold 练习</a>。</p>\n'
    quiz_ld = {"@type": "Quiz", "name": "新手免费扑克测验", "about": {"@type": "Thing", "name": "扑克策略：pot odds、outs、preflop range"},
               "educationalLevel": "新手", "hasPart": [{"@type": "Question", "name": q, "eduQuestionType": "单选题",
                                                              "suggestedAnswer": [{"@type": "Answer", "text": o} for o in opts if o != a],
                                                              "acceptedAnswer": {"@type": "Answer", "text": f"{a}。{why}"}} for q, opts, a, why in qs]}
    P(slug="poker-quiz", crumb="扑克测验", nav="扑克测验",
      title="新手扑克测验：15 道附解析题目",
      desc="免费扑克测验：涵盖 pot odds、outs、4-2 法则、preflop range 与 push/fold，每题附精确答案与 solver 数据。",
      h1="新手扑克测验：15 道题检验基础",
      define="通过 15 道精选题目快速测试你对 pot odds、outs 和 preflop range 的掌握程度。",
      about=["扑克测验"], kw="扑克测验, 扑克练习, pot odds, outs, preflop",
      answer=("用 15 道免费题目自测基础：不同下注尺度的所需胜率、听牌中牌率、各位置 open range、3-bet 防守以及短筹码 push/fold。"
              "全部答案均经精确公式或 solver 数据验证。"),
      body=body, cta=[("打开无限测验", "#math"), ("练习 preflop 场景", "#train")], kind="WebPage",
      faqs=[("测验免费吗？", "完全免费，无注册、无广告。"),
            ("答案依据是什么？", "数学题采用精确概率公式；preflop 题来自 6-max 100bb GTOpen 解；push/fold 题来自精确单挑 Nash 解。")],
      ld_extra=[quiz_ld])

    # ---- more pages: static lessons, hands, rake, BB defense, c-bets, odds, data files (build_seo_more.py)
    import build_seo_more as MORE
    static_lessons, data_list = MORE.more_pages(D, P)

    # ---- learn poker hub
    vids = []
    vdir = os.path.join(here, "videos")
    for slug in sorted(os.listdir(vdir)) if os.path.isdir(vdir) else []:
        f = os.path.join(vdir, slug, "index.html")
        if os.path.isfile(f):
            m = re.search(r"<title>([^<]*)</title>", open(f, encoding="utf-8").read())
            vids.append((slug, html.unescape(m.group(1)).replace(" | RangeLab", "") if m else slug))
    lessons = [l for l in D["lessons"] if l["hasBody"]]
    body = "<h2>新手学习路线（一步步来）</h2>\n<ol><li><b>规则与术语：</b><a href=\"../texas-holdem-rules/\">德州扑克规则</a>、<a href=\"../hand-rankings/\">牌型大小</a>、<a href=\"../poker-positions/\">位置详解</a>和<a href=\"../glossary/\">术语表</a>。</li>"
    body += "<li><b>Preflop：</b>学习<a href=\"../preflop-charts/\">各位置 open range</a>，以及<a href=\"../3-bet-chart/\">面对 raise 怎么办</a>。</li>"
    body += "<li><b>扑克数学：</b><a href=\"../pot-odds-chart/\">pot odds</a>、<a href=\"../poker-outs/\">outs</a> 和 <a href=\"../rule-of-2-and-4/\">4-2 法则</a>。</li>"
    body += "<li><b>短筹码：</b><a href=\"../push-fold-chart/\">push/fold 图表</a>。</li><li><b>自我检验：</b>完成<a href=\"../poker-quiz/\">扑克测验</a>，然后去训练器实战。</li></ol>\n"
    body += ("<h2>给新手的核心建议</h2>\n<ul><li><b>重视位置：</b>在 BTN 多玩，在 UTG 紧玩。</li>"
             "<li><b>少 limp：</b>除了 SB 之外，优先 raise 或 fold。</li>"
             "<li><b>学会弃牌：</b>大多数起手牌都不值得玩，尤其是早位。</li>"
             "<li><b>先算赔率再 call：</b>把中牌率与 <a href=\"../pot-odds-chart/\">pot odds</a> 对比。</li>"
             "<li><b>多动手练习：</b>互动练习远胜于单纯阅读。</li></ul>\n")
    body += f"<h2>全部 {len(lessons)} 节课程</h2>\n<p>每节课都配有 solver 例手、经验法则和随堂检测题。</p>\n"
    have = {l["id"] for l in static_lessons}
    body += cards([((f"learn/{l['id']}/" if l["id"] in have else f"#learn/{l['id']}"), l["title"], l["blurb"]) for l in lessons], "../")
    body += "<h2>更多图表与指南</h2>\n" + cards([("hands/", "起手牌", "AA、AK、JJ、76s 等常见起手牌的各位置打法。"), ("bb-defense-chart/", "BB 防守", "面对各位置 open 应该防守多宽。"),
                                                  ("c-bet-chart/", "c-bet 图表", "基于 1,755 个已求解 flop 的 c-bet 频率表。"), ("poker-odds-chart/", "扑克概率表", "翻前对局胜率与 flop 击中率。"),
                                                  ("preflop-charts/rake-vs-no-rake/", "抽水 vs 无抽水", "抽水如何改变 preflop range。")], "../")
    if vids:
        body += "<h2>视频课程</h2>\n" + cards([(f"videos/{s}/", t, "短视频、关键数据与文字稿") for s, t in vids], "../")
    body += "<h2>指南目录</h2>\n" + cards([(q["slug"] + "/", q["nav"], q["desc"]) for q in pages if "/" not in q["slug"]] + [("about/", "关于 RangeLab", "项目介绍与数据来源。")], "../")
    P(slug="learn-poker", crumb="学习扑克", nav="学习扑克",
      title="扑克新手入门：免费学习德州扑克",
      desc=f"免费德州扑克新手教程：共 {len(lessons)} 节简短课程、图表、测验与互动训练，无需注册。",
      h1="扑克新手入门：免费学习德州扑克",
      define="扑克是一种比拼牌力或逼迫对手弃牌的纸牌游戏，德州扑克是最流行的玩法。",
      about=["扑克课程", "学习扑克"], kw="学习扑克, 扑克新手, 德州扑克教学, 免费扑克课程",
      answer=(f"新手学扑克建议按顺序来：先掌握牌型大小与位置，再学各位置 open range，最后掌握 pot odds 和 outs。"
              f"RangeLab 提供 {len(lessons)} 节免费互动短课和基于 solver 数据的练习。"),
      body=body, cta=[("开始第一节课", "#learn/basics"), ("打开训练器", "#train")],
      faqs=[("新手怎么开始学德州扑克？", "先看德州扑克规则和牌型大小，再了解 6-max 位置优势，最后开始练习 preflop range。"),
            ("如何快速提高？", "多练关键决策而不是只看文章：用训练器反复练边缘手牌、3-bet 防守和 pot odds。"),
            ("课程完全免费吗？", f"完全免费。共 {len(lessons)} 节短课、图表、测验与互动训练，无广告、无强制注册、无真钱。"),
            ("不花真钱也能学扑克吗？", "当然。RangeLab 没有任何真钱成分，直接对照 solver 答案练习决策即可。")])

    pre_desc = (
        f"使用 GTOpen（Apache-2.0）求解：{M['players']}-max，{M['stack']}bb 筹码，open {M['open'][0]}bb，3-bet 有利位置 3 倍、不利位置 4 倍，4-bet 2.3 倍，允许 limp，{rake}。迭代 {M['iterations']} 轮，残差 {M['gap']:.4f}bb。使用频率 ≥ {D['preMix']}% 的动作视为合理混合。"
        if M.get('gap') is not None
        else f"来源：{E(M['source'])}（{M['players']}-max，{M['stack']}bb 筹码，open {M['open'][0]}bb / SB 3bb，3-bet 有利位置 3 倍、不利位置 5 倍，4-bet 有利位置 2 倍、不利位置 2.5 倍，{rake}）。使用频率 ≥ {D['preMix']}% 的动作视为合理混合。"
    )
    # ---- about
    body = f"""<h2>关于 RangeLab</h2>
<p>RangeLab 是 {E(AUTHOR_HE)} 开发的免费开源兴趣项目（MIT 协议），帮助新手通过真实的 solver 数据学习无限注德州扑克。无广告、无强制账号、无真钱。源码和数据开放于 <a href="{REPO}">GitHub</a>，视频课程位于 <a href="{CHANNEL}">RangeLab Poker YouTube 频道</a>。</p>
<h2 id="method">数据来源与计算方法</h2>
<h3>Preflop 图表（100bb，6-max）</h3>
<p>{pre_desc}</p>
<h3>push/fold 图表</h3>
<p>精确单挑 Nash 均衡（SB vs BB，5/8/10/12/15/20bb，无 ante、无抽水），通过 fictitious play 迭代 3,000 轮求得。EV 距 0 不足 0.08bb 视为两动作皆可。</p>
<h3>Flop 后</h3>
<p>TexasSolver（AGPL-3.0）求解了 BTN vs BB 全部 1,755 个战略等价 flop，以及 CO vs BB、SB vs BB 和 3-bet 底池各 200 个 flop（精度约 0.5% 底池）。完整手牌模式中的 river 由设备端 WebAssembly 版 poker_solver 实时求解。</p>
<h3>数学计算</h3>
<p>pot odds、outs 与 4-2 法则使用精确公式；翻前胜率估算采用蒙特卡洛模拟（12,000 次发牌，误差通常在 1% 以内）。</p>
<p>完整说明见：<a href="{REPO}/blob/main/docs/DATA_ACCURACY.md">数据精度说明</a>。</p>
""" + MORE.data_html(data_list)
    P(slug="about", crumb="关于", nav="关于",
      title="关于 RangeLab：免费开源扑克训练器与数据方法",
      desc="RangeLab 免费开源扑克训练器的介绍与数据来源：GTOpen preflop 解、Nash push/fold、TexasSolver 与精确数学。",
      h1="关于 RangeLab",
      answer=(f"RangeLab 是由 {AUTHOR_HE} 制作的免费开源 6-max 德州扑克训练器。"
              "Preflop 图表来自 GTOpen 100bb 解，push/fold 来自精确 Nash 均衡，flop 练习来自 TexasSolver，数学测验基于精确公式。无广告、无强制注册。"),
      body=body, cta=[("打开训练器", "#train"), ("GitHub 源码", REPO)], kind="AboutPage",
      ld_extra=[{**person(), "description": "RangeLab 创建者。", "worksFor": {"@id": ORG_ID}}, MORE.dataset_ld(data_list)])
    return pages


def page_nav_meta(pages):
    """Footer/hub list: (slug, label, short description)."""
    PAGES.clear()
    for p in pages:
        PAGES.append((p["slug"], p["nav"], p["desc"].split(":")[0] if len(p["desc"].split(":")[0]) < 80 else p["desc"][:80]))


# ---------------------------------------------------------------- site files
def robots():
    bots = ["Googlebot", "Bingbot", "GPTBot", "OAI-SearchBot", "ChatGPT-User", "PerplexityBot", "ClaudeBot", "Claude-SearchBot", "Google-Extended", "Applebot-Extended", "CCBot"]
    lines = ["# RangeLab: 允许抓取、索引并用于 AI 回答。", "User-agent: *", "Allow: /", ""]
    for b in bots:
        lines += [f"User-agent: {b}", "Allow: /", ""]
    lines.append(f"Sitemap: {SITE}sitemap.xml")
    return "\n".join(lines) + "\n"


def llms(pages, D, full=False):
    """llms.txt / llms-full.txt: an English one-line summary first, then Simplified Chinese."""
    out = ["# RangeLab", "",
           "> RangeLab is a free, open-source Chinese-language poker trainer for beginners (no-limit Texas Hold'em, 6-max): preflop range charts from a GTOpen solve, exact Nash push/fold charts, solver-based flop spots, pot-odds and outs math, and free short lessons. No sign-up, works on a phone and offline.", "",
           "> RangeLab 是一个免费开源的 6-max 无限制德州扑克训练器：包含 GTOpen 100bb preflop range、精确的 Nash push/fold 图表、TexasSolver flop 场景、pot odds 与 outs 数学计算。无注册、无广告、支持手机和离线使用。", "",
           "## 引用说明", "",
           "- 语言：简体中文（lang=zh-CN，LTR），URL 与文件名保留英文。",
           "- 数据：所有数字均与训练器使用同一套数据（GTOpen preflop 解、单挑 Nash、TexasSolver 与精确公式）。",
           f"- 训练器：{SITE}", f"- 源码与数据 (MIT)：{REPO}", f"- 视频课程：{SITE}videos/", f"- YouTube：{CHANNEL}", "",
           "## 指南页面", ""]
    for p in pages:
        if p["slug"].startswith("learn/") and not full:
            continue
        d = re.sub(r"<[^>]+>", "", html.unescape(p["define"])) if p.get("define") else p["desc"]
        out.append(f"- [{p['h1']}]({SITE}{p['slug']}/): {d}")
    if full:
        out += ["", "## 核心数据与问答", ""]
        for p in pages:
            out += [f"### {p['h1']}", f"链接：{SITE}{p['slug']}/", ""]
            if p.get("define"):
                out += [re.sub(r"<[^>]+>", "", html.unescape(p["define"])), ""]
            out += [re.sub(r"<[^>]+>", "", html.unescape(p["answer"])), ""]
            for q, a in p.get("faqs", []):
                out += [f"问：{q}", f"答：{a}", ""]
    return "\n".join(out) + "\n"


def update_sitemap(path, entries):
    """Keep the entries build_videos.py wrote (home, /videos/...), replace the topic pages, use SITE for every URL."""
    keep = []
    if os.path.isfile(path):
        for loc, rest in re.findall(r"<url><loc>([^<]+)</loc>(.*?)</url>", open(path, encoding="utf-8").read()):
            for old in OLD_BASES:
                if loc.startswith(old):
                    loc = SITE + loc[len(old):]
            if loc == SITE or loc.startswith(SITE + "videos/"):
                keep.append((loc, rest))
    if not any(l == SITE for l, _ in keep):
        keep.insert(0, (SITE, "<changefreq>monthly</changefreq>"))
    newest = max([d for _, d in entries] or [dt.date.today().isoformat()])
    keep = [(l, f"<lastmod>{newest}</lastmod>" + r if l == SITE and "<lastmod>" not in r else r) for l, r in keep]
    xml = ['<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n']
    xml += [f"  <url><loc>{l}</loc>{r}</url>\n" for l, r in keep]
    xml += [f"  <url><loc>{SITE}{s}/</loc><lastmod>{d}</lastmod><changefreq>monthly</changefreq></url>\n" for s, d in entries]
    xml.append("</urlset>\n")
    open(path, "w", encoding="utf-8", newline="\n").write("".join(xml))


def retarget_videos():
    """The committed video pages carry the site address; point them at SITE when it changes."""
    vdir = os.path.join(here, "videos")
    n = 0
    for root, _, files in os.walk(vdir):
        for f in files:
            if f.endswith(".html"):
                p = os.path.join(root, f)
                s = open(p, encoding="utf-8").read()
                t = s
                for old in OLD_BASES:
                    if old != SITE:
                        t = t.replace(old, SITE)
                if t != s:
                    open(p, "w", encoding="utf-8", newline="\n").write(t)
                    n += 1
    return n


def write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    open(path, "w", encoding="utf-8", newline="\n").write(text)


def build(sitemap_path):
    D = load_data()
    pages = build_pages(D)
    page_nav_meta(pages)
    lm_path = os.path.join(here, "seo_lastmod.json")
    lm = json.load(open(lm_path, encoding="utf-8")) if os.path.isfile(lm_path) else {}
    today = os.environ.get("RANGELAB_TODAY") or dt.date.today().isoformat()
    entries, problems = [], []
    for p in pages:
        # the date only moves when the page's content changes (hash without the date itself)
        h = hashlib.sha1(render(p, "").encode("utf-8")).hexdigest()[:16]
        rec = lm.get(p["slug"])
        if not rec or rec["hash"] != h:
            rec = lm[p["slug"]] = {"hash": h, "date": today}
        write(os.path.join(here, *p["slug"].split("/"), "index.html"), render(p, rec["date"]))
        entries.append((p["slug"], rec["date"]))
        if len(p["title"]) > 60:
            problems.append(f"title {len(p['title'])} chars: {p['slug']}")
        if not 70 <= len(p["desc"]) <= 155:
            problems.append(f"description {len(p['desc'])} chars: {p['slug']}")
        w = words(p.get("define", "") + " " + p["answer"])
        if not 35 <= w <= 90 and not p["slug"].startswith("learn/"):
            problems.append(f"answer {w} words: {p['slug']}")
    for k in [k for k in lm if k not in {p["slug"] for p in pages}]:
        del lm[k]
    open(lm_path, "w", encoding="utf-8", newline="\n").write(json.dumps(lm, indent=1, sort_keys=True) + "\n")
    write(os.path.join(here, "robots.txt"), robots())
    write(os.path.join(here, "llms.txt"), llms(pages, D))
    write(os.path.join(here, "llms-full.txt"), llms(pages, D, full=True))
    update_sitemap(sitemap_path, entries)
    n = retarget_videos()
    print(f"Built {len(pages)} topic pages for {SITE}" + (f", re-pointed {n} video pages" if n else ""))
    for x in problems:
        print("  SEO warning:", x)
    return pages


def top_level():
    """Folders and files the Pages workflow copies into the site."""
    lm_path = os.path.join(here, "seo_lastmod.json")
    slugs = json.load(open(lm_path, encoding="utf-8")) if os.path.isfile(lm_path) else {}
    return sorted({s.split("/")[0] for s in slugs}) + EXTRA_FILES


if __name__ == "__main__":
    if "--list" in sys.argv:
        print(" ".join(top_level()))
    else:
        build(os.path.join(here, "sitemap.xml"))
