/**
 * The major the student applies to (or plans to) at each school, saved on the shortlist entry (`college.major`).
 * The Shortlist card, the school's page and the Progress row all read it from there. Used by the copilot and
 * the MCP server's set_school_majors.
 */
import type { Workspace } from "./store";
import { findApp } from "./tracker";

export const MAJOR_MAX = 120;

const norm = (s: string) => s.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, " ").trim();

/** The shortlist entry a name, short name, slug or tracked application refers to. */
function collegeFor(ws: Workspace, ref: string): Workspace["colleges"][number] | undefined {
  const n = norm(ref);
  const direct = ws.colleges.find((c) => c.slug === ref || norm(c.name) === n || (c.short && norm(c.short) === n));
  if (direct) return direct;
  const app = findApp(ws.tracker, ref);
  return app?.slug ? ws.colleges.find((c) => c.slug === app.slug) : undefined;
}

export type MajorEntry = { school: string; major: string };

/** Saves each school's major; an empty major clears it. Unknown schools are reported, not added. */
export function setSchoolMajors(ws: Workspace, entries: MajorEntry[]): { ws: Workspace; saved: { school: string; major: string }[]; notFound: string[] } {
  const bySlug = new Map<string, string>();
  const saved: { school: string; major: string }[] = [];
  const notFound: string[] = [];
  for (const e of entries) {
    const c = collegeFor(ws, e.school.trim());
    if (!c) { notFound.push(e.school); continue; }
    const major = e.major.trim().slice(0, MAJOR_MAX);
    bySlug.set(c.slug, major);
    saved.push({ school: c.name, major });
  }
  const colleges = ws.colleges.map((c) => {
    if (!bySlug.has(c.slug)) return c;
    const major = bySlug.get(c.slug)!;
    if (major) return { ...c, major };
    const { major: _old, ...rest } = c;
    return rest;
  });
  return { ws: { ...ws, colleges }, saved, notFound };
}

/**
 * Gives every school without a major the student's intended major, so the Shortlist and Progress show what
 * they're applying for. A school-specific major already saved (set_school_majors, the student's own edit) stays.
 * An undecided student gets nothing filled in.
 */
export function fillMissingMajors(ws: Workspace): Workspace {
  const intended = (ws.profile?.intended || "").trim().slice(0, MAJOR_MAX);
  if (!intended || /^undecided$/i.test(intended)) return ws;
  if (!ws.colleges.some((c) => !c.major?.trim())) return ws;
  return { ...ws, colleges: ws.colleges.map((c) => (c.major?.trim() ? c : { ...c, major: intended })) };
}
