# /// script
# requires-python = ">=3.10"
# ///
"""Which schools the Forge ranking covers, matched to College Scorecard ids -> universe.json.

    uv run scripts/forge-ranking/universe.py

Ranked: U.S. News national universities ranked 100 or better, Forbes schools ranked 150 or better, and Bentley
(added by the owner). Scored but not ranked ("listed": false): other schools students apply to, so an
application outside the list still gets a score and the place it would take.
"""
import csv
import json
import re
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
USN_TOP, FORBES_TOP = 100, 150
ADDED = {"Bentley University"}
EXTRA_USN, EXTRA_LAC, EXTRA_FORBES = 200, 100, 300
# Names the lists spell too differently from the federal file to match by rule: name -> UNITID.
IDS = {
    "Baruch College": 190512, "CUNY, The City College of New York": 190567, "CUNY, Queens College": 190664,
    "Cooper Union": 190372, "Pennsylvania State University--University Park": 214777,
    "The Pennsylvania State University--University Park": 214777, "University of Pittsburgh": 215293,
    "University of Washington": 236948, "Ohio State University--Columbus": 204796, "Virginia Tech": 233921,
    "Sewanee: The University of the South": 221519, "University of the South": 221519,
    "Columbia University": 190150, "Texas A&M University": 228723, "North Carolina State University": 199193,
    "University of Missouri": 178396, "The University of Oklahoma": 207500,
    "Iowa State University of Science and Technology": 153603, "University of South Carolina": 218663,
    "Saint Joseph's University": 215770, "St. John's University": 195809, "Florida A&M University": 133650,
    "Colorado State University": 126818, "United States Military Academy at West Point": 197036,
    "St. John's College": 163976, "SUNY--Geneseo": 196167, "Louisiana State University": 159391,
    "The Citadel": 217864, "University of Saint Thomas (MN)": 174914,
}
DROP = re.compile(r"\b(the|at|in|of|main campus|campus immersion|suny|cuny|campus|louisiana|science|art|advancement|and)\b")


def key(name):
    n = name.lower().replace("&", " and ").replace("saint ", "st ").replace("st. ", "st ")
    n = re.sub(r"[^a-z ]+", " ", n)
    return " ".join(DROP.sub(" ", n).split())


def main():
    official = json.loads((ROOT / "public/data/official-rankings.json").read_text())
    states = {}
    for rows in official["lists"].values():
        for r in rows:
            states.setdefault(r["name"], r.get("state"))
    fed = list(csv.DictReader(open(HERE / "data/schools.csv")))
    by_id = {int(r["UNITID"]): r for r in fed}
    by_key = {}
    for r in fed:
        by_key.setdefault(key(r["INSTNM"]), []).append(r)
    out, missed = [], []
    for s in official["extra"]["schools"]:
        usn, lac, forbes = s.get("usn"), s.get("lac"), s.get("forbes")
        listed = bool((usn and usn <= USN_TOP) or (forbes and forbes <= FORBES_TOP) or s["name"] in ADDED)
        if not listed and not ((usn and usn <= EXTRA_USN) or (lac and lac <= EXTRA_LAC) or (forbes and forbes <= EXTRA_FORBES)):
            continue
        row = by_id.get(IDS.get(s["name"], 0))
        if not row:
            hits = by_key.get(key(s["name"]), [])
            if len(hits) > 1 and states.get(s["name"]):
                hits = [h for h in hits if h["STABBR"] == states[s["name"]]]
            row = hits[0] if len(hits) == 1 else None
        if not row:
            missed.append((listed, s["name"]))
            continue
        out.append({"id": int(row["UNITID"]), "name": s["name"], "fed": row["INSTNM"], "city": row["CITY"], "state": row["STABBR"],
                    "listed": listed, "usn": usn, "lac": lac, "forbes": forbes})
    # One school the lists spell two ways ("CUNY--City College", "CUNY, The City College of New York") is one row.
    merged = {}
    for r in out:
        prev = merged.get(r["id"])
        if prev and any(prev[k] and r[k] for k in ("usn", "lac", "forbes")):
            raise SystemExit(f"Two different schools share a federal id: {prev['name']}, {r['name']}")
        merged[r["id"]] = {**r, "listed": r["listed"] or prev["listed"], **{k: prev[k] or r[k] for k in ("usn", "lac", "forbes")}} if prev else r
    out = list(merged.values())
    (HERE / "universe.json").write_text("[\n" + ",\n".join(json.dumps(r, ensure_ascii=False) for r in out) + "\n]\n")
    print(f"{sum(r['listed'] for r in out)} ranked, {sum(not r['listed'] for r in out)} scored only; no federal match: {missed}")
    if any(l for l, _ in missed):
        raise SystemExit("A ranked school has no federal id. Add it to IDS.")


main()
