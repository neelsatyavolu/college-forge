/**
 * One request to Scoir or Maia on the student's behalf. Callers build URLs only from a fixed base plus
 * validated ids or encoded names. Errors carry a kind and a fixed message: never the URL, headers,
 * token or the platform's response text, so nothing private can reach logs or clients.
 */
/** expired: 401, the sign-in is gone. forbidden: 403, signed in but not allowed (e.g. scattergrams off for the school). */
export type PlatformErrorKind = "expired" | "forbidden" | "busy" | "not_found" | "unavailable";

export class PlatformError extends Error {
  /** For server logs only: the step, HTTP status or field names, never values, URLs with ids, or tokens. */
  constructor(public readonly kind: PlatformErrorKind, public readonly detail = "") {
    super(`Scattergram platform request failed: ${kind}`);
    this.name = "PlatformError";
  }
}

export const PLATFORM_TIMEOUT_MS = 15_000;
const BUSY_TEXT = /try after some time|not able to respond|too many/i;

export type FetchImpl = typeof fetch;

export async function platformFetch(url: string, init: RequestInit, fetchImpl: FetchImpl = fetch): Promise<unknown> {
  let res: Response;
  try {
    res = await fetchImpl(url, { ...init, redirect: "error", cache: "no-store", signal: AbortSignal.timeout(PLATFORM_TIMEOUT_MS) });
  } catch (e) {
    throw new PlatformError("unavailable", e instanceof Error ? e.name : "network");
  }
  if (res.status === 401) throw new PlatformError("expired");
  if (res.status === 403) throw new PlatformError("forbidden");
  const text = await res.text().catch(() => "");
  if (res.status === 429 || res.status === 503 || (!res.ok && BUSY_TEXT.test(text.slice(0, 400)))) throw new PlatformError("busy");
  if (res.status === 404) throw new PlatformError("not_found");
  if (!res.ok) throw new PlatformError("unavailable", `status ${res.status}`);
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    throw new PlatformError("unavailable", `not json, status ${res.status}`);
  }
}

export const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);

/** A positive integer id as a string, or null. Ids are the only values put into URL paths. */
export function numericId(v: unknown): string | null {
  const s = typeof v === "number" && Number.isInteger(v) ? String(v) : typeof v === "string" ? v.trim() : "";
  return /^[1-9]\d{0,14}$/.test(s) ? s : null;
}
