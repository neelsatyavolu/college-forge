import { randomInt } from "node:crypto";
import { deleteDoc, listDocs, readDoc, updateDoc, writeDoc } from "./doc-store";
import { sendEmail } from "./email";
import { arrivalEmail, notPortalEmail } from "./notify/inbox-mail";
import { recipientOf } from "./notify/send";
import { openJson, readLogins, readMaster, sealJson, type Sealed } from "./portal-logins";
import { saveSetup } from "./portal-setup";
import { catalogUrlsAllowed, hostOf, masterAllowed, trustedSchoolLink } from "./portal-check";
import { getWorkspace } from "./store";
import { TrackerError, addApp, markSetupWaiting, setLogin, updateApp, useMasterFor } from "./tracker-service";
import type { PortalResult, TrackedApp } from "./tracker";

/**
 * Forwarding portal emails. A student gets a private address on the College Apps mail domain; the College
 * Apps Worker receives what lands there, reads it for a school's account-setup email, sets the portal up
 * where it can, and reports back here. Forge keeps the school and the login; the Worker keeps nothing.
 */

export const INBOX_DOMAIN = "collegeapps.n3el.dev";
/** Forwarded emails per address per UTC day. */
export const MAX_EMAILS_PER_DAY = 20;

/** A portal login found in a forwarded email (same shape as College Apps' web/src/lib/arrival.ts). */
export interface Arrival {
  receivedAt: number;
  collegeId: string | null;
  name: string;
  portalUrl: string;
  username: string;
  password: string;
  /** verified: set and signed in with. set: set, but signing in afterwards failed. todo: nothing changed. */
  state: "verified" | "set" | "todo";
  pin: string;
  link: string;
  reason: string;
  portal?: Omit<PortalResult, "checkedAt" | "ok" | "error">;
}

/** One forwarded email in the "Recent forwarded emails" list. Never the PIN, link or password. `not-portal`: no set-up found in it. */
export type RecentArrival = { name: string; state: Arrival["state"] | "not-portal"; reason: string; receivedAt: number };
export const MAX_RECENT = 20;

/** A forwarded email the Worker is still on: reading it, or setting up `name`'s portal. Shown on Portals while it runs. */
export type Working = { name: string; stage: "reading" | "setting-up"; at: number };
/** Past this, a forward that never reported back is no longer shown as running. */
export const WORKING_TTL_MS = 15 * 60 * 1000;

/** `masterForNew`: portals set up from a forwarded email get the master password instead of a generated one. */
type Profile = { token: string; birthdate: string; day: string; count: number; recent?: RecentArrival[]; masterForNew?: boolean; working?: Working | null };
/**
 * One forwarded email's progress. `placeholder` says the first call saved the new password as the school's
 * login (it had none); otherwise a password the portal may not have yet waits sealed in `pending`, so an
 * existing working login is never replaced before the outcome is known.
 */
type ArrivalRecord = { workspaceId: string; appId: string; emailed: boolean; placeholder?: boolean; pending?: Sealed };

const safe = (id: string) => id.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64);
const profileKey = (workspaceId: string) => `inbox-profile/${safe(workspaceId)}.json`;
const tokenKey = (token: string) => `inbox/${token}.json`;
const arrivalKey = (id: string) => `inbox-arrival/${safe(id)}.json`;
const aad = (workspaceId: string) => `forge-inbox:${workspaceId}`;
const TOKEN = /^[a-z0-9]{20}$/;
const ORIGIN = () => (process.env.FORGE_ORIGIN || "https://forge.xanom.co").replace(/\/$/, "");

/** 20 random letters and digits (about 100 bits): the address is the only thing that says whose it is. */
function newToken(): string {
  const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
  return Array.from({ length: 20 }, () => chars[randomInt(chars.length)]).join("");
}

async function readProfile(workspaceId: string): Promise<Profile | null> {
  const sealed = await readDoc<Sealed>(profileKey(workspaceId));
  return sealed ? openJson<Profile>(aad(workspaceId), sealed) : null;
}

export type InboxStatus = { address: string | null; birthdate: boolean; useMasterForNew: boolean; recent: RecentArrival[]; working: Working | null };

export async function inboxStatus(workspaceId: string, now = Date.now()): Promise<InboxStatus> {
  const p = await readProfile(workspaceId);
  const working = p?.working && now - p.working.at < WORKING_TTL_MS ? p.working : null;
  return { address: p ? `${p.token}@${INBOX_DOMAIN}` : null, birthdate: !!p?.birthdate, useMasterForNew: !!p?.masterForNew, recent: p?.recent ?? [], working };
}

/**
 * Turns forwarding on or off, replaces the address, saves the birthdate some portals ask for, or sets
 * whether new portals get the master password.
 */
export async function setInbox(
  workspaceId: string,
  opts: { on: boolean; newAddress?: boolean; birthdate?: string; useMasterForNew?: boolean },
): Promise<InboxStatus> {
  const current = await readProfile(workspaceId);
  if (!opts.on) {
    if (current) await deleteDoc(tokenKey(current.token));
    await deleteDoc(profileKey(workspaceId));
    return { address: null, birthdate: false, useMasterForNew: false, recent: [], working: null };
  }
  const token = !current || opts.newAddress ? newToken() : current.token;
  const birthdate = opts.birthdate !== undefined ? opts.birthdate : (current?.birthdate ?? "");
  const masterForNew = opts.useMasterForNew !== undefined ? opts.useMasterForNew : !!current?.masterForNew;
  const next: Profile = {
    token,
    birthdate,
    day: current?.day ?? "",
    count: current?.count ?? 0,
    ...(current?.recent?.length ? { recent: current.recent } : {}),
    ...(masterForNew ? { masterForNew } : {}),
  };
  await writeDoc(tokenKey(token), { workspaceId });
  await writeDoc(profileKey(workspaceId), sealJson(aad(workspaceId), next));
  if (current && current.token !== token) await deleteDoc(tokenKey(current.token));
  return inboxStatus(workspaceId);
}

async function workspaceOf(token: string): Promise<string | null> {
  if (!TOKEN.test(token)) return null;
  const entry = await readDoc<{ workspaceId: string }>(tokenKey(token));
  if (!entry?.workspaceId) return null;
  // The profile is the authority: a token doc left behind by an interrupted change is ignored.
  const p = await readProfile(entry.workspaceId).catch(() => null);
  return p?.token === token ? entry.workspaceId : null;
}

/** The school an email is about, as the Worker read it: where it will type a password. */
export type LookupTarget = { collegeId?: string | null; portalUrl?: string; link?: string };

/**
 * One email arrived for this address. Counts it against the daily limit. Null for an unknown address.
 * `usePassword` is the master password when the student chose it for new portals; the Worker uses it if
 * the school's password rules allow, and generates one otherwise. Anyone can send to the address, so the
 * master is given only for a catalog school whose portal and activation links are all that school's own
 * hosts; without a `target`, with no link in it, or for any other school there is no master. The Worker
 * must send every URL it will type the password into, and must not type it after a redirect off those hosts.
 */
export async function lookupInbox(
  token: string,
  now = Date.now(),
  target: LookupTarget = {},
): Promise<{ email: string; birthdate: string; allowed: boolean; usePassword?: string } | null> {
  const workspaceId = await workspaceOf(token);
  if (!workspaceId) return null;
  const email = await recipientOf(workspaceId);
  if (!email) return null;
  const day = new Date(now).toISOString().slice(0, 10);
  let allowed = false;
  let birthdate = "";
  let masterForNew = false;
  await updateDoc<Sealed>(profileKey(workspaceId), (cur) => {
    if (!cur) throw new Error("inbox profile vanished");
    const p = openJson<Profile>(aad(workspaceId), cur);
    const count = p.day === day ? p.count : 0;
    allowed = count < MAX_EMAILS_PER_DAY;
    birthdate = p.birthdate;
    masterForNew = !!p.masterForNew;
    return sealJson(aad(workspaceId), {
      ...p, day, count: allowed ? count + 1 : count,
      ...(allowed ? { working: { name: "", stage: "reading", at: now } satisfies Working } : {}),
    });
  });
  const trusted = catalogUrlsAllowed(target.collegeId, [target.portalUrl ?? "", target.link ?? ""]);
  const master = masterForNew && allowed && trusted ? await readMaster(workspaceId) : null;
  return { email, birthdate, allowed, ...(master ? { usePassword: master.password } : {}) };
}

/** Adds one forwarded email to the capped recent list (newest first); that email is no longer running. */
async function logArrival(workspaceId: string, entry: RecentArrival): Promise<void> {
  await updateDoc<Sealed>(profileKey(workspaceId), (cur) => {
    if (!cur) throw new Error("inbox profile vanished");
    const p = openJson<Profile>(aad(workspaceId), cur);
    return sealJson(aad(workspaceId), { ...p, working: null, recent: [entry, ...(p.recent ?? [])].slice(0, MAX_RECENT) });
  });
}

/** Says which school's portal a forward is now setting up. Progress only: a failure here never stops the set-up. */
async function markWorking(workspaceId: string, working: Working): Promise<void> {
  await updateDoc<Sealed>(profileKey(workspaceId), (cur) => {
    if (!cur) throw new Error("inbox profile vanished");
    return sealJson(aad(workspaceId), { ...openJson<Profile>(aad(workspaceId), cur), working });
  }).catch((err) => {
    console.error("inbox progress failed", err instanceof Error ? err.name : "unknown");
  });
}

/**
 * Whether an arrival's portal and set-up links are the school's own: a catalog school's hosts, or for any
 * other school the host of its saved portal link. Needs at least one link.
 */
function sameSchoolPortal(app: TrackedApp, urls: string[]): boolean {
  const given = urls.filter(Boolean);
  if (app.collegeId) return catalogUrlsAllowed(app.collegeId, given);
  const host = hostOf(app.portalUrl);
  return !!host && given.length > 0 && given.every((u) => hostOf(u) === host);
}

/**
 * Saves the login a final arrival set: as the master login when it is the master's password, else the school's
 * own. applyArrival only passes the master's password for a school allowed to have it.
 */
async function saveArrivalLogin(workspaceId: string, appId: string, login: { username: string; password: string }): Promise<void> {
  const master = await readMaster(workspaceId);
  if (master && master.password === login.password && master.username === login.username) {
    try {
      await useMasterFor(workspaceId, appId, true);
      return;
    } catch (err) {
      if (!(err instanceof TrackerError)) throw err;
    }
  }
  await setLogin(workspaceId, appId, login);
}

/**
 * Saves what the Worker found. Called twice per email for a catalog school: once before anything is typed
 * into the portal (so a password set there is never known only to the portal) and once with the outcome.
 * Idempotent by `arrivalId`; the student is emailed once, on the final call.
 */
export async function applyArrival(token: string, arrivalId: string, arrival: Arrival, final: boolean): Promise<boolean> {
  const workspaceId = await workspaceOf(token);
  if (!workspaceId) return false;
  const prior = await readDoc<ArrivalRecord>(arrivalKey(arrivalId));
  if (prior && prior.workspaceId !== workspaceId) return false;
  // Already finished and emailed: a retried or late callback changes nothing.
  if (prior?.emailed) return true;
  const app = prior
    ? { id: prior.appId }
    // A school sends a portal set-up email only after the student applies, so a new school starts as submitted.
    : await addApp(workspaceId, { ...(arrival.collegeId ? { collegeId: arrival.collegeId } : {}), name: arrival.name, portalUrl: arrival.portalUrl, portalFromEmail: true, status: "submitted" });
  const tracked = (await getWorkspace(workspaceId)).tracker.apps.find((a) => a.id === app.id);
  if (!tracked) return false;
  const saved = (await readLogins(workspaceId))[app.id];
  const master = await readMaster(workspaceId);
  // The master password goes only to a catalog school whose host didn't come from an email; anything else
  // that arrives carrying it is dropped rather than saved.
  const isMaster = !!master && arrival.password === master.password;
  const masterOk = !!tracked.collegeId && masterAllowed(tracked);
  // A host from an email gets no saved login at all; its password stays in the set-up details below.
  const emailHost = !!tracked.portalFromEmail;
  // A login that works (the school's own or the master's) is replaced only by an email from that school's
  // portal: a lookalike matched by name alone keeps its password in the set-up details below instead.
  const working = (!!saved || !!master?.appIds[app.id]) && !prior?.placeholder;
  const offHost = working && !sameSchoolPortal(tracked, [arrival.portalUrl, arrival.link]);
  const login = arrival.username && arrival.password && !emailHost && !offHost && (!isMaster || masterOk) ? { username: arrival.username, password: arrival.password } : null;
  // Only a link that goes to the school itself is kept; a forged email's link is never shown as Forge's.
  const link = arrival.link && trustedSchoolLink(tracked, arrival.link) ? arrival.link : "";

  if (!final) {
    // Before anything is typed into the portal: keep the password, but never over a login that works,
    // whether the school's own or the master login.
    const record: ArrivalRecord = { workspaceId, appId: app.id, emailed: false };
    if (login && !working) {
      await setLogin(workspaceId, app.id, login);
      record.placeholder = true;
    } else if (login) {
      record.pending = sealJson(aad(workspaceId), login);
    }
    await writeDoc(arrivalKey(arrivalId), record);
    await markWorking(workspaceId, { name: arrival.name, stage: "setting-up", at: Date.now() });
    return true;
  }

  if (!prior) await writeDoc(arrivalKey(arrivalId), { workspaceId, appId: app.id, emailed: false } satisfies ArrivalRecord);
  if (arrival.state !== "todo" && login) {
    await saveArrivalLogin(workspaceId, app.id, login);
  } else if (arrival.state === "todo" && prior?.placeholder && saved && login && saved.password === login.password) {
    // The portal never got this password: take the placeholder back off.
    await setLogin(workspaceId, app.id, null);
  }
  if (prior?.pending) await updateDoc<ArrivalRecord>(arrivalKey(arrivalId), (cur) => ({ ...(cur ?? prior), pending: undefined }));

  // Short of verified, or on a host from an email (no login is saved there), keep what the student needs to
  // finish by hand, sealed, instead of throwing it away.
  // The master password is never copied in: the student already knows it, and forgetting it must stick.
  const password = isMaster ? "" : arrival.password;
  if ((arrival.state !== "verified" || emailHost || offHost) && (arrival.pin || link || password)) {
    await saveSetup(workspaceId, app.id, {
      username: arrival.username, password, pin: arrival.pin, link,
      state: arrival.state === "verified" ? "set" : arrival.state, reason: arrival.reason, receivedAt: Date.now(),
    });
    await markSetupWaiting(workspaceId, app.id);
  }
  await logArrival(workspaceId, { name: arrival.name, state: arrival.state, reason: arrival.reason.slice(0, 200), receivedAt: Date.now() }).catch((err) => {
    console.error("inbox recent log failed", err instanceof Error ? err.name : "unknown");
  });

  const note = arrival.state === "verified" ? "Set up from a forwarded email." : `Set up from a forwarded email: ${arrival.reason}`;
  await updateApp(workspaceId, app.id, (a) => ({ notes: [a.notes, note].filter(Boolean).join("\n\n").slice(0, 4000) }));
  await updateDoc<ArrivalRecord>(arrivalKey(arrivalId), (cur) => ({ ...(cur ?? { workspaceId, appId: app.id }), emailed: true }));
  await tell(workspaceId, arrivalEmail(arrival, ORIGIN(), { saved: !!login }));
  return true;
}

/** The forwarded email wasn't a portal setup email. */
export async function notPortal(token: string, subject: string): Promise<boolean> {
  const workspaceId = await workspaceOf(token);
  if (!workspaceId) return false;
  await logArrival(workspaceId, { name: subject.trim().slice(0, 160) || "An email with no subject", state: "not-portal", reason: "", receivedAt: Date.now() }).catch((err) => {
    console.error("inbox recent log failed", err instanceof Error ? err.name : "unknown");
  });
  await tell(workspaceId, notPortalEmail(subject, ORIGIN()));
  return true;
}

/** A failed confirmation email shouldn't lose the login, which is already saved. */
async function tell(workspaceId: string, email: { subject: string; text: string; html: string }): Promise<void> {
  const to = await recipientOf(workspaceId);
  if (!to) return;
  try {
    await sendEmail(to, email);
  } catch (err) {
    console.error("inbox email failed", err instanceof Error ? err.name : "unknown");
  }
}

/** What account deletion removes from forwarding, found before anything changes (a read that fails throws). */
export type InboxFound = { token: string | null; arrivals: string[] };

/**
 * Account deletion, discovery: the forwarding address and any forwarded email still in progress for this
 * workspace (its record may hold a sealed password). A profile that no longer opens (the key changed) still
 * goes; its address is then unknown, but workspaceOf ignores an address whose profile is gone.
 */
export async function findInbox(workspaceId: string): Promise<InboxFound> {
  const sealed = await readDoc<Sealed>(profileKey(workspaceId));
  let token: string | null = null;
  if (sealed) {
    try {
      const profile = openJson<Profile>(aad(workspaceId), sealed);
      token = TOKEN.test(profile.token) ? profile.token : null;
    } catch {
      token = null;
    }
  }
  const arrivals: string[] = [];
  for (const key of await listDocs("inbox-arrival/")) {
    if ((await readDoc<ArrivalRecord>(key))?.workspaceId === workspaceId) arrivals.push(key);
  }
  return { token, arrivals };
}

/** Account deletion: mail to the address finds no one, and the profile and in-progress records go. */
export async function deleteInbox(workspaceId: string, found: InboxFound): Promise<void> {
  if (found.token) await deleteDoc(tokenKey(found.token));
  await deleteDoc(profileKey(workspaceId));
  for (const key of found.arrivals) if (key.startsWith("inbox-arrival/")) await deleteDoc(key);
}
