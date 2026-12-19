import { deleteDoc, readDoc, updateDoc } from "./doc-store";
import { openJson, sealJson, type Sealed } from "./portal-logins";
import { refuseIfDeleted } from "./workspace-tombstone";

/**
 * Duo's "remember this browser" cookies, per application. When a school's sign-in asks for a Duo push, the
 * student approves one from Portals ("Verify with Duo"); the College Apps Worker asks Duo to remember that
 * sign-in and hands back Duo's cookies, which are kept here sealed like the logins themselves. Later checks
 * send them along, so Duo lets the check straight in until the school's remember period ends. They belong
 * to the login they were made with: a different username never gets them.
 */

/** One cookie as the Worker's Session keeps it (worker/src/portal/session.ts). */
export type DuoCookie = { name: string; value: string; domain: string; hostOnly: boolean; path: string; expires?: number };
export type DuoTrust = { username: string; cookies: DuoCookie[]; at: number };

const MAX_COOKIES = 20;

const docKey = (workspaceId: string) => `duo-trust/${workspaceId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64)}.json`;
const aad = (workspaceId: string) => `forge-duo:${workspaceId}`;

/** Only well-formed, unexpired Duo cookies; anything else the Worker sent back is dropped. */
export function cleanCookies(raw: unknown, now = Date.now()): DuoCookie[] {
  if (!Array.isArray(raw)) return [];
  const out: DuoCookie[] = [];
  for (const c of raw.slice(0, MAX_COOKIES)) {
    if (!c || typeof c !== "object") continue;
    const { name, value, domain, hostOnly, path, expires } = c as Record<string, unknown>;
    if (typeof name !== "string" || !name || name.length > 200) continue;
    if (typeof value !== "string" || value.length > 4096) continue;
    if (typeof domain !== "string" || !(domain === "duosecurity.com" || domain.endsWith(".duosecurity.com"))) continue;
    if (typeof path !== "string" || !path.startsWith("/") || path.length > 200) continue;
    if (typeof expires !== "number" || expires <= now) continue;
    out.push({ name, value, domain, hostOnly: hostOnly === true, path, expires });
  }
  return out;
}

export async function readDuoTrust(workspaceId: string): Promise<Record<string, DuoTrust>> {
  const sealed = await readDoc<Sealed>(docKey(workspaceId));
  return sealed ? openJson<Record<string, DuoTrust>>(aad(workspaceId), sealed) : {};
}

/** The cookies to send for this application's check: only for the username they were made with, and unexpired. */
export function trustFor(all: Record<string, DuoTrust>, appId: string, username: string, now = Date.now()): DuoCookie[] {
  const t = all[appId];
  if (!t || t.username.trim().toLowerCase() !== username.trim().toLowerCase()) return [];
  return cleanCookies(t.cookies, now);
}

/** Sets (or with null, forgets) applications' Duo cookies. */
export async function saveDuoTrust(workspaceId: string, changes: Record<string, DuoTrust | null>): Promise<void> {
  if (!Object.keys(changes).length) return;
  await refuseIfDeleted(workspaceId);
  await updateDoc<Sealed>(docKey(workspaceId), (current) => {
    const next = { ...(current ? openJson<Record<string, DuoTrust>>(aad(workspaceId), current) : {}) };
    for (const [appId, trust] of Object.entries(changes)) {
      if (trust && trust.cookies.length) next[appId] = { username: trust.username.slice(0, 254), cookies: trust.cookies.slice(0, MAX_COOKIES), at: trust.at };
      else delete next[appId];
    }
    return sealJson(aad(workspaceId), next);
  });
}

export async function deleteAllDuoTrust(workspaceId: string): Promise<void> {
  await deleteDoc(docKey(workspaceId));
}
