/**
 * When a school releases a decision: the day, and when it is known the clock time in the school's own time
 * zone ("7:00 pm ET" stays America/New_York, so a Pacific student's calendar shows 4:00 pm). Stored on the
 * application as `decisionRelease`, keyed to the date it belongs to: once the decision date moves (the student
 * edits it, or a portal check posts a different one), a time saved for the old date no longer applies.
 */

export interface DecisionRelease {
  /** yyyy-mm-dd the time below belongs to. */
  date: string;
  /** HH:MM, 24-hour, in `tz`. Absent: an all-day decision. */
  time?: string;
  /** IANA zone, e.g. America/New_York. Present whenever `time` is. */
  tz?: string;
  /** Projected from past cycles' release dates rather than announced for this cycle. */
  projected?: boolean;
  /** https page the date came from. */
  source?: string;
  /** When it was saved (ms). */
  at: number;
}

import { canonicalZone } from "./check-schedule";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export interface ReleaseInput {
  date: string;
  time?: string;
  tz?: string;
  projected?: boolean;
  source?: string;
}

/** Validates a release; throws with a student-facing message. A time needs a zone. */
export function makeRelease(input: ReleaseInput, now = Date.now()): DecisionRelease {
  if (!DAY.test(input.date)) throw new Error("Decision date must be yyyy-mm-dd.");
  const time = input.time?.trim() || "";
  const rawTz = input.tz?.trim() || "";
  const tz = rawTz ? canonicalZone(rawTz) : "";
  if (time && !TIME.test(time)) throw new Error("Decision time must be HH:MM, 24-hour.");
  if (time && !rawTz) throw new Error("Decision time needs the time zone it is in (e.g. America/New_York).");
  if (tz === null) throw new Error(`Unknown time zone "${rawTz.slice(0, 64)}". Use an IANA name like America/New_York.`);
  const source = input.source?.trim() || "";
  if (source && !/^https:\/\/[^\s]+$/.test(source)) throw new Error("The source must be an https link.");
  return {
    date: input.date,
    ...(time ? { time, tz } : {}),
    ...(input.projected ? { projected: true } : {}),
    ...(source ? { source: source.slice(0, 500) } : {}),
    at: now,
  };
}

/** The UTC instant of `time` on `date` in `tz`, as an ICS UTC stamp (yyyymmddThhmmssZ). */
export function zonedToUtcStamp(date: string, time: string, tz: string): string {
  const [y, mo, d] = date.split("-").map(Number);
  const [h, mi] = time.split(":").map(Number);
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  // The zone's offset at the guess, then once more at the corrected instant (DST edges).
  const offsetAt = (ms: number) => {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
        .formatToParts(new Date(ms))
        .map((p) => [p.type, p.value]),
    );
    const asUtc = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second));
    return asUtc - ms;
  };
  const first = guess - offsetAt(guess);
  const instant = guess - offsetAt(first);
  return new Date(instant).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

/** The release saved for this decision date, if any. */
export function releaseFor(release: DecisionRelease | undefined, date: string): DecisionRelease | undefined {
  return release && release.date === date ? release : undefined;
}
