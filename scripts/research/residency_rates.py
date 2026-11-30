# /// script
# requires-python = ">=3.10"
# dependencies = ["curl_cffi>=0.7", "openpyxl>=3.1"]
# ///
"""In-state and out-of-state admission rates for public universities, from Common Data Set section C1.

Since 2025-26 the CDS C1 table splits first-time, first-year applicants and admits by residency
(in-state, out-of-state, international, unknown). This reads that table from each school's own CDS
file and saves a `residency_admit_rate` fact in lib/school-research/<slug>.json, which the chance
estimate (lib/odds-model.ts) uses as a public school's starting rate.

    uv run scripts/research/residency_rates.py <slug> [<slug> ...]            # print what it found
    uv run scripts/research/residency_rates.py --write <slug> [<slug> ...]    # and save it

The CDS file is the school's admit_rate source unless URLS below names another (when admit_rate
cites a page that isn't the CDS). Nothing is saved for a school whose table can't be read or
fails the checks; fix its URL in URLS and rerun.
"""
import datetime
import io
import json
import os
import re
import subprocess
import sys
import tempfile

from curl_cffi import requests

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
RESEARCH = os.path.join(ROOT, "lib", "school-research")
FIRECRAWL = os.path.expanduser("~/.cargo/bin/firecrawl-local")
CYCLE = "2025-26"

# Schools whose admit_rate source isn't the CDS file itself: the CDS to read instead.
URLS: dict[str, str] = {}

# Schools whose CDS table reads but can't be trusted; recheck these by hand each year.
SKIP: dict[str, str] = {
    "north-carolina-state-university": "2025-26 CDS C1 has out-of-state and international swapped (21,852 international applicants, 745 enrolled)",
    "university-of-illinois-urbana-champaign": "2025-26 CDS answer sheet labels are shifted (more in-state admits than applicants)",
}

NUM = re.compile(r"\d[\d,]*")
# Points the split's overall rate may differ from the published admit_rate (rounding, a later update).
TOLERANCE = 2.5


def download(url: str, verify: bool = True) -> tuple[bytes, str]:
    r = requests.get(url, impersonate="chrome", timeout=60, allow_redirects=True, verify=verify)
    r.raise_for_status()
    return r.content, r.headers.get("content-type", "").lower()


def pdf_text(data: bytes) -> str:
    with tempfile.NamedTemporaryFile(suffix=".pdf") as f:
        f.write(data)
        f.flush()
        out = subprocess.run(["pdftotext", "-layout", f.name, "-"], capture_output=True, text=True, timeout=120)
    return out.stdout


def xlsx_text(data: bytes) -> str:
    from openpyxl import load_workbook

    wb = load_workbook(io.BytesIO(data), read_only=True, data_only=True)
    lines = []
    for ws in wb.worksheets:
        for row in ws.iter_rows(values_only=True):
            cells = [str(c).strip() for c in row if c is not None and str(c).strip()]
            if cells:
                lines.append("   ".join(cells))
    return "\n".join(lines)


def html_text(url: str) -> str:
    env = {**os.environ, "FIRECRAWL_CLOUD": "off"}
    out = subprocess.run([FIRECRAWL, "scrape", "--markdown", "--public-only", url], capture_output=True, text=True, timeout=120, env=env)
    return out.stdout


def document_text(url: str) -> str:
    try:
        data, kind = download(url)
    except Exception:
        # Some university hosts send incomplete certificate chains. Read the public file anyway: the
        # numbers must still reproduce the school's published overall rate (see rates()).
        try:
            data, kind = download(url, verify=False)
        except Exception:
            return html_text(url)
    if data[:4] == b"%PDF" or "pdf" in kind:
        return pdf_text(data)
    if data[:2] == b"PK" or "spreadsheet" in kind or url.lower().endswith(".xlsx"):
        return xlsx_text(data)
    return html_text(url)


def residency_block(text: str) -> list[str]:
    """The lines of the C1 residency table: from its header (naming in-state and out-of-state
    columns, possibly wrapped over two lines) to the next section. The by-sex table above it has the
    same row labels, so rows are only read from here."""
    lines = text.splitlines()
    for i, line in enumerate(lines):
        head = " ".join(lines[i:i + 2]).lower()
        if re.search(r"in[- ]?state", line, re.I) and re.search(r"out[- ]?of", head) and not re.search(r"tuition|\$", head):
            block = []
            for nxt in lines[i:i + 25]:
                if re.search(r"\bC2\b|wait[- ]?list", nxt, re.I):
                    break
                block.append(nxt)
            if any("applied" in b.lower() for b in block):
                return block
    return []


def row_numbers(lines: list[str], verb: str) -> list[int] | None:
    """The row for `verb` ("applied" or "admitted"): three or more numbers after the phrase."""
    for line in lines:
        i = line.lower().find(verb)
        if i < 0:
            continue
        nums = [int(n.replace(",", "")) for n in NUM.findall(line[i:])]
        if len(nums) >= 3:
            return nums
    return None


def adds_up(row: list[int]) -> bool:
    """In, out, international[, unknown], total: the parts must sum to the total when one is given."""
    near = lambda a, b: abs(a - b) <= max(2, b // 200)
    if len(row) < 4:
        return True
    # A fourth number that is tiny is the unknown-residency column, with no total printed after it.
    unknown_only = len(row) == 4 and row[3] <= sum(row[:3]) // 100
    return unknown_only or near(sum(row[:3]), row[3]) or (len(row) >= 5 and near(sum(row[:4]), row[4]))


def table_rates(text: str) -> dict | None:
    """The printed C1 table: a row each for applied and admitted, columns in-state, out-of-state,
    international, unknown, total. Rows labeled "(degree-seeking)" belong to this table only."""
    lines = residency_block(text) + [l for l in text.splitlines() if "(degree-seeking) who" in l.lower()]
    applied, admitted = row_numbers(lines, "applied"), row_numbers(lines, "admitted")
    if not applied or not admitted or not adds_up(applied) or not adds_up(admitted):
        return None
    return {"app": applied[:3], "adm": admitted[:3]}


SHEET_ROW = re.compile(r"C\.\d+\s+Total first-time, first-year who (applied|were admitted)\s+(\d[\d,]*).*?\b(In-State|Out-of-State|Nonresidents)\b")


def sheet_rates(text: str) -> dict | None:
    """The CDS answer-sheet spreadsheet: one value per row, labeled with its residency."""
    cells: dict[tuple[str, str], int] = {}
    for m in SHEET_ROW.finditer(text):
        cells.setdefault((m.group(1), m.group(3)), int(m.group(2).replace(",", "")))
    cols = ("In-State", "Out-of-State", "Nonresidents")
    if not all(("applied", c) in cells and ("were admitted", c) in cells for c in cols[:2]):
        return None
    return {"app": [cells.get(("applied", c), 0) for c in cols], "adm": [cells.get(("were admitted", c), 0) for c in cols]}


def rates(text: str, published: float | None) -> dict | None:
    found = table_rates(text) or sheet_rates(text)
    if not found:
        return None
    (app_in, app_out, app_intl), (adm_in, adm_out, adm_intl) = found["app"], found["adm"]
    if min(app_in, app_out) <= 0 or adm_in > app_in or adm_out > app_out or adm_intl > app_intl:
        return None
    # The split must reproduce the school's published overall rate, or the table was misread.
    overall = 100 * (adm_in + adm_out + adm_intl) / (app_in + app_out + app_intl)
    if published is not None and abs(overall - published) > TOLERANCE:
        print(f"  split implies {overall:.1f}% overall, published {published}%", file=sys.stderr)
        return None
    return {"app_in": app_in, "app_out": app_out, "adm_in": adm_in, "adm_out": adm_out}


def value_of(r: dict) -> str:
    pct = lambda a, b: f"{100 * a / b:.1f}%"
    return (
        f"In-state {pct(r['adm_in'], r['app_in'])} ({r['adm_in']:,} of {r['app_in']:,}), "
        f"out-of-state {pct(r['adm_out'], r['app_out'])} ({r['adm_out']:,} of {r['app_out']:,}); "
        f"first-time first-year, Fall 2025 entry, CDS {CYCLE} C1"
    )


def save_fact(path: str, fact: dict) -> None:
    """Writes the fact right after admit_rate, keeping the file's own layout so the diff shows only the
    new fact: one fact per line, or plain JSON indented by 1 or 2 spaces. Replaces an earlier residency_admit_rate."""
    with open(path) as f:
        original = f.read()
    lines = [l for l in original.split("\n") if '"key": "residency_admit_rate"' not in l]
    at = next((i for i, l in enumerate(lines) if '"key": "admit_rate"' in l and l.rstrip().endswith("},")), None)
    if at is not None:
        indent = lines[at][: len(lines[at]) - len(lines[at].lstrip())]
        body = json.dumps(fact, ensure_ascii=False, separators=(", ", ": "))
        text = "\n".join(lines[: at + 1] + [f"{indent}{{ {body[1:-1]} }},"] + lines[at + 1 :])
    else:
        doc = json.loads(original)
        tail = "\n" if original.endswith("\n") else ""
        width = next((w for w in (1, 2) if json.dumps(doc, indent=w, ensure_ascii=False) + tail == original), None)
        if width is None:
            raise ValueError(f"{path}: unfamiliar layout; add residency_admit_rate by hand")
        facts = [x for x in doc["facts"] if x["key"] != "residency_admit_rate"]
        pos = next((i + 1 for i, x in enumerate(facts) if x["key"] == "admit_rate"), len(facts))
        text = json.dumps({**doc, "facts": facts[:pos] + [fact] + facts[pos:]}, indent=width, ensure_ascii=False) + tail
    json.loads(text)  # still valid JSON
    with open(path, "w") as f:
        f.write(text)


def run(slug: str, write: bool) -> bool:
    path = os.path.join(RESEARCH, f"{slug}.json")
    with open(path) as f:
        doc = json.load(f)
    admit = next((x for x in doc["facts"] if x["key"] == "admit_rate"), None)
    if slug in SKIP:
        print(f"{slug}: skipped: {SKIP[slug]}", file=sys.stderr)
        return False
    url = URLS.get(slug) or (admit or {}).get("sourceUrl")
    if not url:
        print(f"{slug}: no CDS URL", file=sys.stderr)
        return False
    try:
        published = re.match(r"\s*(\d+(?:\.\d+)?)\s*%", (admit or {}).get("value", ""))
        found = rates(document_text(url), float(published.group(1)) if published else None)
    except Exception as e:  # one school's broken link shouldn't stop the rest
        print(f"{slug}: could not read {url}: {e}", file=sys.stderr)
        return False
    if not found:
        print(f"{slug}: no residency table in {url}", file=sys.stderr)
        return False
    value = value_of(found)
    print(f"{slug}: {value}")
    if write:
        fact = {"key": "residency_admit_rate", "value": value, "sourceUrl": url, "checkedAt": datetime.date.today().isoformat(), "cycle": CYCLE, "thirdParty": False}
        save_fact(path, fact)
    return True


def main() -> int:
    args = sys.argv[1:]
    write = "--write" in args
    slugs = [a for a in args if not a.startswith("--")]
    if not slugs:
        print(__doc__, file=sys.stderr)
        return 1
    ok = sum(run(s, write) for s in slugs)
    print(f"{ok} of {len(slugs)} read", file=sys.stderr)
    return 0 if ok == len(slugs) else 2


if __name__ == "__main__":
    sys.exit(main())
