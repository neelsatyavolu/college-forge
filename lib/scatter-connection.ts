/**
 * The student's Scoir or Maia sign-in, kept so Forge can look up any college's scattergram for them.
 * Encrypted under its own FORGE_TOKEN_KEY subkey, stored apart from the workspace document (never in
 * exports, share links or AI context), and deleted at the earliest of the token's own expiry, 30 days
 * after connecting, a rejected call, Disconnect, or workspace reset. Neither token is ever returned. For
 * Maia, whose access tokens last an hour, the refresh token is kept too so lookups work for the whole period.
 */
import { openJson, sealJson, vaultAvailable } from "./token-vault";
import { listDocs } from "./doc-store";
import { deleteScatterConnectionText, readScatterConnectionText, writeScatterConnectionText } from "./store";
import type { ScatterPlatform, StudentMarker } from "./scattergrams";

export type { ScatterPlatform };

export type ScatterConnection = {
  platform: ScatterPlatform;
  token: string;
  /** Maia only: renews the one-hour access token. Rotated on every renewal. */
  refreshToken?: string | null;
  /** When `token` itself stops working (Maia renews just before). */
  accessExpiresAt?: number | null;
  schoolId: string;
  studentUid: string | null;
  connectedAt: number;
  expiresAt: number;
  student: StudentMarker | null;
};

export type ConnectionStatus = { platform: ScatterPlatform; connectedAt: number; expiresAt: number };

export const MAX_CONNECTION_MS = 30 * 24 * 60 * 60 * 1000;
const LABEL = "scatter";

export class ConnectionUnavailableError extends Error {}

/** The JWT `exp` claim in ms, if the token is a JWT that carries one. Nothing else is read or trusted. */
export function jwtExpiry(token: string): number | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const exp = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"))?.exp;
    return typeof exp === "number" && Number.isFinite(exp) ? exp * 1000 : null;
  } catch {
    return null;
  }
}

/** When the connection ends: the refresh token's expiry when there is one, else the token's, capped at 30 days. */
export function connectionExpiry(token: string, connectedAt: number, refreshToken?: string | null): number {
  const cap = connectedAt + MAX_CONNECTION_MS;
  const exp = jwtExpiry(refreshToken || token);
  return exp === null ? cap : Math.min(exp, cap);
}

export async function saveConnection(workspaceId: string, c: ScatterConnection): Promise<void> {
  if (!vaultAvailable()) throw new ConnectionUnavailableError("Connecting isn't available right now.");
  await writeScatterConnectionText(workspaceId, sealJson(c, LABEL));
}

export async function deleteConnection(workspaceId: string): Promise<void> {
  await deleteScatterConnectionText(workspaceId).catch(() => undefined);
}

/** The stored connection, or null; an expired or unreadable one is deleted on sight. */
export async function loadConnection(workspaceId: string, now = Date.now()): Promise<ScatterConnection | null> {
  const text = await readScatterConnectionText(workspaceId);
  if (!text) return null;
  const c = openJson<ScatterConnection>(text, LABEL);
  if (!c || (c.platform !== "scoir" && c.platform !== "maia") || typeof c.token !== "string" || !(now < c.expiresAt)) {
    await deleteConnection(workspaceId);
    return null;
  }
  return c;
}

/**
 * What the student sees. A Maia connection with a refresh token is renewed every hour (renewMaiaConnections),
 * so it shows its planned end, 30 days after connecting, not the current two-hour window.
 */
export function connectionStatus(c: ScatterConnection | null): ConnectionStatus | null {
  if (!c) return null;
  const expiresAt = c.platform === "maia" && c.refreshToken ? c.connectedAt + MAX_CONNECTION_MS : c.expiresAt;
  return { platform: c.platform, connectedAt: c.connectedAt, expiresAt };
}

const PREFIX = "scatter-connections/";

/** Deletes every stored connection past its expiry, including ones nobody has opened since. Returns how many. */
export async function sweepConnections(now = Date.now()): Promise<number> {
  let removed = 0;
  for (const key of await listDocs(PREFIX)) {
    const id = key.slice(PREFIX.length).replace(/\.json$/, "");
    const had = (await readScatterConnectionText(id).catch(() => null)) !== null;
    if (had && !(await loadConnection(id, now))) removed++;
  }
  return removed;
}
