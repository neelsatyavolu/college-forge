import { z } from "zod";
import { getWorkspace, updateWorkspace } from "./store";
import { decisionDateOf, findApp, replaceApp, statusInfo, todayIso, withDecisionRelease } from "./tracker";
import { TrackerError } from "./tracker-service";
import { cycleShift } from "./cycle-dates";
import { CALENDAR_KINDS, CALENDAR_KIND_LABELS, CalendarPrefsEdit, applyCalendarPrefs, calendarPrefsOf } from "./calendar-prefs";

/**
 * MCP tools for the calendar: decision release dates and times (the Decisions tab's "Research decisions"
 * button asks the copilot to find them) and what the calendar carries. lib/mcp-tools.ts lists them and
 * lib/copilot-bridge-tools.ts gives them to the in-app copilot.
 */

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use yyyy-mm-dd");
const KIND_HELP = CALENDAR_KINDS.map((k) => `${k} (${CALENDAR_KIND_LABELS[k]})`).join(", ");

/** Schools still waiting on a decision, with what Forge knows about its date and time. */
async function decisionDates(workspaceId: string) {
  const ws = await getWorkspace(workspaceId);
  const today = todayIso();
  return {
    today,
    schools: ws.tracker.apps
      .filter((a) => ["working", "waiting"].includes(statusInfo(a.status).stage))
      .map((a) => {
        const d = decisionDateOf(a, today, cycleShift(ws));
        const release = a.decisionRelease && d && a.decisionRelease.date === d.date ? a.decisionRelease : undefined;
        return {
          school: a.name,
          round: a.status === "deferred" ? `RD (deferred from ${a.round || a.portal?.round || "early"})` : a.round || a.portal?.round || "",
          status: statusInfo(a.status).label,
          decision_date: d?.date ?? null,
          basis: !d ? "unknown" : d.estimated ? "Forge's estimate from last year" : d.projected ? "projected by research" : a.decisionDate ? "saved" : "portal",
          time: d?.time ?? null,
          timezone: d?.tz ?? null,
          source: release?.source ?? null,
        };
      }),
  };
}

async function setRelease(workspaceId: string, input: { school: string; date: string; time?: string; timezone?: string; projected?: boolean; source_url?: string }) {
  let saved = "";
  await updateWorkspace(workspaceId, (ws) => {
    const app = findApp(ws.tracker, input.school);
    if (!app) throw new TrackerError(`No application matches "${input.school}". Use list_applications to see the schools.`);
    try {
      const next = withDecisionRelease(app, { date: input.date, time: input.time, tz: input.timezone, projected: input.projected, source: input.source_url });
      saved = app.name;
      return { ...ws, tracker: replaceApp(ws.tracker, next) };
    } catch (err) {
      throw new TrackerError(err instanceof Error ? err.message : "Couldn't save that decision date.");
    }
  });
  const ws = await getWorkspace(workspaceId);
  const app = findApp(ws.tracker, saved)!;
  const d = decisionDateOf(app, todayIso(), cycleShift(ws));
  return { school: saved, decision_date: d?.date ?? null, time: d?.time ?? null, timezone: d?.tz ?? null, projected: !!d?.projected, on_calendar: d?.time ? "15-minute block at the release time" : "all-day event" };
}

export const CALENDAR_TOOLS = [
  {
    name: "get_decision_dates",
    title: "Decision dates to research",
    description:
      "Lists the schools still waiting on a decision with their round (a deferred school waits on its Regular Decision date), the decision date Forge has (and whether it was saved, posted by the portal, projected by research or estimated from last year), the release time and time zone if known, and the source. Use it before researching decision dates.",
    input: z.object({}),
    readOnly: true,
    run: async (ws: string) => decisionDates(ws),
  },
  {
    name: "set_decision_release",
    title: "Save a decision release date and time",
    description:
      "Saves when one school releases decisions for the student's round: date (yyyy-mm-dd), and only when the school or a reliable report states it, time (HH:MM, 24-hour) with timezone (the IANA zone the time is given in, e.g. America/New_York for \"7 pm ET\"). Leave time out when unsure: the calendar then shows an all-day event; with a time it shows a 15-minute free block. Set projected: true when the date is inferred from past cycles rather than announced for this one. source_url: the https page it came from. Replaces the school's decision date; the student sees it on Decisions and in their calendar.",
    input: z.object({
      school: z.string().min(1),
      date: day,
      time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM, 24-hour").optional(),
      timezone: z.string().min(3).max(64).optional(),
      projected: z.boolean().optional(),
      source_url: z.string().max(500).optional(),
    }),
    readOnly: false,
    run: async (ws: string, input: { school: string; date: string; time?: string; timezone?: string; projected?: boolean; source_url?: string }) => setRelease(ws, input),
  },
  {
    name: "set_calendar_options",
    title: "Change what goes on the calendar",
    description: `Changes the student's synced calendar (Share & export → Subscribe in your calendar). include: which kinds of dates go on it, each true or false: ${KIND_HELP}. titles: "school-first" ("Stanford — decision") or "type-first" ("Decision: Stanford"). names: "full" or "short" school names. deadlineReminderDays: 0, 1, 3, 7 or 14 days before application deadlines (0 = none). decisionAlertMinutes: -1 (none), 0, 15 or 60 minutes before a decision with a release time. Only the fields passed change. Call with no fields to read the current options.`,
    input: CalendarPrefsEdit,
    readOnly: false,
    run: async (workspaceId: string, edit: CalendarPrefsEdit) => {
      const touched = Object.keys(edit).length > 0;
      const ws = touched
        ? await updateWorkspace(workspaceId, (w) => ({ ...w, calendarPrefs: applyCalendarPrefs(calendarPrefsOf(w.calendarPrefs), edit) }))
        : await getWorkspace(workspaceId);
      return { options: calendarPrefsOf(ws.calendarPrefs), subscribed: !!ws.calendarFeed };
    },
  },
];
