/**
 * Scoir's private student API, called with the student's own session (header `Authentication`, not
 * `Authorization`). Field names come from reading Scoir's web client; shapes are parsed loosely and
 * anything unexpected yields no data rather than an error.
 */
import { gpa, sanitizePoint, sat, type ScatterPoint, type ScatterStats, type StudentMarker } from "../scattergrams";
import { isObject, numericId, platformFetch, PlatformError, type FetchImpl } from "./http";

const BASE = "https://app.scoir.com/api/";
const MAX_NAME = 120;

export type ScoirHit = { scid: string; name: string; state: string | null };
/** `shape`: the profile's field names (no values) when no school id was found, for diagnosis. */
export type ScoirProfile = { highSchoolId: string | null; canSeeScattergrams: boolean; student: StudentMarker; shape: string[] };

const BUSY_RETRY_MS = 1500;

async function get(token: string, path: string, fetchImpl?: FetchImpl): Promise<unknown> {
  const once = () => platformFetch(BASE + path, { method: "GET", headers: { Authentication: `Bearer ${token}`, accept: "application/json" } }, fetchImpl);
  try {
    try {
      return await once();
    } catch (e) {
      // Scoir said it's busy (429/503): one more try after a short pause.
      if (!(e instanceof PlatformError && e.kind === "busy")) throw e;
      await new Promise((done) => setTimeout(done, BUSY_RETRY_MS));
      return await once();
    }
  } catch (e) {
    if (!(e instanceof PlatformError)) throw e;
    // The step without ids or the query, so a log says which call failed and nothing else.
    const step = path.split("?")[0].split("/").map((part) => (/^[0-9a-f-]{3,}$/i.test(part) && /\d/.test(part) ? "{id}" : /^[a-z_]+$/i.test(part) ? part : "{name}")).join("/");
    throw new PlatformError(e.kind, `${step}: ${e.detail}`);
  }
}

/** Scoir ids are numbers or hex/UUID strings; only those characters ever reach a URL path. */
function scoirId(v: unknown): string | null {
  const s = typeof v === "string" ? v.trim() : "";
  return numericId(v) ?? (/^[0-9a-f][0-9a-f-]{7,63}$/i.test(s) ? s : null);
}

function requireId(v: unknown): string {
  const id = scoirId(v);
  if (!id) throw new PlatformError("not_found");
  return id;
}

const MAX_DEPTH = 4;
const squash = (k: string) => k.toLowerCase().replace(/[^a-z0-9]/g, "");

/** First value under any of `keys` (case and separators ignored), searching nested objects breadth-first. */
function pick(obj: unknown, keys: string[]): unknown {
  const wanted = new Set(keys.map(squash));
  let level: unknown[] = [obj];
  for (let depth = 0; depth <= MAX_DEPTH && level.length; depth++) {
    const next: unknown[] = [];
    for (const o of level) {
      if (!isObject(o)) continue;
      for (const [k, v] of Object.entries(o)) if (wanted.has(squash(k)) && v !== undefined && v !== null && !isObject(v)) return v;
      next.push(...Object.values(o).filter(isObject));
    }
    level = next;
  }
  return undefined;
}

/** The nested object under a key like HighSchool / high_school, wherever it is. */
function pickObject(obj: unknown, keys: string[]): Record<string, unknown> | undefined {
  const wanted = new Set(keys.map(squash));
  let level: unknown[] = [obj];
  for (let depth = 0; depth <= MAX_DEPTH && level.length; depth++) {
    const next: unknown[] = [];
    for (const o of level) {
      if (!isObject(o)) continue;
      for (const [k, v] of Object.entries(o)) if (wanted.has(squash(k)) && isObject(v)) return v;
      next.push(...Object.values(o).filter(isObject));
    }
    level = next;
  }
  return undefined;
}

/** Field paths only (never values), so a profile Forge can't read can be diagnosed from server logs. */
function shapeOf(v: unknown, prefix = "", depth = 0, out: string[] = []): string[] {
  if (!isObject(v) || depth > 3) return out;
  for (const [k, val] of Object.entries(v).slice(0, 40)) {
    if (out.length >= 80) break;
    const p = prefix + k.slice(0, 40);
    out.push(p);
    if (isObject(val)) shapeOf(val, p + ".", depth + 1, out);
  }
  return out;
}

/**
 * The student's record. Scoir's own app reads the high school (HighSchool.Id) and the scattergram flags
 * from GET /api/user; grades come from GET /api/student/profile (Academics.UnweightedGPA).
 */
export async function scoirProfile(token: string, fetchImpl?: FetchImpl): Promise<ScoirProfile> {
  const user = await get(token, "user", fetchImpl);
  let academics: unknown = null;
  try {
    academics = await get(token, "student/profile", fetchImpl);
  } catch (e) {
    if (e instanceof PlatformError && e.kind === "expired") throw e;
  }
  const p = { user, academics };
  const school = pickObject(p, ["HighSchool"]);
  const highSchoolId = scoirId(pick(p, ["highSchoolId", "hsId"]) ?? (school ? school.Id ?? school.id ?? pick(school, ["highSchoolId"]) : undefined));
  const userAllowed = pick(user, ["canSeeScattergrams"]);
  const schoolAllowed = school ? pick(school, ["displayScattergrams"]) : undefined;
  const allowed = userAllowed === false || schoolAllowed === false ? false : userAllowed ?? schoolAllowed;
  return {
    highSchoolId,
    shape: highSchoolId ? [] : shapeOf(user),
    canSeeScattergrams: allowed !== false,
    student: {
      gpa: gpa(pick(p, ["studentUnweightedGpa", "UnweightedGPA"])),
      wgpa: gpa(pick(p, ["studentWeightedGpa", "WeightedGPA"])),
      sat: sat(pick(p, ["HighestComboSAT", "HighestSAT", "studentHighestSat", "studentSat"])),
    },
  };
}

function hitFrom(item: unknown): ScoirHit | null {
  if (!isObject(item)) return null;
  const scid = numericId(item.value ?? item.scid);
  const t = item.tokens;
  const name = Array.isArray(t) ? t[0] : isObject(t) ? t.name : item.name ?? item.label;
  const state = Array.isArray(t) ? t[2] : isObject(t) ? t.state : item.state;
  if (!scid || typeof name !== "string" || !name.trim()) return null;
  return { scid, name: name.trim().slice(0, MAX_NAME), state: typeof state === "string" && state.trim() ? state.trim().slice(0, 40) : null };
}

const listOf = (v: unknown): unknown[] => (Array.isArray(v) ? v : isObject(v) ? ([v.Applications, v.items, v.results, v.data].find(Array.isArray) as unknown[] | undefined) ?? [] : []);

export async function scoirSearch(token: string, name: string, fetchImpl?: FetchImpl): Promise<ScoirHit[]> {
  const q = encodeURIComponent(name.trim().slice(0, MAX_NAME));
  const data = await get(token, `university/search/name/${q}?limit=50&exclude2year=false`, fetchImpl);
  return listOf(data).map(hitFrom).filter((h): h is ScoirHit => h !== null);
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/**
 * Forge's names (U.S. News spellings) and the shorter ones Scoir uses, most specific first:
 * "The University of Texas--Austin" -> "... at Austin", then "The University of Texas"; "Maryland, College Park" -> "Maryland".
 */
export function scoirNameVariants(name: string): string[] {
  const n = name.trim();
  const out = [n];
  const dash = n.split("--");
  if (dash.length === 2) out.push(`${dash[0].trim()} at ${dash[1].trim()}`, dash[0].trim());
  const comma = n.split(", ");
  if (comma.length === 2) out.push(`${comma[0]} at ${comma[1]}`, comma[0]);
  return [...new Set(out.filter(Boolean))];
}

/** The scid for a college only when the match is unambiguous; otherwise null so the student picks. */
export function pickScoirCollege(hits: ScoirHit[], college: { name: string; state: string | null }): string | null {
  const stateOk = (h: ScoirHit) => !college.state || !h.state || h.state.toUpperCase() === college.state.toUpperCase();
  for (const variant of scoirNameVariants(college.name)) {
    const exactInState = hits.filter((h) => norm(h.name) === norm(variant) && stateOk(h));
    if (exactInState.length === 1) return exactInState[0].scid;
    if (exactInState.length > 1) return null;
  }
  const want = norm(college.name);
  const exact = hits.filter((h) => norm(h.name) === want);
  if (exact.length) return null;
  const close = hits.filter((h) => norm(h.name).includes(want) && stateOk(h));
  return close.length === 1 && college.state ? close[0].scid : null;
}

const RESULT_BY_STATE: Record<string, string> = { accepted_state: "Accepted", denied_state: "Denied", waitlisted_state: "Waitlisted", deferred_state: "Deferred" };

function resultOf(r: Record<string, unknown>): string {
  const state = typeof r.systemState === "string" ? r.systemState.toLowerCase() : "";
  if (r.rescinded === true || r.guaranteedTransfer === true || state === "rescinded_state") return "Other";
  if (RESULT_BY_STATE[state]) return RESULT_BY_STATE[state];
  if (r.accepted === true) return "Accepted";
  if (r.denied === true) return "Denied";
  if (r.waitlisted === true) return "Waitlisted";
  if (r.deferred === true) return "Deferred";
  return "Other";
}

// Scoir's rows: gpa (weighted), gpau (unweighted), sat, act, systemState, accepted/deferred/waitlisted, displayType (round).
const POINT_KEYS = ["gpa", "gpau", "sat", "systemState", "accepted", "denied"];

/**
 * Scoir's rows as points. Response shapes were inferred, so an answer Forge can't read throws
 * "unavailable" rather than being saved (and cached) as "no applicants": rows where none has a
 * field Forge knows, or an envelope holding nested data but no list Forge recognises.
 */
/** One of Scoir's raw Applications rows in the shape its scattergram reads (Scoir's own mapApplications); names are dropped. */
function fromApi(r: Record<string, unknown>): Record<string, unknown> {
  if (!("UnweightedGPA" in r || "HighestSAT" in r || "SystemState" in r || "WeightedGPA" in r)) return r;
  const num = (v: unknown) => (typeof v === "number" && v > 0 ? v : null);
  return {
    gpa: r.WeightedGPA, gpau: r.UnweightedGPA,
    sat: num(r.HighestComboSAT) ?? num(r.HighestSAT),
    systemState: r.SystemState, accepted: r.Accepted, deferred: r.Deferred, waitlisted: r.WaitListed,
    rescinded: r.Rescinded, guaranteedTransfer: r.GuaranteedTransfer,
    displayType: r.Type ?? r.DeadlineClassification,
  };
}

export function normalizeScoirPoints(raw: unknown): ScatterPoint[] {
  if (isObject(raw) && "Applications" in raw && (!Array.isArray(raw.Applications) || !raw.Applications.length)) return [];
  const rows = listOf(raw).map((r) => (isObject(r) ? fromApi(r) : r));
  const known = rows.some((r) => isObject(r) && POINT_KEYS.some((k) => k in r));
  const unreadable = () => new PlatformError("unavailable", `points shape ${JSON.stringify([...shapeOf(raw).slice(0, 30), ...shapeOf(listOf(raw)[0], "row.").slice(0, 40)])}`);
  if (rows.length && !known) throw unreadable();
  if (!rows.length && isObject(raw) && Object.values(raw).some((v) => v !== null && typeof v === "object")) throw unreadable();
  return rows
    .map((r) => (isObject(r) ? sanitizePoint({ gpa: r.gpau ?? r.gpa, sat: r.sat, result: resultOf(r), round: r.displayType ?? r.applicationType ?? r.round }) : null))
    .filter((p): p is ScatterPoint => p !== null);
}

/**
 * The class years Scoir's own app asks for: from HighSchool.ScatterStartYear (else the first class year) up to,
 * but not including, CurrentSeniorYear (+1 when IncludeSeniorsInScattergram). Null when that range is empty;
 * undefined when the school record lacks the fields, so the caller falls back to the class years alone.
 */
export function scoirYears(school: unknown, classYears: unknown): { from: number; to: number } | null | undefined {
  if (!isObject(school)) return undefined;
  const senior = Number(school.CurrentSeniorYear);
  if (!Number.isInteger(senior) || senior < 2000) return undefined;
  const end = school.IncludeSeniorsInScattergram === true ? senior + 1 : senior;
  const startYear = Number(school.ScatterStartYear);
  const first = Array.isArray(classYears) ? Number(classYears[0]) : NaN;
  const start = Number.isInteger(startYear) && startYear > 0 ? startYear : first;
  if (!Number.isInteger(start) || start < 2000) return undefined;
  return start < end ? { from: start, to: end - 1 } : null;
}

/** Class years Scoir offers this school, as a from..to range; the last four years when unreadable. */
function yearRange(raw: unknown, now = new Date()): { from: number; to: number } {
  const years = JSON.stringify(raw ?? null).match(/\b(19|20)\d{2}\b/g)?.map(Number).filter((y) => y >= 2000 && y <= 2100) ?? [];
  if (!years.length) return { from: now.getUTCFullYear() - 3, to: now.getUTCFullYear() };
  return { from: Math.min(...years), to: Math.max(...years) };
}

function averagesOf(raw: unknown): ScatterStats {
  const find = (re: RegExp, depth = 0, v: unknown = raw): unknown => {
    if (!isObject(v) || depth > 2) return undefined;
    for (const [k, val] of Object.entries(v)) if (re.test(k) && (typeof val === "number" || typeof val === "string")) return val;
    for (const val of Object.values(v)) {
      const hit = find(re, depth + 1, val);
      if (hit !== undefined) return hit;
    }
    return undefined;
  };
  const unweighted = find(/^(avg|average)_?unweighted_?gpa$/i);
  return { gpa: gpa(unweighted ?? find(/^(avg|average)(?!.*weighted).*gpa$/i)), sat: sat(find(/^(avg|average).*sat$/i)) };
}

/** The class years Scoir offers the school: the cheapest call that needs scattergram access. */
export async function scoirClassYears(token: string, highSchoolId: string, fetchImpl?: FetchImpl): Promise<unknown> {
  return get(token, `high_school/${requireId(highSchoolId)}/class_years`, fetchImpl);
}

/** The student's own scores on /api/user, as Scoir's chart draws them (superscored SAT); null when there's no GPA or SAT. */
function studentFromUser(user: unknown): StudentMarker | null {
  if (!isObject(user)) return null;
  const academics = isObject(user.Profile) && isObject(user.Profile.Academics) ? user.Profile.Academics : {};
  const positive = (v: unknown) => (typeof v === "number" && v > 0 ? v : null);
  const marker = { gpa: gpa(academics.UnweightedGPA), wgpa: gpa(academics.WeightedGPA), sat: sat(positive(user.HighestComboSAT) ?? positive(user.HighestSAT)) };
  return marker.gpa != null || marker.sat != null ? marker : null;
}

export async function scoirScattergram(token: string, highSchoolId: string, scid: string, fetchImpl?: FetchImpl): Promise<{ points: ScatterPoint[]; averages: ScatterStats; student: StudentMarker | null }> {
  const hs = requireId(highSchoolId);
  const id = requireId(scid);
  let years: unknown = null;
  try {
    years = await scoirClassYears(token, hs, fetchImpl);
  } catch (e) {
    if (e instanceof PlatformError && e.kind !== "not_found" && e.kind !== "unavailable") throw e;
  }
  let school: unknown = null;
  let student: StudentMarker | null = null;
  try {
    const user = await get(token, "user", fetchImpl);
    school = isObject(user) ? user.HighSchool : null;
    student = studentFromUser(user);
  } catch (e) {
    if (e instanceof PlatformError && e.kind === "expired") throw e;
  }
  const range = scoirYears(school, years);
  if (range === null) return { points: [], averages: { gpa: null, sat: null }, student };
  const { from, to } = range ?? yearRange(years);
  const params = new URLSearchParams({ scid: id, fromYear: String(from), toYear: String(to) });
  // An empty applicationType is how Scoir's app asks for every round.
  params.append("applicationType", "");
  let raw: unknown = null;
  try {
    raw = await get(token, `highschools/${hs}/prospects/assessments?${params}`, fetchImpl);
  } catch (e) {
    // The scid came from Scoir's own search, so a 404 here means no past applicants.
    if (!(e instanceof PlatformError && e.kind === "not_found")) throw e;
  }
  const points = normalizeScoirPoints(raw);
  const avgParams = new URLSearchParams(params);
  avgParams.set("redacted", "true");
  avgParams.set("isSuper", "true");
  let averages: ScatterStats = { gpa: null, sat: null };
  try {
    averages = averagesOf(await get(token, `high_school_colleges/${hs}/historical_app_data/${id}?${avgParams}`, fetchImpl));
  } catch (e) {
    if (e instanceof PlatformError && e.kind === "expired") throw e;
  }
  return { points, averages, student };
}
