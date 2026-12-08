import { z } from "zod";

/**
 * What the student's calendar (the webcal feed and the .ics download, lib/export.ts) carries and how its
 * events read. Stored on the workspace as `calendarPrefs`; anything missing falls back to DEFAULT_CALENDAR_PREFS,
 * which matches what the feed did before students could choose.
 */

export const CALENDAR_KINDS = ["deadlines", "decisions", "estimatedDecisions", "followUps", "interest", "milestones", "shortlist", "scholarships", "recommendations"] as const;
export type CalendarKind = (typeof CALENDAR_KINDS)[number];

export const CALENDAR_KIND_LABELS: Record<CalendarKind, string> = {
  deadlines: "Application deadlines",
  decisions: "Decision dates",
  estimatedDecisions: "Estimated decision dates (from last year)",
  followUps: "To-dos with a due date",
  interest: "Interviews and visits",
  milestones: "Key dates (FAFSA, tests, milestones)",
  shortlist: "Deadlines for schools not on Portals yet",
  scholarships: "Scholarship deadlines",
  recommendations: "Rec letter deadlines",
};

export const TITLE_STYLES = ["school-first", "type-first"] as const;
export const NAME_STYLES = ["full", "short"] as const;
export const REMINDER_DAYS = [0, 1, 3, 7, 14] as const;
/** -1: no alert. Otherwise minutes before a timed decision. */
export const DECISION_ALERTS = [-1, 0, 15, 60] as const;

export interface CalendarPrefs {
  include: Record<CalendarKind, boolean>;
  /** "Stanford — decision" or "Decision: Stanford". */
  titles: (typeof TITLE_STYLES)[number];
  /** The school's full name or its short one ("UCLA"). */
  names: (typeof NAME_STYLES)[number];
  /** Days before an application deadline to remind; 0 turns the reminder off. */
  deadlineReminderDays: (typeof REMINDER_DAYS)[number];
  /** Minutes before a decision with a release time to alert; -1 turns it off. */
  decisionAlertMinutes: (typeof DECISION_ALERTS)[number];
}

export const DEFAULT_CALENDAR_PREFS: CalendarPrefs = {
  include: Object.fromEntries(CALENDAR_KINDS.map((k) => [k, true])) as Record<CalendarKind, boolean>,
  titles: "school-first",
  names: "full",
  deadlineReminderDays: 3,
  decisionAlertMinutes: 0,
};

const numberOf = <T extends readonly [number, number, ...number[]]>(values: T) =>
  z.union(values.map((v) => z.literal(v)) as unknown as [z.ZodLiteral<T[number]>, z.ZodLiteral<T[number]>]);

/** A partial change: only the fields given move. */
export const CalendarPrefsEdit = z.object({
  include: z.partialRecord(z.enum(CALENDAR_KINDS), z.boolean()).optional(),
  titles: z.enum(TITLE_STYLES).optional(),
  names: z.enum(NAME_STYLES).optional(),
  deadlineReminderDays: numberOf(REMINDER_DAYS).optional(),
  decisionAlertMinutes: numberOf(DECISION_ALERTS).optional(),
}).strict();
export type CalendarPrefsEdit = z.infer<typeof CalendarPrefsEdit>;

/** The stored prefs with every field present; ignores anything stored that is no longer valid. */
export function calendarPrefsOf(stored: unknown): CalendarPrefs {
  const parsed = CalendarPrefsEdit.safeParse(stored ?? {});
  return parsed.success ? applyCalendarPrefs(DEFAULT_CALENDAR_PREFS, parsed.data) : DEFAULT_CALENDAR_PREFS;
}

export function applyCalendarPrefs(current: CalendarPrefs, edit: CalendarPrefsEdit): CalendarPrefs {
  return {
    include: { ...current.include, ...edit.include },
    titles: edit.titles ?? current.titles,
    names: edit.names ?? current.names,
    deadlineReminderDays: edit.deadlineReminderDays ?? current.deadlineReminderDays,
    decisionAlertMinutes: edit.decisionAlertMinutes ?? current.decisionAlertMinutes,
  };
}

/** An event title in the student's chosen style. `what` reads as a phrase ("decision", "application due (ED)"). */
export function eventTitle(prefs: CalendarPrefs, school: string | undefined, what: string): string {
  if (!school) return what;
  if (prefs.titles === "type-first") return `${what.charAt(0).toUpperCase()}${what.slice(1)}: ${school}`;
  return `${school} — ${what}`;
}
