/**
 * Kickstart Ranking scoring (docs/kickstart/METHODOLOGY.md). Pure: universe + facts in, ranking out.
 *
 * Measures: quality (federal: what graduates earn 1 and 4 years out relative to graduates of the same major at
 * other colleges), outcome (career outcome rate), internship (share with an internship), launch (federal: share of
 * completers working or enrolled 1 and 3 years out), coop (structured work experience level), funding (funded
 * internships level). Weights are fixed here and never tuned to results.
 */

/**
 * Scored measures; job quality counts double. Renormalized to 100 over the measures in use (with internship below
 * coverage: quality 50, outcome 25, launch 25).
 */
export const WEIGHTS = { quality: 25, outcome: 12.5, internship: 50 / 3, launch: 12.5 };
export const GROUPS = { outcomes: ["quality", "outcome", "internship", "launch"] };
/**
 * Programs shown with their sources but not scored (user decision, 2026-12-10): the 0 / ½ / 1 levels are too coarse
 * to rank on (½ covers both a university-wide co-op and one major's internship requirement), and they are inputs to
 * the outcomes already scored.
 */
export const SHOWN = ["coop", "funding"];
/** Measures from federal records: every college with federal data has them, so they need no coverage check. */
const FEDERAL = ["quality", "launch"];
export const MIN_COVERAGE = 0.7;
export const MIN_CLASS_YEAR = 2023;
export const MAX_WINDOW_MONTHS = 12;
export const MIN_KNOWLEDGE_RATE = 0.5;
/** Reporting graduates assumed when a report states neither n nor class size. */
export const FALLBACK_N = 300;
const MEASURES = [...Object.keys(WEIGHTS), ...SHOWN];

/** True when the URL's host is `domain` (a string, or a list of a college's domains) or one of its subdomains. */
export function isOfficial(url, domain) {
  const list = (Array.isArray(domain) ? domain : [domain]).filter(Boolean);
  if (!list.length) return false;
  try {
    const host = new URL(url).hostname.toLowerCase();
    return list.some((d) => host === d || host.endsWith(`.${d}`));
  } catch {
    return false;
  }
}

const isRate = (v) => typeof v === "number" && v >= 0 && v <= 1;

/** Knowledge rate assumed when a report doesn't state one. */
export const ASSUMED_KNOWLEDGE_RATE = 0.5;
/** A published rate that misses a timing or reporting rule counts this much (it is pulled further toward the mean). */
export const PARTIAL_FACTOR = 0.5;

/** True when the report meets the year, window and knowledge-rate rules. */
export function meetsRules(r) {
  return !!r && r.classYear >= MIN_CLASS_YEAR && r.windowMonths >= 1 && r.windowMonths <= MAX_WINDOW_MONTHS
    && r.knowledgeRate >= MIN_KNOWLEDGE_RATE && r.knowledgeRate <= 1;
}

/** The outcome-rate figure when its report meets the year, window and knowledge-rate rules, else null. */
export function usableOutcome(f) {
  const r = f && f.report, o = f && f.outcome;
  if (!o || !isRate(o.value) || !meetsRules(r)) return null;
  return { value: o.value, kr: r.knowledgeRate, n: reportN(r), url: o.url || r.url, quote: o.quote ?? null, classYear: r.classYear, windowMonths: r.windowMonths };
}

/**
 * Any published outcome rate measured after graduation. One that misses a rule (no stated knowledge rate, an unstated
 * window, an older class) is kept as `partial`; a rate of plans at graduation (window 0) is not used at all. A partial's
 * weight toward its own value is the knowledge rate (assumed 0.5 when unstated) times PARTIAL_FACTOR, so it is pulled
 * further toward the mean than a figure that meets every rule.
 */
export function publishedOutcome(f) {
  const full = usableOutcome(f);
  if (full) return full;
  const r = (f && f.report) || {}, o = f && f.outcome;
  if (!o || !isRate(o.value) || !r.url) return null;
  // Plans at graduation (window 0) are not comparable: many graduates are still searching then. Estimate instead.
  if (r.windowMonths === 0) return null;
  const kr = r.knowledgeRate > 0 && r.knowledgeRate <= 1 ? r.knowledgeRate : ASSUMED_KNOWLEDGE_RATE;
  return { value: o.value, kr: kr * PARTIAL_FACTOR, n: reportN(r), url: o.url || r.url, quote: o.quote ?? null, classYear: r.classYear, windowMonths: r.windowMonths, partial: true };
}

function reportN(r) {
  if (r && r.n > 0) return r.n;
  if (r && r.classSize > 0 && r.knowledgeRate > 0) return Math.round(r.classSize * r.knowledgeRate);
  return FALLBACK_N;
}

const level = (l) => (l && [0, 0.5, 1].includes(l.level) ? { value: l.level, url: l.url ?? null, quote: l.quote ?? null } : null);

/** Federal launch check: mean share of completers working or enrolled 1 and 3 years out (whichever exist). */
function launchOf(c) {
  const parts = [[c.wne1, c.nwne1], [c.wne, c.nwne]].filter(([w, n]) => w != null && n != null && w + n > 0);
  if (!parts.length) return null;
  return { value: parts.reduce((a, [w, n]) => a + w / (w + n), 0) / parts.length, n: parts.reduce((a, [w, n]) => a + w + n, 0) };
}

/** Raw measure values for one row. `inherit` supplies launch and pipeline for sub-schools. */
function rawMeasures(f, college, inherit) {
  const m = {};
  const o = publishedOutcome(f);
  if (o) m.outcome = o;
  const i = f && f.internship;
  if (i && isRate(i.value)) m.internship = { value: i.value, n: reportN(f.report), url: i.url || f.report?.url || null, quote: i.quote ?? null };
  if (inherit) {
    for (const k of FEDERAL) if (inherit[k]) m[k] = inherit[k];
  } else {
    const l = launchOf(college);
    if (l) m.launch = l;
    const q = college.quality;
    if (q && q.value > 0) m.quality = { value: q.value, se: q.se, programs: q.programs };
  }
  for (const k of ["coop", "funding"]) {
    const own = level(f && f[k]);
    if (own) m[k] = own;
    else if (inherit && inherit[k]) m[k] = inherit[k];
  }
  return m;
}

/** Fixed weights with any dropped measure's weight spread over the used ones in its group. */
function effectiveWeights(used) {
  const out = {};
  for (const members of Object.values(GROUPS)) {
    const total = members.reduce((a, k) => a + WEIGHTS[k], 0);
    const live = members.filter((k) => used.includes(k));
    const liveTotal = live.reduce((a, k) => a + WEIGHTS[k], 0);
    for (const k of live) out[k] = (WEIGHTS[k] * total) / liveTotal;
  }
  const sum = Object.values(out).reduce((a, b) => a + b, 0);
  return Object.fromEntries(Object.entries(out).map(([k, w]) => [k, (w * 100) / sum]));
}

const meanOf = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const sdOf = (xs, m) => Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length) || 1;

/** Seeded uniform [0,1) (mulberry32) and a standard normal from it. */
function rng(seed) {
  let a = seed >>> 0;
  const u = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u());
}

const SAMPLED = ["outcome", "internship", "launch"];
/** Rates stay within 0–1; job quality is a ratio and only stays positive. */
const clamp = (k, v) => (k === "quality" ? Math.max(0.01, v) : Math.min(1, Math.max(0, v)));
/** Fewest reporting colleges needed to fit an estimate from the launch check; below it, the mean is used. */
export const MIN_FIT = 8;

/** Mean squared leave-one-out error of predicting y by the mean of the others vs. by a line fitted on the others. */
function looErrors(pts) {
  let mean = 0, line = 0;
  pts.forEach((p, i) => {
    const rest = pts.filter((_, j) => j !== i);
    const mu = meanOf(rest.map((q) => q[1]));
    const f = fitLine(rest);
    mean += (p[1] - mu) ** 2;
    line += (p[1] - f.a - f.b * p[0]) ** 2;
  });
  return { mean: mean / pts.length, line: line / pts.length };
}

/** Least-squares y = a + b·x and its residual SD. */
function fitLine(pts) {
  const mx = meanOf(pts.map((p) => p[0])), my = meanOf(pts.map((p) => p[1]));
  const sxx = pts.reduce((a, [x]) => a + (x - mx) ** 2, 0);
  const b = sxx ? pts.reduce((a, [x, y]) => a + (x - mx) * (y - my), 0) / sxx : 0;
  const a = my - b * mx;
  const sd = Math.sqrt(pts.reduce((acc, [x, y]) => acc + (y - a - b * x) ** 2, 0) / Math.max(1, pts.length - 2));
  return { a, b, sd };
}

/**
 * Scores every college and sub-school, ranking all colleges. A measure a college lacks is estimated from colleges that
 * have it: for report and program measures, from the federal launch check by least squares (the mean when the college
 * has no federal data or fewer than MIN_FIT colleges have both); for the launch check, the mean. Estimates are flagged
 * and carry their residual error into the rank range. Means, SDs and the shrinkage target come from published figures
 * of college rows only; sub-schools never change college statistics or ranks.
 */
export function scoreAll(universe, facts, { draws = 2000, seed = 1 } = {}) {
  const fx = (facts && facts.colleges) || {};
  const base = universe.colleges.map((c) => ({ c, f: fx[c.key] || {}, m: rawMeasures(fx[c.key] || {}, c, null) }));

  // Coverage is measured among colleges that publish a usable outcomes report.
  const reporters = base.filter((b) => b.m.outcome || b.m.internship);
  const coverage = (k) => reporters.filter((b) => b.m[k]).length / (reporters.length || 1);
  const used = Object.keys(WEIGHTS).filter((k) => FEDERAL.includes(k) ? base.some((b) => b.m[k]) : reporters.length > 0 && coverage(k) >= MIN_COVERAGE);
  const weights = effectiveWeights(used);

  const outcomeVals = base.filter((b) => b.m.outcome).map((b) => b.m.outcome.value);
  const outcomeMean = outcomeVals.length ? meanOf(outcomeVals) : 0;
  const adjust = (k, v, meas) => (k === "outcome" && meas.kr != null ? meas.kr * v + (1 - meas.kr) * outcomeMean : v);
  const stats = Object.fromEntries(used.map((k) => {
    const xs = base.filter((b) => b.m[k]).map((b) => adjust(k, b.m[k].value, b.m[k]));
    const mu = meanOf(xs);
    return [k, { mu, sd: sdOf(xs, mu) }];
  }));

  // Estimate what each college lacks.
  const fits = Object.fromEntries(used.filter((k) => !FEDERAL.includes(k)).map((k) => {
    const pts = base.filter((b) => b.m[k] && b.m.launch).map((b) => [b.m.launch.value, adjust(k, b.m[k].value, b.m[k])]);
    // The fitted line is used only when it predicts held-out colleges better than their mean does.
    if (pts.length < MIN_FIT) return [k, null];
    const loo = looErrors(pts);
    return [k, loo.line < loo.mean ? { ...fitLine(pts), loo } : null];
  }));
  for (const b of base) {
    for (const k of used) {
      if (b.m[k]) continue;
      const fit = fits[k], x = b.m.launch && !b.m.launch.estimated ? b.m.launch.value : null;
      const value = fit && x != null ? clamp(k, fit.a + fit.b * x) : stats[k].mu;
      const se = fit && x != null ? fit.sd : stats[k].sd;
      b.m[k] = { value, se, estimated: true, kr: 1 };
    }
    b.subs = (b.f.schools || []).map((s) => {
      const sf = { ...s, report: { ...(b.f.report || {}), ...(s.report || {}) } };
      return { name: s.name, match: (s.match || []).map((w) => String(w).toLowerCase()), m: rawMeasures(sf, b.c, b.m) };
    });
  }

  const raw = (m, values) => {
    let s = 0, w = 0;
    for (const k of used) if (m[k]) { s += weights[k] * (adjust(k, values[k], m[k]) - stats[k].mu) / stats[k].sd; w += weights[k]; }
    return w ? s / w : null;
  };
  const point = (m) => Object.fromEntries(used.filter((k) => m[k]).map((k) => [k, m[k].value]));

  const collegeRaw = base.map((b) => raw(b.m, point(b.m)));
  const rankAmong = (x, pool) => 1 + pool.filter((y) => y > x + 1e-12).length;
  const pctAmong = (x, pool) => (pool.length > 1 ? (100 * pool.filter((y) => y < x - 1e-12).length) / (pool.length - 1) : 100);

  // Rank ranges: resample published rates with their standard errors and estimates with their residual error.
  const normal = rng(seed);
  const reportMeasures = ["outcome", "internship"].filter((k) => used.includes(k));
  const subRows = base.flatMap((b, i) => b.subs.filter((s) => reportMeasures.some((k) => s.m[k] && !s.m[k].estimated && s.m[k] !== b.m[k])).map((s) => ({ i, s })));
  const collegeRanks = base.map(() => []), subRanks = subRows.map(() => []);
  const sample = (m) => Object.fromEntries(Object.entries(point(m)).map(([k, v]) => {
    if (m[k].estimated || (k === "quality" && m[k].se)) return [k, clamp(k, v + m[k].se * normal())];
    if (!SAMPLED.includes(k)) return [k, v];
    const se = Math.sqrt((v * (1 - v)) / (m[k].n || FALLBACK_N));
    return [k, Math.min(1, Math.max(0, v + se * normal()))];
  }));
  for (let d = 0; d < draws; d++) {
    const pool = base.map((b) => raw(b.m, sample(b.m)));
    pool.forEach((x, i) => collegeRanks[i].push(rankAmong(x, pool)));
    subRows.forEach(({ s }, j) => subRanks[j].push(rankAmong(raw(s.m, sample(s.m)), pool)));
  }
  const range = (ranks, rank) => {
    if (!ranks.length) return [rank, rank];
    const sorted = [...ranks].sort((a, b) => a - b);
    const q = (p) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
    return [Math.min(q(0.1), rank), Math.max(q(0.9), rank)];
  };
  const scored = (m) => Object.fromEntries(used.filter((k) => m[k]).map((k) => {
    const { n, kr, se, programs, ...rest } = m[k];
    const adjusted = adjust(k, m[k].value, m[k]);
    return [k, { ...rest, ...(k === "outcome" && !m[k].estimated ? { adjusted, knowledgeRate: m[k].partial ? null : kr } : {}), z: (adjusted - stats[k].mu) / stats[k].sd }];
  }));
  const show = (m) => ({ ...scored(m), ...Object.fromEntries(SHOWN.filter((k) => m[k]).map((k) => [k, { value: m[k].value, url: m[k].url, quote: m[k].quote }])) });
  const round1 = (x) => Math.round(x * 10) / 10;

  const colleges = base.map((b, i) => {
    const x = collegeRaw[i], rank = rankAmong(x, collegeRaw);
    const schools = subRows.map((r, j) => ({ ...r, j })).filter((r) => r.i === i).map(({ s, j }) => {
      const sx = raw(s.m, point(s.m)), srank = rankAmong(sx, collegeRaw);
      return { name: s.name, match: s.match, score: round1(pctAmong(sx, collegeRaw)), rank: srank, range: range(subRanks[j], srank), measures: show(s.m) };
    });
    return {
      key: b.c.key, name: b.c.name, state: b.c.state, list: b.c.list, listRank: b.c.rank,
      score: round1(pctAmong(x, collegeRaw)), rank, range: range(collegeRanks[i], rank),
      estimated: used.filter((k) => b.m[k].estimated), partial: used.filter((k) => b.m[k].partial), measures: show(b.m), schools,
    };
  }).sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name));

  return {
    generated: new Date().toISOString().slice(0, 10),
    weights, used, shown: SHOWN,
    coverage: Object.fromEntries(MEASURES.map((k) => [k, Math.round(coverage(k) * 1000) / 1000])),
    reporters: reporters.length,
    fits: Object.fromEntries(Object.entries(fits).map(([k, f]) => [k, f && { a: f.a, b: f.b, sd: f.sd }])),
    colleges, unranked: [],
  };
}
