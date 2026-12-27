"""Read the slim Scorecard files (fetch_scorecard.py) into the arrays model.py works on."""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pandas as pd

from model import MEDIAN_VAR, School

HERE = Path(__file__).resolve().parent
DATA = HERE / "data"
PAY_YEARS = ["1YR", "4YR", "5YR", "7YR"]
# Not year 4: its counts of people not working, above a high school graduate and in state are still the 2014-16
# classes', while its headcount is the 2017-19 classes', so their ratio is about nobody (it passes 100% at 508 programs).
JOB_YEARS = ["1YR", "5YR"]
STAY_YEARS = ["1YR", "5YR", "7YR"]
P75_Z = 0.6745
# Broad fields, so a withheld major leans first on related ones (2-digit CIP -> field).
FIELDS = {"tech": ["11", "14", "15", "27", "40", "41", "30"], "business": ["52"], "health": ["51", "26", "31", "34"],
          "social": ["45", "42", "44", "43", "22", "05"], "education": ["13", "19"], "making": ["04", "10", "01", "03", "49", "46", "47"]}
FIELD_OF = {c: i for i, k in enumerate(FIELDS) for c in FIELDS[k]}
OTHER_FIELD = len(FIELDS)  # humanities, arts and communication


def load():
    p = pd.read_csv(DATA / "programs.csv", dtype={"CIPCODE": str, "OPEID6": str}, low_memory=False)
    names = {"UNITID", "OPEID6", "INSTNM", "CONTROL", "CIPCODE", "CIPDESC"}
    for c in p.columns:
        if c not in names:
            p[c] = pd.to_numeric(p[c], errors="coerce")
    p = p[p["UNITID"].notna()].assign(UNITID=lambda d: d["UNITID"].astype(int), CIPCODE=lambda d: d["CIPCODE"].str.zfill(4))
    p["grads"] = p[["IPEDSCOUNT1", "IPEDSCOUNT2"]].mean(axis=1).fillna(0)
    p["field"] = p["CIPCODE"].str[:2].map(FIELD_OF).fillna(OTHER_FIELD).astype(int)
    s = pd.read_csv(DATA / "schools.csv", low_memory=False)
    text = {"INSTNM", "CITY", "STABBR", "OPEID6"}
    for c in s.columns:
        if c not in text:
            s[c] = pd.to_numeric(s[c], errors="coerce")
    return p, s.set_index("UNITID")


def national(p: pd.DataFrame) -> pd.DataFrame:
    """Each major's national log pay (median, 75th percentile), pay spread and work rates, by CIP code."""
    main = p[p["MAIN"] == 1]
    out = {}
    for y in PAY_YEARS:
        g = p.groupby("CIPCODE")
        out[f"mdn_{y}"] = np.log(g[f"EARN_MDN_{y}_NAT"].max())
        out[f"p75_{y}"] = np.log(g[f"EARN_P75_{y}_NAT"].max())
        out[f"sd_{y}"] = (np.log(g[f"EARN_P75_{y}_NAT"].max()) - np.log(g[f"EARN_P25_{y}_NAT"].max())) / (2 * P75_Z)
    for y in JOB_YEARS:
        ok = main[main[f"EARN_COUNT_WNE_{y}"].notna() & main[f"EARN_COUNT_NWNE_{y}"].notna()]
        g = ok.groupby("CIPCODE")
        w, n = g[f"EARN_COUNT_WNE_{y}"].sum(), g[f"EARN_COUNT_NWNE_{y}"].sum()
        out[f"work_{y}"] = logit((w + 1) / (w + n + 2))
        ok = main[main[f"EARN_COUNT_WNE_{y}"].gt(0) & main[f"EARN_GT_THRESHOLD_{y}"].notna()]
        g = ok.groupby("CIPCODE")
        t, w = g[f"EARN_GT_THRESHOLD_{y}"].sum(), g[f"EARN_COUNT_WNE_{y}"].sum()
        out[f"above_{y}"] = logit((np.minimum(t, w) + 1) / (w + 2))  # disclosure noise can push t past w
    return fill_national(p, pd.DataFrame(out).reindex(sorted(p["CIPCODE"].unique())))


def fill_national(p: pd.DataFrame, nat: pd.DataFrame) -> pd.DataFrame:
    """A national figure the government doesn't publish: the middle of the major's own programs, weighted by graduates.

    Program medians sit a little off the official figure, so the usual gap between the two (measured on majors with
    both) is added. Missing spreads take the typical spread of all majors.
    """
    out = nat.copy()
    main = p[p["MAIN"] == 1]
    for y in PAY_YEARS:
        ok = main[main[f"EARN_MDN_{y}"].gt(0) & main[f"EARN_COUNT_WNE_{y}"].gt(0)]
        own = (np.log(ok[f"EARN_MDN_{y}"]) * ok[f"EARN_COUNT_WNE_{y}"]).groupby(ok["CIPCODE"]).sum() / ok.groupby("CIPCODE")[f"EARN_COUNT_WNE_{y}"].sum()
        own = own.reindex(out.index)
        out[f"mdn_{y}"] = out[f"mdn_{y}"].fillna(own + (out[f"mdn_{y}"] - own).median())
        out[f"sd_{y}"] = out[f"sd_{y}"].fillna(out[f"sd_{y}"].median())
    # Majors too new for the later years (data science): carry the known years forward at the typical major's growth.
    med = out[[f"mdn_{y}" for y in PAY_YEARS]]
    level = (med - med.median()).mean(axis=1)
    for y in PAY_YEARS:
        out[f"mdn_{y}"] = out[f"mdn_{y}"].fillna(level + med[f"mdn_{y}"].median())
    # No college publishes a figure at all: the middle of the majors in the same 2-digit family, else of all majors.
    # base_sd is how far majors really sit from that middle, so these estimates carry a wide range.
    family = out.index.str[:2]
    med = out[[f"mdn_{y}" for y in PAY_YEARS]]
    center = med.groupby(family).transform("median").fillna(med.median())
    out["base_sd"] = np.where(med["mdn_4YR"].isna(), float((med["mdn_4YR"] - center["mdn_4YR"]).std()), 0.0)
    for y in PAY_YEARS:
        out[f"mdn_{y}"] = out[f"mdn_{y}"].fillna(center[f"mdn_{y}"])
        out[f"p75_{y}"] = out[f"p75_{y}"].fillna(out[f"mdn_{y}"] + P75_Z * out[f"sd_{y}"])
    return out


def logit(p):
    return np.log(p / (1 - p))


def expit(x):
    return 1 / (1 + np.exp(-x))


# The school-wide figure for this year also counts people who earned graduate degrees: unlike the other years it rises
# with a school's share of them (correlation 0.33 with the gap to its bachelor's programs' pay, against -0.11 and -0.13).
MIXED_YEAR = "4YR"


def pay_school(d: pd.DataFrame, nat: pd.DataFrame, inst=None, years=PAY_YEARS) -> School:
    n = nat.loc[d["CIPCODE"]]
    y = np.column_stack([np.log(d[f"EARN_MDN_{h}"]) - n[f"mdn_{h}"].to_numpy() for h in years]).astype(float)
    size = np.column_stack([d[f"EARN_COUNT_WNE_{h}"] for h in years]).astype(float)
    sd = np.column_stack([n[f"sd_{h}"] for h in years]).astype(float)
    y[~(size > 0)] = np.nan
    noise = MEDIAN_VAR * np.where(np.isfinite(sd), sd, np.nanmedian(sd) if np.isfinite(sd).any() else 0.5) ** 2 / np.where(size > 0, size, 1)
    w = d["grads"].to_numpy(float) + 0.5
    w = w / w.sum()
    wide = None
    if inst is not None:
        inst = {**inst.to_dict(), f"MD_EARN_WNE_{MIXED_YEAR}": np.nan}
        mix = np.array([np.nansum(w * n[f"mdn_{h}"].to_numpy()) / w[np.isfinite(n[f"mdn_{h}"].to_numpy())].sum() if np.isfinite(n[f"mdn_{h}"].to_numpy()).any() else np.nan for h in years])
        wide = np.log(np.array([inst.get(f"MD_EARN_WNE_{h}", np.nan) for h in years], float)) - mix
    return School(d["field"].to_numpy(), y, noise, w, wide)


def rate_school(d: pd.DataFrame, nat: pd.DataFrame, kind: str) -> School:
    """Working (of those not in school) or earning more than a high school graduate (of those working), on the log-odds scale."""
    n = nat.loc[d["CIPCODE"]]
    ys, vs = [], []
    for h in JOB_YEARS:
        won = d[f"EARN_COUNT_WNE_{h}"] if kind == "work" else d[f"EARN_GT_THRESHOLD_{h}"]
        tot = d[f"EARN_COUNT_WNE_{h}"] + d[f"EARN_COUNT_NWNE_{h}"] if kind == "work" else d[f"EARN_COUNT_WNE_{h}"]
        won, tot, base = won.to_numpy(float), tot.to_numpy(float), n[f"{kind}_{h}"].to_numpy(float)
        p0 = expit(base)
        ok = np.isfinite(won) & (tot > 0) & np.isfinite(base)
        won, tot = np.minimum(won, tot), np.where(ok, tot, 1)
        # A few pseudo-graduates at the national rate keep 0% and 100% finite.
        rate = (won + 4 * p0) / (tot + 4)
        ys.append(np.where(ok, logit(np.clip(rate, 1e-4, 1 - 1e-4)) - base, np.nan))
        vs.append(np.where(ok, 1 / ((tot + 4) * np.clip(p0 * (1 - p0), 1e-3, None)), 1.0))
    return School(d["field"].to_numpy(), np.column_stack(ys), np.column_stack(vs))


def majors():
    return json.loads((HERE / "majors.json").read_text())
