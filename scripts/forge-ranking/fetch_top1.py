# /// script
# requires-python = ">=3.10"
# ///
"""Share of each college's students who reached the top 1% -> top1.json (Opportunity Insights, one fixed study).

    python3 scripts/forge-ranking/fetch_top1.py

The figure is for students whose parents were in the middle fifth of incomes or higher, averaged over those three
fifths, so a college isn't credited for enrolling the richest families. Rows covering several campuses are skipped.
"""
import csv
import io
import json
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
URL = "https://opportunityinsights.org/wp-content/uploads/2018/04/mrc_table2.csv"
SYSTEMS = {2629, 3329, 1825, 3798}  # Rutgers, Penn State, Purdue, Washington: one row for all campuses

HARVARD = {166027: 129}  # filed under the study's own number, not the federal one


def main():
    req = urllib.request.Request(URL, headers={"User-Agent": "Mozilla/5.0"})
    rows = list(csv.DictReader(io.StringIO(urllib.request.urlopen(req, timeout=120).read().decode("utf-8", "replace"))))
    by_id = {int(r["super_opeid"]): r for r in rows if r["multi"] == "0"}
    fed = {int(r["UNITID"]): r for r in csv.DictReader(open(HERE / "data/schools.csv"))}
    out = {}
    for s in json.loads((HERE / "universe.json").read_text()):
        op = int(fed[s["id"]]["OPEID6"])
        r = by_id.get(HARVARD.get(s["id"], op))
        if r and op not in SYSTEMS and r["ktop1pc_cond_parq3"]:
            out[s["id"]] = {"top1": round(sum(float(r[f"ktop1pc_cond_parq{q}"]) for q in (3, 4, 5)) / 3, 5), "as": r["name"]}
    (HERE / "top1.json").write_text("{\n" + ",\n".join(f'"{k}": {json.dumps(v)}' for k, v in sorted(out.items())) + "\n}\n")
    listed = [s for s in json.loads((HERE / "universe.json").read_text()) if s["listed"]]
    print(len(out), "schools; ranked without one:", [s["name"] for s in listed if s["id"] not in out])


main()
