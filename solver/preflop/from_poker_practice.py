"""Convert jensbaagaard/poker-practice GTO JSON files into RangeLab JS data files.

Source dataset:
  https://github.com/jensbaagaard/poker-practice (data/openSourcePokerData/)
  Positions in source: LJ, HJ, CO, BTN, SB, BB  ->  RangeLab: UTG, HJ, CO, BTN, SB, BB.
  Sizing profiles (from source README):
    cash_default (Cash_100_GTO.json): open 2.5bb (SB 3bb), 3-bet 3x IP / 5x OOP (min 7bb),
                                      4-bet 2x IP / 2.5x OOP, 5-bet 100bb
    mtt_100bb    (MTT_100_GTO.json):  open 2.3bb (SB 4bb), 3-bet 3.5x IP / 4.5x OOP,
                                      4-bet 2.2x IP / 2.5x OOP, 5-bet 100bb, no rake, 1bb ante

Note on conditional frequencies:
  In the source JSON, vs3 (4Bet/Call 3Bet) and vs4 (5Bet/Call 4Bet) are unconditional
  (already multiplied by the hero's reach from Open / 3Bet). RangeLab stores conditional
  frequencies per reached hand (summing to 100%), so this script divides by the prior node.

Usage:
  python solver/preflop/from_poker_practice.py <src.json> [-o out.js] [--var PREFLOP] [--profile cash_default]
"""
import argparse
import json
import os

SRC_TO_DST = {"LJ": "UTG", "HJ": "HJ", "CO": "CO", "BTN": "BTN", "SB": "SB", "BB": "BB"}
SEATS = ["LJ", "HJ", "CO", "BTN", "SB", "BB"]

PROFILES = {
    "cash_default": {
        "open_ip": 2.5, "open_sb": 3.0,
        "tb_ip": 3.0, "tb_oop": 5.0, "tb_min": 7.0,
        "fb_ip": 2.0, "fb_oop": 2.5,
        "rake_pct": 5, "rake_cap": 3, "limp": False, "ante": 0,
        "source": "jensbaagaard/poker-practice (Cash_100_GTO.json, 6-max 100bb mixed solver output)",
    },
    "mtt_100bb": {
        "open_ip": 2.3, "open_sb": 4.0,
        "tb_ip": 3.5, "tb_oop": 4.5, "tb_min": 0.0,
        "fb_ip": 2.2, "fb_oop": 2.5,
        "rake_pct": 0, "rake_cap": 0, "limp": True, "ante": 1,
        "source": "jensbaagaard/poker-practice (MTT_100_GTO.json, 6-max 100bb no-rake w/ 1bb ante)",
    },
}

RANKS = "23456789TJQKA"
ALL_HANDS = []
WEIGHT = {}
for i, r1 in enumerate(RANKS):
    for j, r2 in enumerate(RANKS):
        if i == j:
            h = r1 + r2
            WEIGHT[h] = 6
        elif i > j:
            h = r1 + r2 + "s"
            WEIGHT[h] = 4
        else:
            h = r2 + r1 + "o"
            WEIGHT[h] = 12
        ALL_HANDS.append(h)


def is_ip(hero, villain):
    """Postflop position order: BB acts first (0), SB (1), LJ (2), HJ (3), CO (4), BTN (5)."""
    order = {"BB": 0, "SB": 1, "LJ": 2, "HJ": 3, "CO": 4, "BTN": 5}
    return order[hero] > order[villain]


def wfreq(hand_dict):
    return round(sum(WEIGHT[h] * hand_dict.get(h, 0.0) for h in ALL_HANDS) / 1326 * 100, 1)


def cond_triple(raise_p, call_p, reach):
    """Return [raise%, call%, fold%] rounded to integers summing to 100."""
    rp = max(0.0, min(1.0, raise_p / reach))
    cp = max(0.0, min(1.0 - rp, call_p / reach))
    fp = max(0.0, 1.0 - rp - cp)
    r_i, c_i, f_i = round(rp * 100), round(cp * 100), round(fp * 100)
    diff = 100 - (r_i + c_i + f_i)
    if diff != 0:
        if f_i >= r_i and f_i >= c_i:
            f_i += diff
        elif c_i >= r_i:
            c_i += diff
        else:
            r_i += diff
    return [r_i, c_i, f_i]


def abs_triple(raise_p, call_p):
    return cond_triple(raise_p, call_p, 1.0)


def convert(src_path, dst_path, var_name, profile_name):
    prof = PROFILES[profile_name]
    d = json.load(open(src_path, encoding="utf-8"))

    def open_size(pos):
        return prof["open_sb"] if pos == "SB" else prof["open_ip"]

    def threebet_size(hero, opener):
        op = open_size(opener)
        mult = prof["tb_ip"] if is_ip(hero, opener) else prof["tb_oop"]
        return round(max(prof["tb_min"], op * mult), 1)

    def fourbet_size(hero, threebettor):
        tb = threebet_size(threebettor, hero)
        mult = prof["fb_ip"] if is_ip(hero, threebettor) else prof["fb_oop"]
        return round(tb * mult, 1)

    rfi = {}
    for s in ["LJ", "HJ", "CO", "BTN", "SB"]:
        op = d[f"Open{s}"]
        lp = d.get(f"Limp{s}", {})
        dst_s = SRC_TO_DST[s]
        rfi[dst_s] = {
            "hands": {h: abs_triple(op.get(h, 0.0), lp.get(h, 0.0)) for h in ALL_HANDS},
            "open": open_size(s),
            "freq": {"raise": wfreq(op), "limp": wfreq(lp)},
        }

    vs = {}
    for oi, opener in enumerate(SEATS[:-1]):
        for hero in SEATS[oi + 1:]:
            tb = d[f"3Bet{hero}vs{opener}"]
            cl = d[f"Call{hero}vs{opener}"]
            key = f"{SRC_TO_DST[hero]}_vs_{SRC_TO_DST[opener]}"
            vs[key] = {
                "hero": SRC_TO_DST[hero],
                "opener": SRC_TO_DST[opener],
                "threeTo": threebet_size(hero, opener),
                "hands": {h: abs_triple(tb.get(h, 0.0), cl.get(h, 0.0)) for h in ALL_HANDS},
                "freq": {"threebet": wfreq(tb), "call": wfreq(cl)},
            }

    vs3 = {}
    for oi, opener in enumerate(SEATS[:-1]):
        op = d[f"Open{opener}"]
        for tb_pos in SEATS[oi + 1:]:
            fb = d[f"4Bet{opener}vs{tb_pos}"]
            cl = d[f"Call 3Bet{opener}vs{tb_pos}"]
            hands = {}
            reach_sum = fb_sum = cl_sum = 0.0
            for h in ALL_HANDS:
                r = op.get(h, 0.0)
                if r <= 0.001:
                    continue
                hands[h] = cond_triple(fb.get(h, 0.0), cl.get(h, 0.0), r)
                w = WEIGHT[h]
                reach_sum += w * r
                fb_sum += w * min(r, fb.get(h, 0.0))
                cl_sum += w * min(r, cl.get(h, 0.0))
            key = f"{SRC_TO_DST[opener]}_vs_{SRC_TO_DST[tb_pos]}"
            vs3[key] = {
                "hero": SRC_TO_DST[opener],
                "threebettor": SRC_TO_DST[tb_pos],
                "threeTo": threebet_size(tb_pos, opener),
                "fourTo": fourbet_size(opener, tb_pos),
                "hands": hands,
                "freq": {
                    "fourbet": round(fb_sum / reach_sum * 100, 1) if reach_sum else 0.0,
                    "call": round(cl_sum / reach_sum * 100, 1) if reach_sum else 0.0,
                },
            }

    vs4 = {}
    for oi, opener in enumerate(SEATS[:-1]):
        for tb_pos in SEATS[oi + 1:]:
            prev = d[f"3Bet{tb_pos}vs{opener}"]
            fiv = d[f"5Bet{tb_pos}vs{opener}"]
            cl4 = d[f"Call 4Bet{tb_pos}vs{opener}"]
            hands = {}
            reach_sum = fiv_sum = cl_sum = 0.0
            for h in ALL_HANDS:
                r = prev.get(h, 0.0)
                if r <= 0.001:
                    continue
                hands[h] = cond_triple(fiv.get(h, 0.0), cl4.get(h, 0.0), r)
                w = WEIGHT[h]
                reach_sum += w * r
                fiv_sum += w * min(r, fiv.get(h, 0.0))
                cl_sum += w * min(r, cl4.get(h, 0.0))
            key = f"{SRC_TO_DST[tb_pos]}_vs_{SRC_TO_DST[opener]}"
            vs4[key] = {
                "hero": SRC_TO_DST[tb_pos],
                "opener": SRC_TO_DST[opener],
                "openTo": open_size(opener),
                "threeTo": threebet_size(tb_pos, opener),
                "fourTo": fourbet_size(opener, tb_pos),
                "fiveTo": 100.0,
                "hands": hands,
                "freq": {
                    "fivebet": round(fiv_sum / reach_sum * 100, 1) if reach_sum else 0.0,
                    "call": round(cl_sum / reach_sum * 100, 1) if reach_sum else 0.0,
                },
            }

    meta = {
        "source": prof["source"],
        "players": 6,
        "stack": 100,
        "open": [prof["open_ip"]],
        "rake_pct": prof["rake_pct"],
        "rake_cap": prof["rake_cap"],
        "limp": prof["limp"],
        "ante": prof["ante"],
        "realization": "external",
        "iterations": None,
        "gap": None,
    }
    out = {"meta": meta, "rfi": rfi, "vs": vs, "vs3": vs3, "vs4": vs4}
    with open(dst_path, "w", encoding="utf-8", newline="\n") as f:
        f.write(f"const {var_name} = " + json.dumps(out, separators=(",", ":")) + ";\n")

    print(f"Wrote {dst_path} ({os.path.getsize(dst_path) // 1024} KB) as {var_name}")
    print(f"  rfi: {len(rfi)} | vs: {len(vs)} | vs3: {len(vs3)} | vs4: {len(vs4)}")
    for p in ["UTG", "HJ", "CO", "BTN", "SB"]:
        print(f"  RFI {p:3}: raise {rfi[p]['freq']['raise']:4.1f}%, limp {rfi[p]['freq']['limp']:4.1f}%")
    for p in ["BTN", "CO", "HJ", "UTG"]:
        k = f"SB_vs_{p}"
        print(f"  {k:10}: 3bet {vs[k]['freq']['threebet']:4.1f}%, call {vs[k]['freq']['call']:4.1f}%")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("src")
    ap.add_argument("-o", default=os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "app", "src", "preflop_data.js"))
    ap.add_argument("--var", default="PREFLOP")
    ap.add_argument("--profile", choices=sorted(PROFILES), default="cash_default")
    args = ap.parse_args()
    convert(args.src, args.o, args.var, args.profile)
