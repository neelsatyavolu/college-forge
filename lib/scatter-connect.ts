/**
 * Connecting Scoir or Maia (POST /api/workspace/scattergrams/connect). The bookmark on the platform's
 * own tab hands over the student's session; Forge checks it with one read from its own server before
 * storing it, so a token the platform won't accept from a server is never kept.
 */
import { connectionExpiry, ConnectionUnavailableError, jwtExpiry, saveConnection, type ScatterConnection, type ScatterPlatform } from "./scatter-connection";
import { isObject, numericId, PlatformError } from "./scatter-platforms/http";
import { scoirClassYears, scoirProfile } from "./scatter-platforms/scoir";
import { maiaNidFor, maiaScattergram } from "./scatter-platforms/maia";
import { decodeScattergramDoc, setActiveSource, type StudentMarker } from "./scattergrams";
import { readScattergramText, writeScattergramText } from "./store";

export class ConnectInputError extends Error {}

/** The outcome as an HTTP status and a fixed, student-facing message. */
export type ConnectResult =
  | { ok: true; connection: ScatterConnection }
  | { ok: false; status: number; error: string };

const TOKEN = /^[\x21-\x7e]{16,4096}$/;
const JWT = /^[\w-]+\.[\w-]+\.[\w-]+$/;
const MAX_SCHOOL_IDS = 5;
// Harvard's federal id: a college every Maia school can chart, used only to prove the session works.
const MAIA_PROBE = { scorecardId: 166027, name: "Harvard University" };

const NAMES: Record<ScatterPlatform, string> = { scoir: "Scoir", maia: "Maia" };

type Parsed = { platform: ScatterPlatform; token: string; refreshToken: string | null; schoolIds: string[]; studentUid: string | null };

export function parseConnectBody(body: unknown): Parsed {
  if (!isObject(body)) throw new ConnectInputError("A JSON object is required.");
  const platform = body.platform;
  if (platform !== "scoir" && platform !== "maia") throw new ConnectInputError("Unknown platform.");
  const token = body.token;
  if (typeof token !== "string" || !TOKEN.test(token) || (platform === "maia" && !JWT.test(token))) throw new ConnectInputError("That sign-in couldn't be read. Reload the page and click the bookmark again.");
  const refreshToken = platform === "maia" && body.refreshToken != null ? body.refreshToken : null;
  if (refreshToken !== null && (typeof refreshToken !== "string" || !TOKEN.test(refreshToken) || !JWT.test(refreshToken))) throw new ConnectInputError("That sign-in couldn't be read. Reload the page and click the bookmark again.");
  const rawIds = Array.isArray(body.schoolIds) ? body.schoolIds : body.schoolId === undefined || body.schoolId === null ? [] : [body.schoolId];
  if (rawIds.length > MAX_SCHOOL_IDS) throw new ConnectInputError("Too many school ids.");
  const schoolIds = rawIds.map(numericId);
  if (schoolIds.some((id) => id === null)) throw new ConnectInputError("Invalid school id.");
  const studentUid = body.studentUid === undefined || body.studentUid === null ? null : numericId(body.studentUid);
  if (body.studentUid != null && !studentUid) throw new ConnectInputError("Invalid student id.");
  if (platform === "maia" && !schoolIds.length) throw new ConnectInputError("Maia didn't say which school you're at. Reload Maia and click the bookmark again.");
  return { platform, token, refreshToken: refreshToken as string | null, schoolIds: schoolIds as string[], studentUid };
}

const refused = (p: ScatterPlatform): ConnectResult => ({ ok: false, status: 502, error: `${NAMES[p]} didn't accept the connection from Forge's server.` });
const busy = (p: ScatterPlatform): ConnectResult => ({ ok: false, status: 503, error: `${NAMES[p]} is busy right now. Try again in a few minutes.` });

const OFF: ConnectResult = { ok: false, status: 409, error: "Your school hasn't turned on scattergrams in Scoir." };

async function checkScoir(input: Parsed): Promise<{ schoolId: string; student: StudentMarker } | ConnectResult> {
  const profile = await scoirProfile(input.token);
  if (!profile.canSeeScattergrams) return OFF;
  const schoolId = profile.highSchoolId ?? input.schoolIds[0];
  if (!schoolId) {
    // Field names only, never values: tells us where Scoir keeps the school id.
    console.error("[scattergrams/connect] scoir profile without a school id", JSON.stringify(profile.shape));
    return { ok: false, status: 409, error: "Scoir didn't say which high school you're at." };
  }
  // The profile flag may be missing; one scattergram read shows whether the school really shares them.
  try {
    await scoirClassYears(input.token, schoolId);
  } catch (e) {
    if (e instanceof PlatformError && e.kind === "forbidden") return OFF;
    if (!(e instanceof PlatformError && (e.kind === "not_found" || e.kind === "unavailable"))) throw e;
  }
  return { schoolId, student: profile.student };
}

async function checkMaia(input: Parsed): Promise<{ schoolId: string; student: StudentMarker | null } | ConnectResult> {
  const nid = await maiaNidFor(input.token, MAIA_PROBE);
  if (!nid) return refused("maia");
  for (const schoolId of input.schoolIds) {
    try {
      const out = await maiaScattergram(input.token, schoolId, input.studentUid, nid);
      return { schoolId, student: out.student };
    } catch (e) {
      // Maia answers 406 for a school id the student doesn't belong to: try the next candidate.
      if (e instanceof PlatformError && (e.kind === "expired" || e.kind === "busy")) throw e;
    }
  }
  return refused("maia");
}

export async function connectPlatform(workspaceId: string, body: unknown, now = Date.now()): Promise<ConnectResult> {
  const input = parseConnectBody(body);
  let checked: { schoolId: string; student: StudentMarker | null } | ConnectResult;
  try {
    checked = input.platform === "scoir" ? await checkScoir(input) : await checkMaia(input);
  } catch (e) {
    if (e instanceof PlatformError) return e.kind === "busy" ? busy(input.platform) : refused(input.platform);
    throw e;
  }
  if ("ok" in checked) return checked;
  const expiresAt = connectionExpiry(input.token, now, input.refreshToken);
  if (!(expiresAt > now)) return { ok: false, status: 400, error: `That ${NAMES[input.platform]} sign-in has already expired. Reload the page and click the bookmark again.` };
  const connection: ScatterConnection = {
    platform: input.platform, token: input.token, refreshToken: input.refreshToken, accessExpiresAt: jwtExpiry(input.token), schoolId: checked.schoolId, studentUid: input.studentUid,
    connectedAt: now, expiresAt, student: checked.student,
  };
  try {
    await saveConnection(workspaceId, connection);
  } catch (e) {
    if (e instanceof ConnectionUnavailableError) return { ok: false, status: 503, error: "Connecting isn't available right now." };
    throw e;
  }
  // Show this platform's colleges from now on; the other platform's stay saved, hidden.
  const doc = decodeScattergramDoc(await readScattergramText(workspaceId));
  await writeScattergramText(workspaceId, JSON.stringify(setActiveSource(doc, input.platform, now)));
  return { ok: true, connection };
}
