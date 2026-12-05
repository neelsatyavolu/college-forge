/**
 * Pangram's web-dashboard API (the one www.pangram.com/dashboard calls), used with the student's own Pangram
 * account: a Django session (the sessionid cookie, with its CSRF token kept server-side in that session) from an email-and-password sign-in. Scans spend the
 * account's dashboard credits. Every request goes to the one fixed host below; the only request-derived part of a
 * request is a task id that must match TASK_ID. Logs never carry the password, cookies, the essay text or
 * Pangram's response.
 */

export const PANGRAM_API = "https://web.pangram.com";
const ORIGIN = "https://www.pangram.com";
const REQUEST_TIMEOUT_MS = 30_000;
const MAX_RESPONSE_BYTES = 4 * 1024 * 1024;
const POLL_MS = 2_000;
/** How long a scan may wait for Pangram's task to finish before giving up. */
const SCAN_BUDGET_MS = 120_000;
/** Used when Pangram's session cookie carries no expiry. */
const DEFAULT_SESSION_SEC = 7 * 24 * 3600;
const TASK_ID = /^[A-Za-z0-9-]{1,100}$/;
const COOKIE_VALUE = /^[A-Za-z0-9._:-]{1,2048}$/;
export const MAX_FLAGGED = 60;

/** `login`: Pangram refused the email and password or the session. `quota`: out of credits or rate-limited. `upstream`: anything else. */
export type PangramErrorKind = "login" | "quota" | "upstream";

export class PangramError extends Error {
  constructor(readonly kind: PangramErrorKind, readonly status = 0) {
    super(`Pangram ${kind}${status ? ` (${status})` : ""}`);
    this.name = "PangramError";
  }
}

const kindOf = (status: number): PangramErrorKind => (status === 401 || status === 403 ? "login" : status === 402 || status === 429 ? "quota" : "upstream");

/** A signed-in dashboard session. `expiresAt` is in seconds. */
export type PangramSession = { sessionId: string; csrf: string; expiresAt: number };

/** Reads the body as text, cancelling the stream once it passes MAX_RESPONSE_BYTES. */
async function readCapped(res: Response): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_RESPONSE_BYTES) {
        await reader.cancel().catch(() => undefined);
        throw new PangramError("upstream", res.status);
      }
      chunks.push(value);
    }
  } catch (err) {
    if (err instanceof PangramError) throw err;
    throw new PangramError("upstream", res.status);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.byteLength;
  }
  return new TextDecoder().decode(all);
}

type Cookies = Record<string, { value: string; expiresAt?: number }>;

/** The cookies a response sets, by name, with their expiry in seconds when one is given. */
function setCookies(res: Response, nowSec: number): Cookies {
  const out: Cookies = {};
  const list = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [];
  for (const line of list) {
    const [pair = "", ...attrs] = line.split(";");
    const eq = pair.indexOf("=");
    if (eq < 1) continue;
    const name = pair.slice(0, eq).trim();
    const value = pair.slice(eq + 1).trim();
    let expiresAt: number | undefined;
    for (const a of attrs) {
      const [k = "", v = ""] = a.split("=").map((s) => s.trim());
      if (k.toLowerCase() === "max-age" && /^\d+$/.test(v)) expiresAt = nowSec + Number(v);
      else if (k.toLowerCase() === "expires" && expiresAt === undefined) {
        const t = Date.parse(v);
        if (Number.isFinite(t)) expiresAt = t / 1000;
      }
    }
    out[name] = { value, expiresAt };
  }
  return out;
}

type Sent = { res: Response; data: unknown };

/** Pangram keeps the CSRF token in the Django session (not a csrftoken cookie), so a request carries just the session cookie and the token header. */
async function send(path: string, opts: { body?: unknown; session?: Pick<PangramSession, "sessionId" | "csrf"> } = {}): Promise<Sent> {
  let res: Response;
  try {
    res = await fetch(PANGRAM_API + path, {
      method: opts.body === undefined ? "GET" : "POST",
      headers: {
        accept: "application/json",
        origin: ORIGIN,
        referer: `${ORIGIN}/`,
        "user-agent": "Mozilla/5.0 (compatible; Forge)",
        ...(opts.session ? { cookie: `sessionid=${opts.session.sessionId}` } : {}),
        ...(opts.body !== undefined ? { "content-type": "application/json" } : {}),
        ...(opts.body !== undefined && opts.session ? { "x-csrftoken": opts.session.csrf } : {}),
      },
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      redirect: "error",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    throw new PangramError("upstream");
  }
  if (!res.ok) {
    await res.body?.cancel().catch(() => undefined);
    throw new PangramError(kindOf(res.status), res.status);
  }
  if (Number(res.headers.get("content-length") || 0) > MAX_RESPONSE_BYTES) throw new PangramError("upstream", res.status);
  const text = await readCapped(res);
  try {
    return { res, data: text ? (JSON.parse(text) as unknown) : {} };
  } catch {
    throw new PangramError("upstream", res.status);
  }
}

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);
const str = (v: unknown, max: number): string => (typeof v === "string" ? v.slice(0, max) : "");
const cookieValue = (v: string | undefined): string => (v && COOKIE_VALUE.test(v) ? v : "");

/** Asks for a CSRF token. Without a session Pangram starts an anonymous one and sets its cookie. */
async function csrfFor(session: Pick<PangramSession, "sessionId" | "csrf"> | undefined, nowSec: number): Promise<{ sessionId: string; csrf: string; expiresAt?: number }> {
  const { res, data } = await send("/api/accounts/get-csrf/", session ? { session } : {});
  const set = setCookies(res, nowSec).sessionid;
  const sessionId = cookieValue(set?.value) || session?.sessionId || "";
  const csrf = cookieValue(str(obj(data).csrfToken, 2048));
  if (!sessionId || !csrf) throw new PangramError("upstream");
  return { sessionId, csrf, expiresAt: set?.expiresAt };
}

/**
 * Signs in with email and password the way the dashboard's login form does: an anonymous session and its CSRF
 * token, the login (which replaces the session), then the signed-in session's own CSRF token.
 */
export async function signIn(email: string, password: string, nowSec = Date.now() / 1000): Promise<PangramSession> {
  const anon = await csrfFor(undefined, nowSec);
  const login = await send("/api/login/", { body: { email, password }, session: anon });
  const set = setCookies(login.res, nowSec).sessionid;
  const sessionId = cookieValue(set?.value);
  if (!sessionId || sessionId === anon.sessionId) throw new PangramError("login");
  const signedIn = await csrfFor({ sessionId, csrf: anon.csrf }, nowSec);
  return { sessionId: signedIn.sessionId, csrf: signedIn.csrf, expiresAt: set?.expiresAt ?? nowSec + DEFAULT_SESSION_SEC };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Starts a dashboard AI check (no similarity check, not added to Pangram's similarity repository) and polls it until
 * Pangram finishes. Returns the finished result.
 */
export async function scanText(session: PangramSession, text: string, opts: { pollMs?: number; budgetMs?: number } = {}): Promise<unknown> {
  const pollMs = opts.pollMs ?? POLL_MS;
  const deadline = Date.now() + (opts.budgetMs ?? SCAN_BUDGET_MS);
  const started = await send("/api/classify-text-sliding-window/", {
    session,
    body: { text, logging: true, include_plagiarism: false, orchestrate_plagiarism: false, insert_to_repository: false },
  });
  const first = obj(started.data);
  if (started.res.status !== 202) {
    if (!("response" in first)) throw new PangramError("upstream", started.res.status);
    return first;
  }
  const taskId = str(first.task_id, 200);
  if (!TASK_ID.test(taskId)) throw new PangramError("upstream");
  for (let attempt = 0; ; attempt++) {
    // Short texts finish within a second or two, so poll quickly at first, then every pollMs.
    const wait = Math.min(pollMs, 500 * 2 ** attempt);
    if (Date.now() + wait > deadline) throw new PangramError("upstream");
    await sleep(wait);
    const polled = await send("/api/classify-text-sliding-window/status/", { session, body: { task_ids: [taskId] } });
    const tasks = Array.isArray(obj(polled.data).tasks) ? (obj(polled.data).tasks as unknown[]).map(obj) : [];
    const task = tasks.find((t) => t.task_id === taskId);
    if (!task) continue;
    if (task.status === "success") return task.result;
    if (task.status === "failed" || task.status === "not_found") throw new PangramError("upstream");
  }
}

export type Verdict = "ai" | "mixed" | "human";
export type ScanSummary = {
  verdict: Verdict | "unknown";
  headline: string;
  /** Share of the text Pangram classed as AI-written, AI-assisted ("mixed" in Forge's stored check) and human. */
  ai: number;
  mixed: number;
  human: number;
  message: string;
  /** How many passages Pangram scored; `flagged` holds at most MAX_FLAGGED of the AI or AI-assisted ones. */
  segments: number;
  flaggedCount: number;
  flagged: { sentence: string; prob: number; label: string }[];
  version: string;
};

const VERDICTS: Record<string, Verdict> = { ai: "ai", mixed: "mixed", human: "human" };

/** The finished result's `overall` block, wherever Pangram nests it. */
function overallOf(raw: unknown): Record<string, unknown> {
  const res = obj(raw);
  const inResponse = obj(obj(res.response).overall);
  if (Object.keys(inResponse).length) return inResponse;
  const top = obj(res.overall);
  return Object.keys(top).length ? top : res;
}

/** One or more line breaks, including blank lines in between: Pangram turns each such run into a single "\n". */
const LINE_BREAKS = /\r?\n(?:[ \t]*\r?\n)*/g;

/**
 * The text as Pangram scores it (each run of line breaks becomes one "\n"), with `at[i]` the index in the original
 * of normalized character i, and `at[length]` the original's length. Pangram's window offsets count in this form.
 */
export function pangramText(text: string): { text: string; at: number[] } {
  const at: number[] = [];
  let out = "";
  let from = 0;
  const copy = (end: number) => {
    for (let i = from; i < end; i++) at.push(i);
    out += text.slice(from, end);
  };
  for (const m of text.matchAll(LINE_BREAKS)) {
    const start = m.index ?? 0;
    copy(start);
    at.push(start);
    out += "\n";
    from = start + m[0].length;
  }
  copy(text.length);
  at.push(text.length);
  return { text: out, at };
}

const isIndex = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;

/**
 * Pangram's result cut to what Forge shows, with every field type-checked (it's external data). Flagged passages
 * are cut from `text` (what Forge sent) by Pangram's character offsets, mapped back through pangramText() so they
 * match the draft exactly for highlighting. When the offsets fit neither form, Pangram's own window text is used.
 */
export function summarize(raw: unknown, text = ""): ScanSummary {
  const o = overallOf(raw);
  const windows = Array.isArray(o.windows) ? o.windows.map(obj) : [];
  const norm = pangramText(text);
  // The last window ends at the end of the text Pangram scored, which says which form its offsets count in.
  const lastEnd = windows.reduce((max, w) => (isIndex(w.end_index) ? Math.max(max, w.end_index) : max), 0);
  const map = lastEnd === norm.text.length ? norm.at : lastEnd === text.length ? null : undefined;
  const passage = (w: Record<string, unknown>): string => {
    const s = w.start_index;
    const e = w.end_index;
    if (map !== undefined && isIndex(s) && isIndex(e) && e > s && e <= lastEnd) {
      return (map ? text.slice(map[s], map[e]) : text.slice(s, e)).trim();
    }
    return str(w.text, 4000).trim();
  };
  const flagged = windows
    .filter((w) => {
      const label = str(w.label, 40).toLowerCase();
      return label.startsWith("ai") || label.includes("generated") || label.includes("assisted");
    })
    .map((w) => ({ sentence: passage(w).slice(0, 4000), prob: num(w.ai_likelihood ?? w.ai_assistance_score), label: str(w.label, 40) }))
    .filter((f) => f.sentence);
  return {
    verdict: VERDICTS[str(o.prediction_short, 20).toLowerCase()] ?? "unknown",
    headline: str(o.headline, 120),
    ai: num(o.fraction_ai),
    mixed: num(o.fraction_ai_assisted),
    human: num(o.fraction_human),
    message: str(o.prediction, 400),
    segments: windows.length,
    flaggedCount: flagged.length,
    flagged: flagged.slice(0, MAX_FLAGGED),
    version: str(o.version, 60),
  };
}
