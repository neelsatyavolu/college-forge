import { decisionDateOf, statusInfo, todayIso } from "./tracker";
import { cycleShift } from "./cycle-dates";
import { INTEREST_LABELS, calendarInterest } from "./interest-log";
import { createHash } from "node:crypto";
import type { Workspace } from "./store";
import { showsDeadline } from "./aid-deadlines";
import { calendarPrefsOf, eventTitle, type CalendarKind } from "./calendar-prefs";
import { zonedToUtcStamp } from "./decision-release";

function line(s: string): string {
  return s.replace(/\r?\n/g, " ").trim();
}

/** Plain-text pack sized for paste into Common App / counselor email. */
export function exportPlainText(ws: Workspace, commonAppEssayId?: string): string {
  const a = ws.applicant;
  const p = ws.profile;
  const out: string[] = [];
  out.push("COLLEGE FORGE — EXPORT");
  out.push("=".repeat(40));
  out.push(`Name: ${a.name || "—"}`);
  out.push(`Cycle: ${a.cycle || "—"} · ${a.year || "—"}`);
  out.push(`High school: ${p.hs || "—"} · Grad: ${p.gradYear || "—"}`);
  out.push(`Location: ${p.location || "—"} · Residency: ${p.residency || "—"}`);
  out.push(`Intended major: ${p.intended || "—"}`);
  out.push(`GPA (W/UW): ${a.gpaWeighted} / ${a.gpaUnweighted}`);
  out.push(`SAT: ${a.sat}${a.satNote ? ` (${a.satNote})` : ""}`);
  out.push(`Counselor: ${p.counselor || "—"}`);
  out.push("");

  out.push("ACTIVITIES (Common App order)");
  out.push("-".repeat(40));
  if (!p.activities.length) out.push("(none)");
  for (const act of [...p.activities].sort((x, y) => x.rank - y.rank)) {
    out.push(`${act.rank}. ${act.name} — ${act.role || ""} (${act.type || ""})`);
    out.push(`   ${act.years || ""} · ${act.hpw || "?"} hr/wk · ${act.wpy || "?"} wk/yr`);
    if (act.desc) out.push(`   ${line(act.desc)}`);
    if (act.bullets?.length) act.bullets.forEach((b) => out.push(`   → ${line(b)}`));
    out.push("");
  }

  out.push("HONORS & AWARDS");
  out.push("-".repeat(40));
  if (!p.honors.length) out.push("(none)");
  for (const h of p.honors) {
    out.push(`• ${h.title} [${h.level}]${h.year ? ` · ${h.year}` : ""}${h.top ? " ★" : ""}`);
  }
  out.push("");

  out.push("SCHOOL LIST");
  out.push("-".repeat(40));
  for (const c of ws.colleges) {
    const st = trackedStatus(ws, c.slug);
    out.push(
      `• ${c.name} (${c.tier === "safety" ? "likely" : c.tier || "not assessed"}) · ${c.deadline || "deadline TBD"} · status: ${st}` +
        (c.admit ? ` · overall admit ${c.admit}` : "")
    );
  }
  if (ws.ed) out.push(`\nEarly Decision (binding): ${ws.ed.school} by ${ws.ed.deadline || "—"}`);
  out.push("");

  out.push("RECOMMENDATIONS");
  out.push("-".repeat(40));
  if (!ws.recommendations?.length) out.push("(none)");
  for (const r of ws.recommendations || []) {
    out.push(`• ${r.name} (${r.type}${r.subject ? ` · ${r.subject}` : ""}) — ${r.status}`);
  }
  out.push("");

  out.push("SCHOLARSHIPS");
  out.push("-".repeat(40));
  if (!ws.scholarships?.length) out.push("(none)");
  for (const s of ws.scholarships || []) {
    out.push(
      `• ${s.name}${s.amount ? ` · ${s.amount}` : ""}${s.deadline ? ` · due ${s.deadline}` : ""} — ${s.status}`
    );
  }
  out.push("");

  const fa = ws.financialAid;
  if (fa) {
    out.push("FINANCIAL AID");
    out.push("-".repeat(40));
    out.push(`FAFSA: ${fa.fafsaStatus || "not started"}`);
    out.push(`CSS Profile: ${fa.cssStatus || "not started"}`);
    out.push(`IDOC: ${fa.idocStatus || "n_a"}`);
    if (fa.notes) out.push(fa.notes);
    out.push("");
  }

  out.push("ESSAY DRAFTS");
  out.push("-".repeat(40));
  const allEssays = [
    ...ws.essays.commonApp.filter((essay) => !commonAppEssayId || essay.id === commonAppEssayId),
    ...Object.entries(ws.essays.supplements).flatMap(([slug, items]) =>
      items.map((e) => ({ ...e, group: e.group || slug }))
    ),
  ];
  for (const e of allEssays) {
    const draft = ws.essayDrafts?.[e.id] ?? e.starter ?? "";
    out.push(`\n## ${e.group ? `${e.group} — ` : ""}${e.label}`);
    out.push(`Prompt: ${e.prompt}`);
    out.push(`Limit: ${e.limit} ${e.unit}`);
    out.push(draft.trim() ? draft : "(empty draft)");
  }

  if (ws.advisorNotes?.length) {
    out.push("\n\nADVISOR NOTES");
    out.push("-".repeat(40));
    for (const n of ws.advisorNotes) {
      out.push(`[${n.author || "Advisor"} · ${new Date(n.createdAt).toISOString().slice(0, 10)}]`);
      out.push(n.body);
      out.push("");
    }
  }

  return out.join("\n");
}

/** Counselor one-pager (markdown). */
export function exportCounselorBrief(ws: Workspace): string {
  const a = ws.applicant;
  const p = ws.profile;
  const lines: string[] = [];
  lines.push(`# Counselor brief — ${a.name || "Student"}`);
  lines.push("");
  lines.push(`**Cycle:** ${a.cycle || "—"} · **Year:** ${a.year || "—"}`);
  lines.push(`**School:** ${p.hs || "—"} · Class of ${p.gradYear || "—"}`);
  lines.push(`**Major interest:** ${p.intended || "—"}`);
  lines.push(`**GPA:** W ${a.gpaWeighted} / UW ${a.gpaUnweighted} · **SAT:** ${a.sat}`);
  lines.push(`**Awards tracked:** ${a.awards ?? p.honors.length}`);
  lines.push("");
  if (ws.ed) {
    lines.push(`## Early Decision (binding)`);
    lines.push(`${ws.ed.school} — deadline ${ws.ed.deadline || "—"}`);
    if (ws.ed.reason) lines.push(`_${ws.ed.reason}_`);
    lines.push("");
  }
  lines.push("## List by tier");
  for (const tier of ["reach", "target", "safety"] as const) {
    const group = ws.colleges.filter((c) => c.tier === tier);
    if (!group.length) continue;
    lines.push(`### ${{ reach: "Reaches", target: "Targets", safety: "Likely" }[tier]}`);
    for (const c of group) {
      const st = trackedStatus(ws, c.slug);
      lines.push(`- **${c.short || c.name}** — ${c.deadline || "TBD"} · ${st}${c.admit ? ` · ${c.admit} admit` : ""}`);
    }
  }
  lines.push("");
  const unassessed = ws.colleges.filter((college) => !college.tier);
  if (unassessed.length) {
    lines.push("### Not assessed");
    unassessed.forEach((college) => lines.push(`- **${college.name}** — ${college.deadline || "deadline TBD"}`));
  }
  lines.push("## Top activities");
  for (const act of [...p.activities].sort((x, y) => x.rank - y.rank).slice(0, 5)) {
    lines.push(`${act.rank}. **${act.name}** — ${act.role || ""} (${act.hpw || "?"} hr/wk)`);
    if (act.desc) lines.push(`   ${act.desc}`);
  }
  lines.push("");
  lines.push("## Recommendations");
  for (const r of ws.recommendations || []) {
    lines.push(`- ${r.name} (${r.type}) — **${r.status}**${r.deadline ? ` · due ${r.deadline}` : ""}`);
  }
  if (!ws.recommendations?.length) lines.push("_None tracked yet._");
  lines.push("");
  lines.push("## Financial aid");
  lines.push(`- FAFSA: **${ws.financialAid?.fafsaStatus || "not started"}**`);
  lines.push(`- CSS Profile: **${ws.financialAid?.cssStatus || "not started"}**`);
  lines.push(`- IDOC: **${ws.financialAid?.idocStatus || "n_a"}**`);
  lines.push("");
  lines.push("_Generated by College Forge — student may share a live read-only link for updates._");
  return lines.join("\n");
}

function icsEscape(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r\n|\r|\n/g, "\\n");
}

function toIcsDate(raw: string, graduationYear: number): string | null {
  const iso = raw.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const named = raw.trim().match(/^([A-Za-z]+)\s+(\d{1,2})(?:,?\s+(\d{4}))?$/);
  if (!iso && !named) return null;
  const months = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
  const monthName = named?.[1].toLowerCase();
  const month = iso ? Number(iso[2]) - 1 : months.findIndex((name) => name === monthName || name.slice(0, 3) === monthName);
  const day = Number(iso ? iso[3] : named![2]);
  const explicitYear = iso ? iso[1] : named![3];
  const year = explicitYear ? Number(explicitYear) : graduationYear ? graduationYear - (month >= 6 ? 1 : 0) : 0;
  if (!Number.isInteger(year) || year < 1900 || year > 9999 || month < 0 || month > 11) return null;
  const date = new Date(Date.UTC(year, month, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month || date.getUTCDate() !== day) return null;
  return `${year}${String(month + 1).padStart(2, "0")}${String(day).padStart(2, "0")}`;
}

// RFC 5545: fold content lines at 75 octets without splitting UTF-8 characters.
function foldIcsLine(line: string): string {
  const result: string[] = [];
  let current = "";
  for (const character of line) {
    if (Buffer.byteLength(current + character, "utf8") > 75) {
      result.push(current);
      current = " ";
    }
    current += character;
  }
  result.push(current);
  return result.join("\r\n");
}

// The day after an all-day DTSTART, so every calendar shows a one-day event (RFC 5545 3.6.1).
function nextIcsDay(date: string): string {
  const next = new Date(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(4, 6)) - 1, Number(date.slice(6, 8)) + 1));
  return next.toISOString().slice(0, 10).replace(/-/g, "");
}

type CalEvent = {
  kind: CalendarKind;
  date: string;
  school?: string;
  what: string;
  detail?: string;
  /** Floating local time, an hour long (interviews and visits). */
  time?: string;
  /** A decision release: a 15-minute free block at this UTC instant. */
  utc?: string;
  location?: string;
  url?: string;
  deadline?: boolean;
  uid?: string;
};

/** The student's Forge page for a school: its shortlist page, its Explore page, or Portals. */
function forgePage(origin: string, app: { slug?: string; collegeId: string | null }): string {
  const base = origin.replace(/\/$/, "");
  if (app.slug) return `${base}/#shortlist/${encodeURIComponent(app.slug)}`;
  if (app.collegeId) return `${base}/#explore/${encodeURIComponent(app.collegeId)}`;
  return `${base}/#applications`;
}

export interface CalendarOptions {
  /** false leaves out the student's own notes (the shared subscription). */
  notes?: boolean;
  /** Forge's origin, for the school-page links in decision events. */
  origin?: string;
}

/** Calendar content and an explicit count of dates that need correction. `today` (yyyy-mm-dd) dates the decision estimates. What goes on it and how titles read follow ws.calendarPrefs. */
export function exportCalendar(ws: Workspace, today = todayIso(), options: CalendarOptions = {}): { text: string; included: number; skipped: number } {
  const prefs = calendarPrefsOf(ws.calendarPrefs);
  // Subscribed calendars refetch every 6 hours (Apple and Outlook read these; Google keeps its own schedule).
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//College Forge//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "X-WR-CALNAME:College Forge deadlines", "REFRESH-INTERVAL;VALUE=DURATION:PT6H", "X-PUBLISHED-TTL:PT6H"];
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const origin = options.origin || process.env.FORGE_ORIGIN || "https://forge.n3el.dev";
  const shortName = (slug: string | undefined, name: string) => {
    if (prefs.names !== "short") return name;
    const college = slug ? (ws.colleges || []).find((c) => c.slug === slug) : undefined;
    return college?.short || name;
  };
  const events: CalEvent[] = [];
  for (const date of ws.criticalDates || []) events.push({ kind: "milestones", date: date.date, what: date.label, detail: date.detail });
  const tracked = ws.tracker?.apps || [];
  for (const app of tracked) {
    const stage = statusInfo(app.status).stage;
    const school = shortName(app.slug, app.name);
    if (app.deadline && stage === "working") events.push({ kind: "deadlines", date: app.deadline, school, what: `application due${app.round ? ` (${app.round})` : ""}`, detail: app.name, deadline: true });
    const decision = stage === "working" || stage === "waiting" ? decisionDateOf(app, today, cycleShift(ws)) : null;
    if (decision) {
      const page = forgePage(origin, app);
      const portal = /^https:\/\/[^\s]+$/.test(app.portalUrl || "") ? app.portalUrl : undefined;
      const what = decision.estimated ? "decision (estimated from last year)" : decision.projected ? "decision (projected)" : "decision";
      events.push({
        kind: decision.estimated ? "estimatedDecisions" : "decisions",
        date: decision.date,
        school,
        what,
        detail: `Your ${app.name} page on Forge: ${page}`,
        ...(decision.time && decision.tz ? { utc: zonedToUtcStamp(decision.date, decision.time, decision.tz) } : {}),
        location: portal,
        url: page,
        // One event per school's decision, so a date or time change moves it instead of adding another.
        uid: `decision:${app.id}`,
      });
    }
    if (stage !== "closed") {
      for (const followUp of app.followUps || []) {
        if (followUp.due && !followUp.done) events.push({ kind: "followUps", date: followUp.due, school, what: followUp.text, detail: app.name });
      }
    }
  }
  // Shortlist dates only where the Applications tab doesn't already give one (or the application is done).
  const covered = (slug: string) => tracked.some((a) => a.slug === slug && (a.deadline || statusInfo(a.status).stage !== "working"));
  for (const college of (ws.colleges || []).filter((c) => !covered(c.slug))) {
    const school = prefs.names === "short" ? college.short || college.name : college.name;
    for (const date of (college.deadlines || []).filter((d) => showsDeadline(d.plan, ws))) events.push({ kind: "shortlist", date: date.date, school, what: date.plan, detail: college.name, deadline: true });
    if (college.deadline && !college.deadlines?.length) events.push({ kind: "shortlist", date: college.deadline, school, what: "application", detail: college.name, deadline: true });
  }
  // Interviews and visits ahead, at their time when one is set (an hour long), otherwise all day.
  if (ws.tracker) {
    for (const { appId, school, event } of calendarInterest(ws.tracker, today)) {
      events.push({ kind: "interest", date: event.date, time: event.time, school, what: `${INTEREST_LABELS[event.kind].toLowerCase()}${event.who ? ` with ${event.who}` : ""}`, detail: school, uid: `interest:${appId}:${event.id}` });
    }
  }
  for (const scholarship of ws.scholarships || []) {
    if (scholarship.deadline) events.push({ kind: "scholarships", date: scholarship.deadline, what: `Scholarship: ${scholarship.name}`, detail: options.notes === false ? undefined : scholarship.notes });
  }
  for (const recommendation of ws.recommendations || []) {
    if (recommendation.deadline) events.push({ kind: "recommendations", date: recommendation.deadline, what: `Rec letter: ${recommendation.name}`, detail: recommendation.type });
  }
  const seen = new Set<string>();
  let included = 0;
  let skipped = 0;
  for (const event of events.filter((e) => prefs.include[e.kind])) {
    const date = toIcsDate(event.date, Number(ws.profile.gradYear));
    if (!date) { skipped += 1; continue; }
    const title = eventTitle(prefs, event.school, event.what);
    const time = event.time && /^([01]\d|2[0-3]):[0-5]\d$/.test(event.time) ? event.time.replace(":", "") : "";
    const uid = createHash("sha256").update(JSON.stringify(event.uid ? [ws.draftStorageKey, event.uid] : [ws.draftStorageKey, date, event.kind, event.school || "", event.what, event.detail || ""])).digest("hex").slice(0, 32);
    if (seen.has(uid)) continue;
    seen.add(uid);
    included += 1;
    const when = event.utc
      ? [`DTSTART:${event.utc}`, "DURATION:PT15M", "TRANSP:TRANSPARENT"]
      : time
        ? [`DTSTART:${date}T${time}00`, "DURATION:PT1H"]
        : [`DTSTART;VALUE=DATE:${date}`, `DTEND;VALUE=DATE:${nextIcsDay(date)}`, ...(event.kind === "decisions" || event.kind === "estimatedDecisions" ? ["TRANSP:TRANSPARENT"] : [])];
    lines.push("BEGIN:VEVENT", `UID:cf-${uid}@college-forge`, `DTSTAMP:${stamp}`, ...when, `SUMMARY:${icsEscape(title)}`);
    if (event.detail) lines.push(`DESCRIPTION:${icsEscape(event.detail)}`);
    if (event.location) lines.push(`LOCATION:${icsEscape(event.location)}`);
    if (event.url) lines.push(`URL:${event.url}`);
    if (event.deadline && prefs.deadlineReminderDays > 0) lines.push("BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${icsEscape(title)}`, `TRIGGER:-P${prefs.deadlineReminderDays}D`, "END:VALARM");
    if (event.utc && prefs.decisionAlertMinutes >= 0) lines.push("BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${icsEscape(title)}`, `TRIGGER:-PT${prefs.decisionAlertMinutes}M`, "END:VALARM");
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return { text: lines.map(foldIcsLine).join("\r\n") + "\r\n", included, skipped };
}

export function exportIcs(ws: Workspace): string {
  return exportCalendar(ws).text;
}

/** The Applications tab's status for a shortlist school, or "considering" when it isn't tracked. */
function trackedStatus(ws: Workspace, slug: string): string {
  const app = ws.tracker?.apps?.find((a) => a.slug === slug);
  return app ? statusInfo(app.status).label.toLowerCase() : "considering";
}
