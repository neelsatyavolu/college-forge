# /// script
# requires-python = ">=3.10"
# dependencies = ["curl_cffi>=0.7"]
# ///
"""Campus-life grades from each school's public Niche profile -> niche.json.

    uv run scripts/forge-ranking/fetch_niche.py [--all]

Only schools without grades are fetched unless --all is given. Each entry keeps the page it came from and the
date. A page counts only when its name and state match the school.
"""
import html
import json
import re
import sys
import time
from datetime import date
from pathlib import Path

from curl_cffi import requests

HERE = Path(__file__).resolve().parent
OUT = HERE / "niche.json"
# One page at a time, slowly; the first refusal ends the run (Niche limits how fast it may be read).
DELAY_S = 12
WANT = {"Campus": "campus", "Dorms": "dorms", "Campus Food": "food"}
# Pages whose address can't be built from the school's name: UNITID -> slug.
SLUGS = json.loads((HERE / "niche-slugs.json").read_text()) if (HERE / "niche-slugs.json").exists() else {}



def candidates(s):
    names = [s["name"], s["name"].replace("--", " "), s["name"].split("--")[0], s["fed"], s["fed"].replace("-", " "), s["fed"].split("-")[0]]
    names += [n.replace(", ", " ") for n in names] + [n.replace("--", " - ").replace(", ", " - ") for n in names]
    names += [re.sub(r"^The ", "", n) for n in names]
    out = [SLUGS[str(s["id"])]] if str(s["id"]) in SLUGS else []
    for n in names:
        slug = re.sub(r"[^a-z0-9-]", "", re.sub(r"\s+", "-", n.lower().replace("&", "and").strip()))
        for v in (slug, re.sub(r"-{2,}", "-", slug)):
            if v not in out:
                out.append(v)
    return out


def words(n):
    return set(re.sub(r"[^a-z ]+", " ", n.lower().replace("&", " and ").replace("saint", "st")).split()) - {"the", "of", "at", "in", "and", "campus", "main", "suny", "cuny", "immersion"}


def parse(page):
    """(name, state, {campus, dorms, food}) from a profile page's report card."""
    title = html.unescape((re.search(r"<title[^>]*>(.*?)</title>", page, re.S) or [None, ""])[1])
    title = re.split(r" - Niche| \| |: | Reviews| - 20", title)[0].strip()
    text = re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", re.sub(r"<(script|style).*?</\1>", " ", page, flags=re.S))))
    state = (re.search(r"MAIN CAMPUS [^,]{2,60} , ([A-Z]{2}) \d{5}", text) or [None, None])[1]
    grades = {}
    for label, k in WANT.items():
        m = re.search(rf"(?<![A-Za-z]){label} grade ([A-DF])( minus|\+| plus)?(?= )", text)
        if m:
            grades[k] = m[1] + {" minus": "-", "+": "+", " plus": "+"}.get(m[2] or "", "")
    return title, state, grades


def fetch(s):
    tried = []
    for slug in candidates(s):
        url = f"https://www.niche.com/colleges/{slug}/"
        try:
            r = requests.get(url, impersonate="chrome", timeout=30)
        except Exception as e:
            tried.append(f"{slug}: {type(e).__name__}")
            continue
        finally:
            time.sleep(DELAY_S)
        if r.status_code in (403, 429):
            raise PermissionError(url)
        if r.status_code != 200:
            tried.append(f"{slug}: {r.status_code}")
            continue
        title, state, grades = parse(r.text)
        same = len(words(title) & (words(s["name"]) | words(s["fed"]))) >= max(1, len(words(title)) - 1)
        if not same or (state and state != s["state"]):
            tried.append(f"{slug}: is {title}, {state}")
            continue
        if "campus" not in grades:
            tried.append(f"{slug}: no grades")
            continue
        return s, {**grades, "url": url, "checked": date.today().isoformat()}, tried
    return s, None, tried


def main():
    schools = json.loads((HERE / "universe.json").read_text())
    have = json.loads(OUT.read_text()) if OUT.exists() else {}
    todo = [s for s in schools if "--all" in sys.argv or str(s["id"]) not in have]
    todo.sort(key=lambda s: not s["listed"])
    for s in todo:
        try:
            _, got, tried = fetch(s)
        except PermissionError as e:
            print(f"Niche refused {e}. Stopped; run again later.")
            break
        if got:
            have[str(s["id"])] = got
        else:
            print(("RANKED " if s["listed"] else "") + s["name"], s["id"], tried[:5])
    OUT.write_text("{\n" + ",\n".join(f'"{k}": {json.dumps(v, ensure_ascii=False)}' for k, v in sorted(have.items(), key=lambda x: int(x[0]))) + "\n}\n")
    print(f"{len(have)} of {len(schools)} schools have grades")


main()
