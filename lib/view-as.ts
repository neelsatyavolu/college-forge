/**
 * "View as": an account named in FORGE_VIEWER_SUBS (Xanom account ids) can open the hub as another account,
 * read-only. proxy.ts answers a short list of read routes as that account and refuses every other API call
 * while viewing, so the viewer can't change the student's workspace (loading it applies the same format upgrades
 * the student's own next visit would).
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import type { Session } from "./session";

export const VIEW_COOKIE = "forge_view_as";
/** Readable by the page, so it can show the banner and refuse writes itself. Grants nothing. */
export const VIEW_MARKER_COOKIE = "forge_viewing";
/** Set by proxy.ts on a viewed request (and stripped from any other), so routes can leave capabilities out. */
export const VIEW_HEADER = "x-forge-viewing";
export const VIEW_MAX_AGE_S = 60 * 60;

/** Reads a student's pages need. Uploads, share and calendar links, portals, letters, chats and AI stay closed. */
const READABLE = new Set(["/api/workspace", "/api/workspace/school", "/api/me", "/api/applications", "/api/applications/catalog", "/api/aid", "/api/colleges/detail", "/api/colleges/search", "/api/colleges/recommendations", "/api/rankings/me", "/api/rankings/path", "/api/rankings/forge", "/api/rankings/pay", "/api/workspace/scattergrams", "/api/decisions/board"]);
/** Answered as the viewer: leaving view mode and signing out. */
const OWN = new Set(["/api/view-as", "/api/xanom/logout"]);

export const isViewer = (sub: string): boolean =>
  (process.env.FORGE_VIEWER_SUBS ?? "").split(",").map((s) => s.trim()).filter(Boolean).includes(sub);

const mac = (body: string) => createHmac("sha256", process.env.SESSION_SECRET ?? "").update(`forge-view.${body}`).digest("base64url");

export function signView(viewerSub: string, targetSub: string, now = Date.now()): string {
  const body = Buffer.from(JSON.stringify({ by: viewerSub, sub: targetSub, exp: Math.floor(now / 1000) + VIEW_MAX_AGE_S })).toString("base64url");
  return `${body}.${mac(body)}`;
}

/** The account being viewed, only for a live token made by this signed-in viewer who is still allowed to view. */
export function viewTarget(value: string | undefined, session: Session | null, now = Date.now()): string | null {
  if (!value || value.length > 600 || !session || !process.env.SESSION_SECRET || !isViewer(session.sub)) return null;
  const [body, sig] = value.split(".");
  if (!body || !sig) return null;
  const expected = Buffer.from(mac(body));
  const given = Buffer.from(sig);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const t = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as { by?: unknown; sub?: unknown; exp?: unknown };
    return t.by === session.sub && typeof t.sub === "string" && typeof t.exp === "number" && t.exp * 1000 > now ? t.sub : null;
  } catch {
    return null;
  }
}

/** How an API call is answered while viewing: as the viewer, as the student, or not at all. */
export function viewAccess(method: string, path: string): "own" | "student" | "refused" {
  const p = path.replace(/\/+$/, "");
  if (OWN.has(p)) return "own";
  return method === "GET" && READABLE.has(p) ? "student" : "refused";
}

/**
 * A viewed response without anything that opens the student's things some other way: the recovery code, share
 * links, the calendar feed token, and saved portal links (a student may have pasted a passwordless one).
 */
export function withoutCapabilities<T>(body: T): T {
  if (Array.isArray(body)) return body.map(withoutCapabilities) as T;
  if (!body || typeof body !== "object") return body;
  const kept = Object.entries(body).filter(([k]) => k !== "recoveryCode" && k !== "calendarFeed");
  return Object.fromEntries(kept.map(([k, v]) => [k, k === "shares" ? [] : k === "portalUrl" ? "" : withoutCapabilities(v)])) as T;
}

/** The page-readable marker: different for every view, so a page can tell that the view changed under it. */
export const viewMarker = (token: string): string => token.slice(token.indexOf(".") + 1, token.indexOf(".") + 13);
