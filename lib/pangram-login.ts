import { deleteDoc, readDoc, updateDoc, writeDoc } from "./doc-store";
import { openJson, sealJson, type Sealed } from "./portal-logins";
import { PangramError, signIn, type PangramSession } from "./pangram";
import { refuseIfDeleted } from "./workspace-tombstone";

/**
 * The student's Pangram email, password and cached dashboard session: one sealed document per workspace
 * (`pangram/<ws>.json`, AES-256-GCM with PORTAL_LOGINS_KEY under its own AAD). It lives outside the workspace,
 * so exports, share links, parents, coaches, the copilot and MCP never see it.
 */

/** `failed`: Pangram refused this login on a fresh sign-in. The password is dropped and nothing calls Pangram until it's re-entered. */
export type PangramLogin = { email: string; password: string; session?: PangramSession; failed?: true };

/** Shown wherever a refused login surfaces (Settings and the essay check). */
export const SIGNIN_FAILED = "Pangram sign-in failed. Re-enter your login in Settings.";

const WORKSPACE_ID = /^[a-zA-Z0-9_-]{1,64}$/;
/** The file name and the AAD use the same id; an id that would need cleaning is refused, never rewritten. */
function checkedId(workspaceId: string): string {
  if (!WORKSPACE_ID.test(workspaceId)) throw new Error("Invalid workspace id for the Pangram login.");
  return workspaceId;
}
const docKey = (workspaceId: string) => `pangram/${checkedId(workspaceId)}.json`;
const aad = (workspaceId: string) => `forge-pangram:${checkedId(workspaceId)}`;

export async function readPangram(workspaceId: string): Promise<PangramLogin | null> {
  const sealed = await readDoc<Sealed>(docKey(workspaceId));
  return sealed ? openJson<PangramLogin>(aad(workspaceId), sealed) : null;
}

export async function savePangram(workspaceId: string, login: PangramLogin): Promise<void> {
  await refuseIfDeleted(workspaceId);
  const value: PangramLogin = {
    email: login.email.slice(0, 254),
    password: login.password.slice(0, 256),
    ...(login.session ? { session: login.session } : {}),
  };
  await writeDoc(docKey(workspaceId), sealJson(aad(workspaceId), value));
}

export async function deletePangram(workspaceId: string): Promise<void> {
  await deleteDoc(docKey(workspaceId));
}

/** Runs `change` on the saved login only if it's still the same email and password (a disconnect or reconnect in between wins). */
async function updateSame(workspaceId: string, login: PangramLogin, change: (now: PangramLogin) => PangramLogin): Promise<void> {
  await updateDoc<Sealed>(docKey(workspaceId), (cur) => {
    // Throwing leaves the document as it is (or absent, after a disconnect).
    if (!cur) throw new Error("gone");
    const now = openJson<PangramLogin>(aad(workspaceId), cur);
    if (now.email !== login.email || now.password !== login.password) throw new Error("changed");
    return sealJson(aad(workspaceId), change(now));
  }).catch(() => undefined);
}

async function freshSession(workspaceId: string, login: PangramLogin): Promise<PangramSession> {
  let session;
  try {
    session = await signIn(login.email, login.password);
  } catch (err) {
    if (err instanceof PangramError && err.kind === "login") {
      await updateSame(workspaceId, login, (now) => ({ email: now.email, password: "", failed: true }));
    }
    throw err;
  }
  await updateSame(workspaceId, login, (now) => ({ ...now, session }));
  return session;
}

/**
 * Runs `fn` with a Pangram dashboard session: the cached one while it's valid, else a new sign-in. A cached session
 * Pangram refuses gets one new sign-in and one retry. A refused sign-in marks the login failed. Throws
 * PangramError("login") when no usable login is saved, without calling Pangram.
 */
export async function withSession<T>(workspaceId: string, fn: (session: PangramSession) => Promise<T>, nowSec = Date.now() / 1000): Promise<T> {
  const login = await readPangram(workspaceId);
  if (!login || login.failed || !login.password) throw new PangramError("login");
  const cached = login.session && login.session.expiresAt - 300 > nowSec ? login.session : null;
  if (!cached) return fn(await freshSession(workspaceId, login));
  try {
    return await fn(cached);
  } catch (err) {
    if (!(err instanceof PangramError) || err.kind !== "login") throw err;
    return fn(await freshSession(workspaceId, login));
  }
}
