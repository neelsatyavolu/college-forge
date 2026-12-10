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

const num = (v) => (v !== "" && v != null && Number.isFinite(Number(v)) ? Number(v) : null);
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/**
 * Job quality per UNITID from College Scorecard field-of-study rows (bachelor's programs, CREDLEV 3): how a college's
 * graduates earn 1 and 4 years out relative to the national median for the same major (CIP code), as the ratio
 * exp(mean log ratio), weighting each program by its graduates with earnings. The two years are averaged. `se` is the
 * standard error of that mean on the ratio scale. Majors with fewer than MIN_PEERS colleges reporting are skipped.
 */
export const MIN_PEERS = 5;
export function jobQuality(rows) {
  const bach = rows.filter((r) => String(r.CREDLEV) === "3");
  const years = [["EARN_MDN_1YR", "EARN_COUNT_WNE_1YR"], ["EARN_MDN_4YR", "EARN_COUNT_WNE_4YR"]];
  const per = new Map(); // unitid → [{ mean, var, programs }] per year
  for (const [mdn, cnt] of years) {
    const byCip = new Map();
    for (const r of bach) {
      const v = num(r[mdn]);
      if (v && v > 0) byCip.set(r.CIPCODE, [...(byCip.get(r.CIPCODE) || []), v]);
    }
    const ref = new Map([...byCip].filter(([, xs]) => xs.length >= MIN_PEERS).map(([c, xs]) => [c, median(xs)]));
    const acc = new Map();
    for (const r of bach) {
      const v = num(r[mdn]), base = ref.get(r.CIPCODE);
      if (!v || !base) continue;
      const w = num(r[cnt]) || 1, a = acc.get(String(r.UNITID)) || [];
      acc.set(String(r.UNITID), [...a, { x: Math.log(v / base), w }]);
    }
    for (const [id, xs] of acc) {
      const W = xs.reduce((s, p) => s + p.w, 0), mean = xs.reduce((s, p) => s + p.w * p.x, 0) / W;
      const sd = Math.sqrt(xs.reduce((s, p) => s + p.w * (p.x - mean) ** 2, 0) / W);
      per.set(id, [...(per.get(id) || []), { mean, se: sd / Math.sqrt(xs.length), programs: xs.length }]);
    }
  }
  return new Map([...per].map(([id, ys]) => {
    const mean = ys.reduce((s, y) => s + y.mean, 0) / ys.length;
    const se = Math.sqrt(ys.reduce((s, y) => s + y.se ** 2, 0)) / ys.length;
    const value = Math.exp(mean);
    return [id, { value: Math.round(value * 10000) / 10000, se: Math.round(value * se * 10000) / 10000, programs: Math.max(...ys.map((y) => y.programs)) }];
  }));
}
