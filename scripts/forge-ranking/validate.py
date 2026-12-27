# /// script
# requires-python = ">=3.10"
# dependencies = ["pandas>=2.2", "numpy>=2.0"]
# ///
"""How well the estimates hold up -> docs/forge-ranking/validation.json.

    uv run scripts/forge-ranking/validate.py --old <FieldOfStudyData1920_2021_PP.csv> --pseo <dir with pseoe_all.csv.gz, pseo_all_institutions.csv>

The model is fitted on colleges outside the ranking only, so nothing it is tested on shaped it.

1. Withheld majors: hide a fifth of the published programs at the ranked schools, estimate them from everything
   else, and compare with what was hidden.
2. The next classes: estimate from 2014-16 graduates only (5-year pay in the 2020-21 release), then compare with the
   4-year pay of 2017-19 graduates in the current one. No graduate is in both.
3. Census PSEO (state records, a different source): top-quarter pay and pay growth by major. The share of a school's
   own middle-to-top gap that counts is fitted on half of the colleges and has to help on the other half.
"""
import argparse
import json
import re
from datetime import date

import numpy as np
import pandas as pd

from model import fit, posterior
from scorecard import HERE, PAY_YEARS, load, national, pay_school

SEED = 20261226
FIT_SCHOOLS = 700


def corr(a, b):
    a, b = np.asarray(a, float), np.asarray(b, float)
    ok = np.isfinite(a) & np.isfinite(b)
    return float(np.corrcoef(a[ok], b[ok])[0, 1]), int(ok.sum())


def within(d, cols, by="CIPCODE", least=8):
    """Columns with each major's mean removed, so only the order of schools within a major counts."""
    d = d.dropna(subset=cols)
    d = d[d.groupby(by)[cols[0]].transform("size") >= least]
    return d.assign(**{c: d[c] - d.groupby(by)[c].transform("mean") for c in cols})


def groups(p, nat):
    main = p[(p["MAIN"] == 1) & p["CIPCODE"].isin(nat.index[nat["mdn_4YR"].notna()])]
    return dict(list(main.groupby("UNITID")))


def fit_pay(g, nat, inst, rng, leave_out):
    ids = [i for i in g if i in inst.index and i not in leave_out]
    pick = rng.choice(ids, min(FIT_SCHOOLS, len(ids)), replace=False)
    return fit([pay_school(g[i], nat, inst.loc[i]) for i in pick], len(PAY_YEARS), 0.2)


def withheld(g, nat, inst, params, ranked, rng):
    rows = []
    cols = [f"EARN_MDN_{y}" for y in PAY_YEARS]
    for i in ranked:
        if i not in g:
            continue
        d = g[i]
        seen = d[cols].notna().any(axis=1).to_numpy()
        hide = seen & (rng.random(len(d)) < 0.2)
        if not hide.any():
            continue
        full = pay_school(d, nat, inst.loc[i])
        masked = d.copy()
        masked.loc[hide, cols] = np.nan
        s = pay_school(masked, nat, inst.loc[i])
        theta, T, *_ = posterior(s, params)
        var = np.diag(T).reshape(theta.shape)
        kept = np.where(np.isfinite(s.y), s.y, np.nan)
        for k in np.where(hide)[0]:
            for h, y in enumerate(PAY_YEARS):
                if np.isfinite(full.y[k, h]):
                    rows.append((d["CIPCODE"].iloc[k], y, full.y[k, h], theta[k, h], var[k, h] + params.scale * full.noise[k, h],
                                 np.nanmean(kept[:, h]) if np.isfinite(kept[:, h]).any() else 0.0))
    r = pd.DataFrame(rows, columns=["cip", "year", "real", "est", "var", "avg"])
    rmse = lambda e: float(np.sqrt(np.mean(e ** 2)))
    z = (r["real"] - r["est"]) / np.sqrt(r["var"])
    return {"figures": len(r), "error_model": rmse(r["real"] - r["est"]), "error_school_average": rmse(r["real"] - r["avg"]),
            "error_national_figure": rmse(r["real"]), "mean_miss": float((r["real"] - r["est"]).mean()),
            "correlation": corr(r["real"], r["est"])[0], "within_90pct_range": float((z.abs() < 1.645).mean())}


def next_class(old_csv, g, nat, inst, ranked, rng):
    use = ["UNITID", "MAIN", "CREDLEV", "CIPCODE", "IPEDSCOUNT1", "IPEDSCOUNT2"] + [f"EARN_{k}_5YR" for k in ("MDN", "COUNT_WNE")]
    o = pd.read_csv(old_csv, usecols=use, dtype={"CIPCODE": str}, encoding="latin-1", low_memory=False)
    o = o[pd.to_numeric(o["CREDLEV"], errors="coerce") == 3]
    for c in use:
        if c != "CIPCODE":
            o[c] = pd.to_numeric(o[c], errors="coerce")
    o["CIPCODE"] = o["CIPCODE"].str.zfill(4)
    from scorecard import FIELD_OF, OTHER_FIELD
    o["grads"] = o[["IPEDSCOUNT1", "IPEDSCOUNT2"]].mean(axis=1).fillna(0)
    o["field"] = o["CIPCODE"].str[:2].map(FIELD_OF).fillna(OTHER_FIELD).astype(int)
    # The old release has no national 5-year figure: use the middle of the programs' own medians.
    nat0 = nat.assign(mdn_5YR=np.log(o[o["MAIN"] == 1].groupby("CIPCODE")["EARN_MDN_5YR"].median()).reindex(nat.index))
    og = groups(o, nat)
    ids = [i for i in og if i in inst.index and i not in set(ranked)]
    params = fit([pay_school(og[i], nat0, years=["5YR"]) for i in rng.choice(ids, min(FIT_SCHOOLS, len(ids)), replace=False)], 1, 0.2)
    rows = []
    for i in ranked:
        if i not in og or i not in g:
            continue
        theta, *_ = posterior(pay_school(og[i], nat0, years=["5YR"]), params, cov=False)
        est = dict(zip(og[i]["CIPCODE"], theta[:, 0]))
        raw = dict(zip(og[i]["CIPCODE"], np.log(og[i]["EARN_MDN_5YR"]) - nat0.loc[og[i]["CIPCODE"], "mdn_5YR"].to_numpy()))
        for c, v in zip(g[i]["CIPCODE"], np.log(g[i]["EARN_MDN_4YR"]) - nat.loc[g[i]["CIPCODE"], "mdn_4YR"].to_numpy()):
            rows.append((c, v, est.get(c, np.nan), raw.get(c, np.nan)))
    d = pd.DataFrame(rows, columns=["CIPCODE", "real", "est", "raw"])
    both = within(d, ["real", "est", "raw"])
    new = within(d[d["raw"].isna()].drop(columns="raw"), ["real", "est"], least=4)
    err = lambda x, c: float(np.sqrt(((x["real"] - x[c]) ** 2).mean()))
    return {"programs": len(both), "correlation_model": corr(both["real"], both["est"])[0], "correlation_old_figure": corr(both["real"], both["raw"])[0],
            "error_model": err(both, "est"), "error_old_figure": err(both, "raw"),
            "withheld_then_published": {"programs": len(new), "correlation": corr(new["real"], new["est"])[0]}}


def pseo(path, g, nat, inst, params):
    e = pd.read_csv(f"{path}/pseoe_all.csv.gz", dtype=str)
    e = e[(e["degree_level"] == "05") & (e["cip_level"] == "4") & (e["grad_cohort"] == "0000") & (e["inst_level"] == "I")]
    num = [c for c in e.columns if re.match(r"y\d+_p\d+_earnings", c)]
    for c in num:
        e[c] = pd.to_numeric(e[c], errors="coerce")
    e["op"] = pd.to_numeric(e["institution"].str[:6], errors="coerce")
    e["CIPCODE"] = e["cipcode"].str.replace(".", "", regex=False).str.zfill(4)
    ops = {int(v): i for i, v in pd.to_numeric(inst["OPEID6"], errors="coerce").dropna().items() if i in g}
    e["UNITID"] = e["op"].map(ops)
    e = e[e["UNITID"].notna()]
    gap = np.log(inst["PCT75_EARN_WNE_P10"] / inst["MD_EARN_WNE_P10"])
    rows = []
    for i, d in e.groupby("UNITID"):
        i = int(i)
        theta, *_ = posterior(pay_school(g[i], nat, inst.loc[i]), params, cov=False)
        est = {c: t for c, t in zip(g[i]["CIPCODE"], theta)}
        for r in d.itertuples():
            if r.CIPCODE in est:
                t = est[r.CIPCODE]
                rows.append((i, r.CIPCODE, t[3], t[0], gap.get(i), np.log(r.y5_p75_earnings), np.log(r.y5_p50_earnings), np.log(r.y1_p50_earnings), np.log(r.y10_p50_earnings), np.log(r.y10_p75_earnings)))
    d = pd.DataFrame(rows, columns=["UNITID", "CIPCODE", "t7", "t1", "gap", "p75", "p50", "s1", "s10", "p75_10"])
    a = within(d.assign(spread=d["p75_10"] - d["s10"]), ["spread", "gap"])
    # How much of a school's own middle-to-top-quarter gap shows up inside a major.
    slope = lambda x: float((x["spread"] * x["gap"]).sum() / (x["gap"] ** 2).sum())
    tail = slope(a)
    half = a["UNITID"].isin(np.random.default_rng(SEED).permutation(a["UNITID"].unique())[::2])
    t = slope(a[half])
    b = within(d[d["UNITID"].isin(a.loc[~half, "UNITID"])].assign(est=lambda x: x["t7"] + t * x["gap"]), ["p75_10", "est", "t7"])
    ok = a[~half]
    held = {"tail_share_first_half": t, "spread_error_with": float(np.sqrt(((ok["spread"] - t * ok["gap"]) ** 2).mean())), "spread_error_without": float(np.sqrt((ok["spread"] ** 2).mean())),
            "top_quarter_correlation_without": corr(b["p75_10"], b["t7"])[0]}
    beta = growth_slope(g, nat, inst, params)
    c = within(d.assign(est=d["t7"] - beta * d["t1"]), ["s10", "s1", "est"])
    k = (c["s10"] * c["s1"]).sum() / (c["s1"] ** 2).sum()
    return tail, {"schools": int(d["UNITID"].nunique()), "programs": len(d), "tail_share": tail, **held, "top_quarter_correlation": corr(b["p75_10"], b["est"])[0],
                  "growth_correlation": corr(c["s10"] - k * c["s1"], c["est"])[0]}


def growth_slope(g, nat, inst, params):
    """Nationally, how much of a head start in year-1 pay is still there in year 7 (true values, so noise doesn't bias it)."""
    c = params.school + params.field + params.program
    return float(c[0, 3] / c[0, 0])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--old")
    ap.add_argument("--pseo")
    a = ap.parse_args()
    rng = np.random.default_rng(SEED)
    p, inst = load()
    nat = national(p)
    g = groups(p, nat)
    ranked = [s["id"] for s in json.loads((HERE / "universe.json").read_text()) if s["listed"]]
    params = fit_pay(g, nat, inst, rng, set(ranked))
    out = {"made": date.today().isoformat(), "withheld_majors": withheld(g, nat, inst, params, ranked, rng), "growth_slope": growth_slope(g, nat, inst, params)}
    if a.old:
        out["next_class"] = next_class(a.old, g, nat, inst, ranked, rng)
    if a.pseo:
        tail, out["census_pseo"] = pseo(a.pseo, g, nat, inst, params)
        (HERE / "calibration.json").write_text(json.dumps({"tail_share": round(tail, 3), "source": "Census PSEO, 10 years out, by validate.py"}) + "\n")
    rounded = json.loads(json.dumps(out), parse_float=lambda v: round(float(v), 3))
    (HERE.parents[1] / "docs/forge-ranking/validation.json").write_text(json.dumps(rounded, indent=1) + "\n")
    print(json.dumps(rounded, indent=1))


main()
