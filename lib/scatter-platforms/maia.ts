/**
 * MaiaLearning's API, called with the student's own session, using the same calls and request body as
 * the Maia bookmarklet (public/maia/import.js).
 */
import { gpa, sanitizePoint, sanitizeStudent, sat, type ScatterPoint, type ScatterStats, type StudentMarker } from "../scattergrams";
import { isObject, numericId, platformFetch, PlatformError, type FetchImpl } from "./http";

const BASE = "https://app-www-maia.maialearning.com/ajs-services/";
const CLASS_OF_YEARS = "4"; // Maia's own default for the scattergram view

function call(token: string, method: "GET" | "POST", path: string, body: unknown, fetchImpl?: FetchImpl): Promise<unknown> {
  return platformFetch(
    BASE + path,
    { method, headers: { authorization: `Bearer ${token}`, "content-type": "application/json", accept: "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) },
    fetchImpl
  );
}

export function normalizeMaia(raw: unknown): { points: ScatterPoint[]; averages: ScatterStats; student: StudentMarker | null } {
  const r = isObject(raw) ? raw : {};
  const points = Object.keys(r)
    .filter((k) => /^\d+$/.test(k) && isObject(r[k]))
    .map((k) => {
      const v = r[k] as Record<string, unknown>;
      return sanitizePoint({ sat: v.sat, gpa: v.gpa, result: v.result, round: v.type });
    })
    .filter((p): p is ScatterPoint => p !== null);
  const ctd = isObject(r.college_table_data) ? r.college_table_data : {};
  return {
    points,
    averages: { gpa: gpa(r.avg_gpa ?? ctd.gpa), sat: sat(r.avg_sat ?? ctd.sat) },
    student: sanitizeStudent(r.student),
  };
}

function pickHit(data: unknown, name: string): number | null {
  if (!isObject(data)) return null;
  const items = Object.keys(data)
    .filter((k) => /^\d+$/.test(k) && isObject(data[k]) && numericId((data[k] as Record<string, unknown>).nid))
    .map((k) => data[k] as Record<string, unknown>);
  const want = name.toLowerCase().trim();
  const title = (it: Record<string, unknown>) => String(it.title || "").toLowerCase().trim();
  const hit = items.find((it) => title(it) === want) ?? items.find((it) => title(it).includes(want)) ?? (items.length === 1 ? items[0] : undefined);
  return hit ? Number(hit.nid) : null;
}

/** Maia's id for a college: a saved one, then by federal (Scorecard) id, then Maia's rate-limited name search. */
export async function maiaNidFor(token: string, college: { scorecardId: number | null; name: string; nid?: number | null }, fetchImpl?: FetchImpl): Promise<number | null> {
  const saved = numericId(college.nid);
  if (saved) return Number(saved);
  const unit = numericId(college.scorecardId);
  if (unit) {
    try {
      const d = await call(token, "GET", `college_nid_by_unitid/${unit}`, undefined, fetchImpl);
      const nid = isObject(d) ? numericId(d.nid) : null;
      if (nid) return Number(nid);
    } catch (e) {
      if (e instanceof PlatformError && (e.kind === "expired" || e.kind === "busy")) throw e;
    }
  }
  return pickHit(await call(token, "POST", "college_search_for_add", { search: college.name.slice(0, 120) }, fetchImpl), college.name);
}

export async function maiaScattergram(token: string, schoolId: string, studentUid: string | null, nid: number, fetchImpl?: FetchImpl) {
  if (!numericId(schoolId) || !numericId(nid) || (studentUid !== null && !numericId(studentUid))) throw new PlatformError("not_found");
  const raw = await call(token, "POST", "scattergram-colleges-by-name", {
    class_of_years: CLASS_OF_YEARS, app_plan: [], collegeNid: nid, type: "sat", grading_type: "gpa", school_id: schoolId, student_uid: studentUid,
  }, fetchImpl);
  return normalizeMaia(raw);
}

const REFRESH_URL = BASE + "user/jwt-refresh?skipAuthorization=true";
const JWT = /^[\w-]+\.[\w-]+\.[\w-]+$/;

/**
 * A new access token (Maia's last one hour) from the student's refresh token, the way Maia's own web app
 * renews it. Maia rotates refresh tokens, so the new one replaces the old. A refusal, or an answer
 * without two tokens, means the sign-in is gone.
 */
export async function maiaRefresh(refreshToken: string, fetchImpl?: FetchImpl): Promise<{ token: string; refreshToken: string }> {
  let raw: unknown;
  try {
    raw = await platformFetch(
      REFRESH_URL,
      { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify({ refresh_token: refreshToken }) },
      fetchImpl
    );
  } catch (e) {
    if (e instanceof PlatformError && e.kind === "busy") throw e;
    throw new PlatformError("expired");
  }
  const body = isObject(raw) && isObject(raw.data) ? raw.data : raw;
  const token = isObject(body) ? body.access_token : null;
  const next = isObject(body) ? body.refresh_token : null;
  if (typeof token !== "string" || typeof next !== "string" || !JWT.test(token) || !JWT.test(next)) throw new PlatformError("expired");
  return { token, refreshToken: next };
}
