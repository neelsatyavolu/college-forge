/**
 * The Kickstart Ranking's colleges: U.S. News national universities ranked 100 or better and
 * liberal arts colleges ranked 50 or better (ties included), matched to College Scorecard rows.
 */

import { slugify } from "../rankings/usnews.mjs";

export const NATIONAL_CUTOFF = 100;
export const LAC_CUTOFF = 50;

/** Colleges from official-rankings.json `lists.usn` / `lists.lac` inside the cutoffs. */
export function selectUniverse(official) {
  const lists = (official && official.lists) || {};
  const pick = (list, cutoff) =>
    (lists[list] || [])
      .filter((e) => typeof e.rank === "number" && e.rank <= cutoff)
      .map((e) => ({ key: slugify(e.name), name: e.name, city: e.city || null, state: e.state || null, list, rank: e.rank }));
  return [...pick("usn", NATIONAL_CUTOFF), ...pick("lac", LAC_CUTOFF)];
}

const CAMPUS_TAIL = /[-–,]\s*(main campus|ann arbor|twin cities|urbana-champaign|chapel hill|madison|seattle campus|pittsburgh campus|college park|austin|columbus|university park|new brunswick|amherst|storrs|athens|boulder|west lafayette|college station|gainesville|davis|berkeley|los angeles|san diego|irvine|santa barbara|riverside|santa cruz|knoxville|tuscaloosa|lincoln|norman|columbia|lawrence|blacksburg)$/i;

/** Lowercased, accents and punctuation gone, "the"/"&" normalized, campus tail kept off. */
export function normName(s) {
  return String(s || "")
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(CAMPUS_TAIL, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(the)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * The Scorecard row for a college: an override by key wins; else rows in the same state whose
 * normalized name equals the college's, main campuses first. Returns null when none or several match.
 */
export function matchScorecard(entry, rows, overrides = {}) {
  const forced = overrides[entry.key];
  if (forced != null) return rows.find((r) => String(r.UNITID) === String(forced)) || null;
  const want = normName(entry.name);
  const hits = rows.filter((r) => (!entry.state || r.STABBR === entry.state) && normName(r.INSTNM) === want);
  if (hits.length === 1) return hits[0];
  const main = hits.filter((r) => String(r.MAIN) === "1");
  return main.length === 1 ? main[0] : null;
}

/** "www.cornell.edu/" or "https://newbrunswick.rutgers.edu" → "cornell.edu" / "rutgers.edu". */
export function domainOf(instUrl) {
  const raw = String(instUrl || "").trim();
  if (!raw) return null;
  try {
    const host = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`).hostname.toLowerCase();
    // The registrable domain: "newbrunswick.rutgers.edu" → "rutgers.edu", so every campus office counts.
    return host.split(".").slice(-2).join(".");
  } catch {
    return null;
  }
}
