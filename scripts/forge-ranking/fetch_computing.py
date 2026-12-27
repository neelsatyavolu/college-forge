# /// script
# requires-python = ">=3.10"
# ///
"""Find the colleges whose "general computing" degrees (CIP 11.01) are really information science or IT.

    uv run scripts/forge-ranking/fetch_computing.py [--from DIR]

College Scorecard publishes pay by 4-digit code, and 11.01 holds both computer science (11.0101) and information
technology and informatics (11.0103, 11.0104). IPEDS Completions counts the same degrees by 6-digit code, so it says
which one a college's 11.01 is. Writes computing.json: {college id: share of its 11.01 graduates in the information
codes}, for colleges where that is what the program is (INFO_SHARE). --from uses already downloaded C<year>_A.zip files in DIR.
"""
import csv
import io
import json
import sys
import urllib.request
import zipfile
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
URL = "https://nces.ed.gov/ipeds/datacenter/data/C{}_A.zip"
# The graduating classes behind the pay figures (1 to 7 years out in 2022-23); newer classes only for a college with
# fewer than MIN_GRADS 11.01 graduates in those, because a college can change what it files under the code.
PAY_CLASSES = range(2016, 2023)
NEWER = range(2023, 2025)
INFO = {"11.0103", "11.0104"}
MIN_GRADS = 10
INFO_SHARE = 2 / 3
# A college with no Computer Science (11.07) graduates may teach it under the general code, so there the information
# codes must be nearly everything before the program stops counting as computer science.
ONLY_INFO_SHARE = 0.95


def counts(year, folder):
    data = (folder / f"C{year}_A.zip").read_bytes() if folder else urllib.request.urlopen(URL.format(year), timeout=300).read()
    z = zipfile.ZipFile(io.BytesIO(data))
    names = sorted(n for n in z.namelist() if n.lower().endswith(".csv"))
    name = next((n for n in names if "_rv" in n.lower()), names[0])  # the revised file where there is one
    info, total, cs = Counter(), Counter(), Counter()
    for r in csv.DictReader(io.TextIOWrapper(z.open(name), encoding="utf-8-sig", errors="replace")):
        r = {k.strip(): v.strip().strip("'\"") for k, v in r.items() if k and v}
        if r["AWLEVEL"].lstrip("0") != "5" or r["MAJORNUM"] != "1" or not r["CIPCODE"].startswith(("11.01", "11.07")):
            continue
        n = int(r.get("CTOTALT", 0))
        if r["CIPCODE"].startswith("11.07"):
            cs[r["UNITID"]] += n
            continue
        total[r["UNITID"]] += n
        info[r["UNITID"]] += n * (r["CIPCODE"] in INFO)
    if not total:
        raise SystemExit(f"No 11.01 degrees in {name}")
    return info, total, cs


def main():
    folder = Path(sys.argv[sys.argv.index("--from") + 1]) if "--from" in sys.argv else None
    years = [*PAY_CLASSES, *NEWER]
    with ThreadPoolExecutor(4) as pool:
        got = dict(zip(years, pool.map(lambda y: counts(y, folder), years)))
    add = lambda ys, k: sum((got[y][k] for y in ys), Counter())
    (info, total), (new_info, new_total) = [(add(ys, 0), add(ys, 1)) for ys in (PAY_CLASSES, NEWER)]
    share = {i: s[i] / t[i] for s, t in ((new_info, new_total), (info, total)) for i in t if t[i] >= MIN_GRADS}
    cs = add(years, 2)
    out = {i: round(s, 2) for i, s in sorted(share.items()) if s >= (INFO_SHARE if cs[i] >= MIN_GRADS else ONLY_INFO_SHARE)}
    (HERE / "computing.json").write_text("{\n" + ",\n".join(f'"{i}": {s}' for i, s in out.items()) + "\n}\n")
    print(f"computing.json: {len(out)} of {len(share)} colleges")


if __name__ == "__main__":
    main()
