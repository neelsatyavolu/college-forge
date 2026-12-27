# /// script
# requires-python = ">=3.10"
# ///
"""Download the College Scorecard release and keep only the columns the Forge ranking uses.

    uv run scripts/forge-ranking/fetch_scorecard.py [--from DIR]

The two files are found on https://collegescorecard.ed.gov/data/. Slim copies go to
scripts/forge-ranking/data/ (git-ignored). --from uses already unzipped CSVs in DIR.
"""
import csv
import io
import json
import re
import sys
import urllib.request
import zipfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
DATA = HERE / "data"
PAGE = "https://collegescorecard.ed.gov/data/"
HOST = "https://ed-public-download.scorecard.network/downloads/"
YEARS = ("1YR", "4YR", "5YR", "7YR")
FOS = ["UNITID", "OPEID6", "INSTNM", "CONTROL", "MAIN", "CIPCODE", "CIPDESC", "CREDLEV", "IPEDSCOUNT1", "IPEDSCOUNT2"] + [
    f"{c}_{y}" for y in YEARS for c in ("EARN_COUNT_NWNE", "EARN_COUNT_WNE", "EARN_MDN", "EARN_GT_THRESHOLD", "EARN_IN_STATE")
] + [f"EARN_{q}_{y}_NAT" for y in YEARS for q in ("MDN", "P25", "P75")]
INST = ["UNITID", "OPEID6", "INSTNM", "CITY", "STABBR", "CONTROL", "PREDDEG", "UGDS", "ADM_RATE", "C150_4"] + [
    f"MD_EARN_WNE_{y}" for y in YEARS] + [f"{q}_EARN_WNE_P10" for q in ("PCT25", "MD", "PCT75")] + [
    "TUITIONFEE_IN", "TUITIONFEE_OUT", "ROOMBOARD_ON", "ROOMBOARD_OFF", "BOOKSUPPLY", "OTHEREXPENSE_ON", "OTHEREXPENSE_OFF"]


def slim(rows, cols, out, keep):
    reader = csv.DictReader(rows)
    missing = [c for c in cols if c not in reader.fieldnames]
    if missing:
        raise SystemExit(f"The release no longer has: {missing}")
    n = 0
    with open(out, "w", newline="") as f:
        w = csv.writer(f)
        w.writerow(cols)
        for r in reader:
            if keep(r):
                w.writerow([r[c] for c in cols])
                n += 1
    print(f"{out.name}: {n} rows")


def download(url):
    with urllib.request.urlopen(url, timeout=300) as r:
        z = zipfile.ZipFile(io.BytesIO(r.read()))
    name = next(n for n in z.namelist() if n.endswith(".csv") and "__MACOSX" not in n)
    return io.TextIOWrapper(z.open(name), encoding="latin-1")


def main():
    DATA.mkdir(exist_ok=True)
    page = urllib.request.urlopen(urllib.request.Request(PAGE, headers={"User-Agent": "Mozilla/5.0"}), timeout=60).read().decode()
    files = {}
    for kind in ("Field-of-Study", "Institution"):
        m = re.search(re.escape(HOST) + rf"Most-Recent-Cohorts-{kind}_(\d{{8}})\.zip", page)
        if not m:
            raise SystemExit(f"No {kind} file on {PAGE}")
        files[kind] = {"url": m.group(0), "release": f"{m[1][4:]}-{m[1][:2]}-{m[1][2:4]}"}
    local = Path(sys.argv[sys.argv.index("--from") + 1]) if "--from" in sys.argv else None

    def rows(kind):
        if local:
            path = next(p for p in local.rglob(f"Most-Recent-Cohorts-{kind}.csv") if "__MACOSX" not in str(p))
            return open(path, encoding="latin-1")
        return download(files[kind]["url"])

    slim(rows("Field-of-Study"), FOS, DATA / "programs.csv", lambda r: r["CREDLEV"] == "3" and r["CONTROL"] != "Private, for-profit")
    slim(rows("Institution"), INST, DATA / "schools.csv", lambda r: r["PREDDEG"] == "3" and r["CONTROL"] != "3")
    (DATA / "release.json").write_text(json.dumps(files, indent=1))


main()
