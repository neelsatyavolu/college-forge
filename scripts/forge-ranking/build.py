# /// script
# requires-python = ">=3.10"
# dependencies = ["pandas>=2.2", "numpy>=2.0"]
# ///
"""Build the Forge ranking's data and the federal data file.

    uv run scripts/forge-ranking/build.py

Writes public/data/forge-ranking.json (each school's career estimates by major, campus grades and published ranks;
lib/forge-ranking.ts turns them into scores) and public/data/federal-outcomes.json (College Scorecard as published,
every college and bachelor's major). docs/forge-ranking/METHODOLOGY.md explains the method.
"""
from __future__ import annotations

import json
from datetime import date

import numpy as np
import pandas as pd

from model import fit, posterior
from scorecard import DATA, HERE, JOB_YEARS, MIXED_YEAR, PAY_YEARS, STAY_YEARS, expit, load, majors, national, pay_school, rate_school

ROOT = HERE.parents[1]
SEED = 20261226
FIT_SCHOOLS = 700
PAY_W = np.array([0.20, 0.25, 0.25, 0.30])
JOB_W = np.array([0.6, 0.4])
PRICE_SHARE = 0.5
GENERAL_COMPUTING, INFORMATION = "1101", "1104"  # see fetch_computing.py
MIN_GRADS = 5
# A shown figure is labeled an estimate when programs holding more than this share of its graduates are withheld.
EST_SHARE = 0.1
GPA = {"A+": 4.33, "A": 4.0, "A-": 3.67, "B+": 3.33, "B": 3.0, "B-": 2.67, "C+": 2.33, "C": 2.0, "C-": 1.67, "D+": 1.33, "D": 1.0, "D-": 0.67, "F": 0.0}
CAMPUS_W = {"campus": 1.0, "dorms": 0.3, "food": 0.3}


def r(v, n=4):
    return None if v is None or not np.isfinite(v) else round(float(v), n)


def money(v):
    return None if v is None or not np.isfinite(v) else int(round(float(v)))


def log_line(x, y):
    b, a = np.polyfit(np.log(x), np.log(y), 1)
    return a, b


def lac_to_national(official):
    """A liberal arts rank as the national rank with the same Forbes standing."""
    s = official["extra"]["schools"]
    nat = np.array([(x["usn"], x["forbes"]) for x in s if x.get("usn") and x.get("forbes")])
    lac = np.array([(x["lac"], x["forbes"]) for x in s if x.get("lac") and x.get("forbes")])
    (an, bn), (al, bl) = log_line(nat[:, 0], nat[:, 1]), log_line(lac[:, 0], lac[:, 1])
    return lambda k: float(np.exp((al + bl * np.log(k) - an) / bn))


def price_level(d, state, prices):
    """Prices where graduates live: the share who stay times the state's level, the rest at the U.S. city level."""
    stay = d[[f"EARN_IN_STATE_{y}" for y in STAY_YEARS]].to_numpy(float)
    total = d[[f"EARN_COUNT_WNE_{y}" for y in STAY_YEARS]].to_numpy(float)
    ok = np.isfinite(stay) & (total > 0)
    share = float(np.clip(stay[ok].sum() / total[ok].sum(), 0, 1)) if ok.any() else 0.5
    out = prices["out_of_state"]
    return share, (share * prices["states"].get(state, out) + (1 - share) * out) / 100


def unit_rows(d, keys, info=False):
    """The programs behind each major the school offers, plus every program ("all"): {key: (row numbers, weights)}.

    info: this school's general computing degree is information science, so it counts there and not as computer science.
    """
    cips = d["CIPCODE"].replace({GENERAL_COMPUTING: INFORMATION} if info else {}).to_numpy()
    grads = d["grads"].to_numpy(float)
    seen = d[[f"EARN_MDN_{y}" for y in PAY_YEARS]].notna().any(axis=1).to_numpy()
    out = {}
    for m in keys:
        k = np.where(np.isin(cips, m["cip"]))[0]
        if len(k) and (grads[k].sum() >= MIN_GRADS or seen[k].any()):
            w = grads[k] + 0.5
            out[m["key"]] = (k, w / w.sum())
    w = grads + 0.5
    out["all"] = (np.arange(len(d)), w / w.sum())
    return out


def shared_error(lines, T, weights):
    """How closely the errors of a school's majors move together: their weighted average correlation, 0 to 1."""
    if len(lines) < 2:
        return 1.0
    a = np.array(weights) / np.sum(weights)
    C = lines @ T @ lines.T
    own = float((a ** 2 * np.diag(C)).sum())
    return float(np.clip((a @ C @ a - own) / ((a @ np.sqrt(np.diag(C))) ** 2 - own), 0, 1))


class Builder:
    def __init__(self):
        self.p, self.inst = load()
        self.nat = national(self.p)
        self.keys = majors()
        self.universe = json.loads((HERE / "universe.json").read_text())
        self.prices = json.loads((HERE / "price-levels.json").read_text())
        self.niche = json.loads((HERE / "niche.json").read_text())
        self.info = json.loads((HERE / "computing.json").read_text())
        self.top1 = json.loads((HERE / "top1.json").read_text())
        self.tail = json.loads((HERE / "calibration.json").read_text())["tail_share"]
        self.groups = dict(list(self.p.groupby("UNITID")))
        gap = np.log(self.inst["PCT75_EARN_WNE_P10"] / self.inst["MD_EARN_WNE_P10"])
        self.gap = (gap - gap.mean()).fillna(0)
        rate = self.nat[[f"{k}_{y}" for k in ("work", "above") for y in JOB_YEARS]]
        self.nat[rate.columns] = rate.fillna(rate.median())
        self.fit_models()
        self.major_level = {m["key"]: self.level_of(m["cip"]) for m in self.keys}

    def level_of(self, cips):
        """A major's national pay (four years, then the top quarter's lead), for its programs with no figure of their own."""
        n = self.nat.reindex([c for c in cips if c in self.nat.index])
        n = n[n["base_sd"] == 0]
        if not len(n):
            return None
        g = self.p[self.p["CIPCODE"].isin(n.index)].groupby("CIPCODE")["grads"].sum().reindex(n.index).fillna(0) + 1
        x = np.column_stack([n[f"mdn_{y}"] for y in PAY_YEARS] + [n["p75_7YR"] - n["mdn_7YR"]])
        return (g.to_numpy() / g.sum()) @ x

    def fit_models(self):
        rng = np.random.default_rng(SEED)
        main = [i for i, d in self.groups.items() if i in self.inst.index and (d["MAIN"] == 1).all()]
        pick = rng.choice(main, FIT_SCHOOLS, replace=False)
        self.pay = fit([pay_school(self.groups[i], self.nat, self.inst.loc[i]) for i in pick], 4, 0.2)
        self.rate = {k: fit([rate_school(self.groups[i], self.nat, k) for i in pick], 2, 0.4) for k in ("work", "above")}
        c = self.pay.school + self.pay.field + self.pay.program
        self.slope = float(c[0, 3] / c[0, 0])

    def school(self, s):
        d = self.groups[s["id"]].reset_index(drop=True)
        inst = self.inst.loc[s["id"]]
        n = self.nat.loc[d["CIPCODE"]]
        theta, T, *_ = posterior(pay_school(d, self.nat, inst), self.pay)
        rates = {k: posterior(rate_school(d, self.nat, k), self.rate[k])[:2] for k in ("work", "above")}
        share, price = price_level(d, s["state"], self.prices)
        base = np.column_stack([n[f"mdn_{y}"] for y in PAY_YEARS])
        spread = (n["p75_7YR"] - n["mdn_7YR"]).to_numpy(float)
        cut = PRICE_SHARE * np.log(price)
        # The three pay measures as weights over the horizons, and what the price level takes from each.
        W = {"pay": PAY_W, "rich": np.array([0, 0, 0, 1.0]), "growth": np.array([-self.slope, 0, 0, 1.0])}
        cells, lines = {}, {k: {} for k in ("pay", "work", "above")}
        units = unit_rows(d, self.keys, str(s["id"]) in self.info)
        # A program that counts toward several majors is split between them when the majors are averaged.
        counted = np.zeros(len(d))
        for key, (rows, _) in units.items():
            counted[rows] += key != "all"
        national_base, national_spread = base, spread
        guessed = n["base_sd"].to_numpy() > 0
        for key, (rows, w) in units.items():
            # Counted as computer science, "Economics and Computer Science" is paid like computer science, not like
            # interdisciplinary studies.
            as_major = self.major_level.get(key)
            base = national_base if as_major is None else np.where(guessed[:, None], as_major[:4], national_base)
            spread = national_spread if as_major is None else np.where(guessed, as_major[4], national_spread)
            measured = lambda w: self.measure(d, rows, w, theta, T, rates, 0 if key == "all" else 1, base, n, spread, cut, W, self.gap.get(s["id"], 0.0))
            value, sd, line = measured(w)
            # The same major with joint programs split between their majors, for the all-majors average.
            part = (d["grads"].to_numpy(float)[rows] + 0.5) / (1 if key == "all" else counted[rows])
            split = {}
            if key != "all":
                if (counted[rows] > 1).any():
                    v2, sd2, line = measured(part / part.sum())
                    split = {"split": {"v": v2, "sd": sd2}}
                for k in lines:
                    lines[k][key] = line[k]
            cells[key] = {"v": value, "sd": sd, "share": r(float(part.sum()), 1), **split,
                          **self.facts(d, rows, w, theta, rates, base, n, spread, s["id"])}
        # For the whole school the government publishes pay itself: show that, not our average of its majors.
        wide = [np.nan if y == MIXED_YEAR else inst.get(f"MD_EARN_WNE_{y}", np.nan) for y in PAY_YEARS]
        whole = cells["all"]
        cells["all"] = {**whole, "pay": [money(v) or p for v, p in zip(wide, whole["pay"])], "est": [h for h in whole["est"] if money(wide[h]) is None]}
        errors = {"pay": T, **{k: V for k, (_, V) in rates.items()}}
        together = {k: r(shared_error(np.array(list(lines[k].values())), errors[k], [c["share"] for m, c in cells.items() if m != "all"]), 3) for k in lines}
        return cells, share, price, together

    def measure(self, d, rows, w, theta, T, rates, major, base, n, spread, cut, W, gap):
        """One major's five measures, their errors, and each measure's weights over the school's programs."""
        level = theta[rows] + major * base[rows]
        mean = w @ level
        h = 4
        A = np.zeros((h, len(d) * h))
        for i, x in zip(rows, w):
            A[:, i * h:(i + 1) * h] = np.eye(h) * x
        # A major with no national figure is uncertain in its level too, by the same amount in every year.
        C = A @ T @ A.T + major * float(((w * n["base_sd"].to_numpy()[rows]) ** 2).sum())
        value = {k: float(v @ mean - cut * v.sum()) for k, v in W.items()}
        value["rich"] += self.tail * gap + major * float(w @ spread[rows])
        sd = {k: float(np.sqrt(v @ C @ v)) for k, v in W.items()}
        line = {"pay": W["pay"] @ A}
        for k, (t, V) in rates.items():
            base_k = np.column_stack([n[f"{k}_{y}"] for y in JOB_YEARS])[rows]
            value[k] = float(JOB_W @ (w @ (t[rows] + major * base_k)))
            J = np.zeros(len(d) * 2)
            for i, x in zip(rows, w):
                J[i * 2:(i + 1) * 2] = JOB_W * x
            sd[k] = float(np.sqrt(J @ V @ J))
            line[k] = J
        order = ("pay", "work", "above", "rich", "growth")
        return [r(value[k]) for k in order], [r(sd[k]) for k in order], line

    def facts(self, d, rows, w, theta, rates, base, n, spread, unitid):
        """What a reader sees: pay in dollars as published where it is, else the estimate (est lists those years)."""
        x = d.iloc[rows]
        pay, est = [], []
        for h, y in enumerate(PAY_YEARS):
            got = x[f"EARN_MDN_{y}"].gt(0) & x[f"EARN_COUNT_WNE_{y}"].gt(0)
            # Every program counts: its published median, or its estimate where that is withheld.
            level = np.where(got, np.log(x[f"EARN_MDN_{y}"].where(got, 1)), theta[rows, h] + base[rows, h])
            pay.append(money(np.exp(w @ level)))
            if w[~got.to_numpy()].sum() > EST_SHARE:
                est.append(h)
        lvl = {k: expit(w @ (rates[k][0][rows] + np.column_stack([n[f"{k}_{y}"] for y in JOB_YEARS])[rows])) for k in ("work", "above")}
        top = np.exp(w @ (theta[rows, 3] + base[rows, 3] + spread[rows]) + self.tail * self.gap.get(unitid, 0.0))
        grads = x["grads"].sum()
        rate_gap = max(w[x[f"{c}_{y}"].isna().to_numpy()].sum() for c in ("EARN_COUNT_NWNE", "EARN_GT_THRESHOLD") for y in JOB_YEARS)
        return {"pay": pay, "est": est, "work": [r(v, 3) for v in lvl["work"]], "above": [r(v, 3) for v in lvl["above"]],
                "workEst": bool(rate_gap > EST_SHARE), "top": money(top), "grads": int(round(grads)), "n": int(np.nansum([x[f"EARN_COUNT_WNE_{y}"].sum() for y in PAY_YEARS]))}

    def ranking(self):
        official = json.loads((ROOT / "public/data/official-rankings.json").read_text())
        convert = lac_to_national(official)
        schools = []
        for s in self.universe:
            cells, share, price, together = self.school(s)
            g = self.niche.get(str(s["id"]))
            campus = None
            if g:
                got = {k: v for k, v in CAMPUS_W.items() if g.get(k) in GPA}
                campus = sum(GPA[g[k]] * v for k, v in got.items()) / sum(got.values()) if "campus" in got else None
            usn = s["usn"] or (convert(s["lac"]) if s["lac"] else None)
            schools.append({"id": s["id"], "name": s["name"], "city": s["city"], "state": s["state"], "listed": s["listed"],
                            "usn": s["usn"], "lac": s["lac"], "usnAs": r(usn, 1), "forbes": s["forbes"],
                            "campus": r(campus, 3), "niche": {k: g[k] for k in ("campus", "dorms", "food", "url", "checked") if k in g} if g else None,
                            "top1": (self.top1.get(str(s["id"])) or {}).get("top1"), "stay": r(share, 3), "price": r(price, 3), "together": together, "majors": cells})
        c = self.pay_corr()
        release = json.loads((DATA / "release.json").read_text())
        return {"meta": {"version": "2.0", "generated": date.today().isoformat(), "release": release, "editions": official.get("editions", {}),
                         "slope": r(self.slope, 3), "corr": c, "majors": [{k: m[k] for k in ("key", "label", "short", "cip")} for m in self.keys],
                         "infoColleges": sorted(map(int, self.info)),
                         "sources": {"scorecard": "https://collegescorecard.ed.gov/data/", "top1": "https://opportunityinsights.org/data/",
                                     "prices": "https://www.bea.gov/data/prices-inflation/regional-price-parities-state-and-metro-area", "computing": "https://nces.ed.gov/ipeds/datacenter/", "niche": "https://www.niche.com/colleges/"}},
                "schools": schools}

    def pay_corr(self):
        """How the errors of pay, getting rich and growth move together, from the average posterior."""
        W = np.array([PAY_W, [0, 0, 0, 1], [-self.slope, 0, 0, 1]])
        tot = np.zeros((3, 3))
        for s in self.universe[:120]:
            d = self.groups[s["id"]]
            _, T, *_ = posterior(pay_school(d, self.nat, self.inst.loc[s["id"]]), self.pay)
            for i in range(len(d)):
                C = W @ T[i * 4:(i + 1) * 4, i * 4:(i + 1) * 4] @ W.T
                e = np.sqrt(np.diag(C))
                tot += C / np.outer(e, e)
        tot /= tot[0, 0]
        return {"payRich": r(tot[0, 1], 3), "payGrowth": r(tot[0, 2], 3), "richGrowth": r(tot[1, 2], 3)}

    @staticmethod
    def yearly_cost(x):
        """A year's published price before any aid, then tuition and fees alone, each [resident, nonresident]: tuition and fees, housing, food, books and other costs."""
        first = lambda *cols: next((float(x[c]) for c in cols if np.isfinite(x[c])), np.nan)
        living = first("ROOMBOARD_ON", "ROOMBOARD_OFF") + first("BOOKSUPPLY") + first("OTHEREXPENSE_ON", "OTHEREXPENSE_OFF")
        return [money(v) for v in (x["TUITIONFEE_IN"] + living, x["TUITIONFEE_OUT"] + living, x["TUITIONFEE_IN"], x["TUITIONFEE_OUT"])]

    def federal(self):
        """Every college's published figures. A null is a figure the government withholds; nothing here is estimated."""
        cols = ["grads"] + [f"EARN_MDN_{y}" for y in PAY_YEARS] + [f"EARN_COUNT_WNE_{y}" for y in PAY_YEARS] + \
               [f"{k}_{y}" for k in ("EARN_COUNT_NWNE", "EARN_GT_THRESHOLD", "EARN_IN_STATE") for y in JOB_YEARS]
        p = self.p[self.p["MAIN"] == 1]
        has = p[[c for c in cols if c != "grads"]].notna().any(axis=1) | (p["grads"] >= MIN_GRADS)
        p = p[has & p["UNITID"].isin(self.inst.index)]
        names = p.groupby("CIPCODE")["CIPDESC"].first().str.rstrip(".")
        num = lambda v: None if not np.isfinite(v) else int(v) if float(v).is_integer() else round(float(v), 1)
        raw = {}
        for i, d in p.groupby("UNITID"):
            raw[int(i)] = [[c, *map(num, row)] for c, row in zip(d["CIPCODE"], d[cols].to_numpy(float))]
        pays = lambda x: [num(x.get(f"MD_EARN_WNE_{y}", np.nan)) for y in PAY_YEARS]
        schools = [{"id": int(i), "name": x["INSTNM"], "city": x["CITY"], "state": x["STABBR"], "control": "public" if x["CONTROL"] == 1 else "private",
                    "undergrads": num(x["UGDS"]), "admit": num(x["ADM_RATE"]) if not np.isfinite(x["ADM_RATE"]) else r(x["ADM_RATE"]), "grad": r(x["C150_4"]), "pay": pays(x),
                    "cost": self.yearly_cost(x), "tenYears": [num(x[c]) for c in ("PCT25_EARN_WNE_P10", "MD_EARN_WNE_P10", "PCT75_EARN_WNE_P10")], "programs": raw.get(int(i), [])}
                   for i, x in self.inst.iterrows()]
        g = self.p.groupby("CIPCODE")
        nat = {c: {"name": names[c], **{k.lower(): [num(g.get_group(c)[f"EARN_{k}_{y}_NAT"].max()) for y in PAY_YEARS] for k in ("P25", "MDN", "P75")}} for c in names.index}
        return {"release": json.loads((DATA / "release.json").read_text()), "columns": ["cip"] + [c.lower() for c in cols], "majors": nat, "schools": schools}


def write(path, d):
    path.write_text(json.dumps(d, ensure_ascii=False, separators=(",", ":"), allow_nan=False) + "\n")
    print(path.name, f"{path.stat().st_size / 1e6:.2f} MB")


def main():
    b = Builder()
    write(ROOT / "public/data/forge-ranking.json", b.ranking())
    write(ROOT / "public/data/federal-outcomes.json", b.federal())


if __name__ == "__main__":
    main()
