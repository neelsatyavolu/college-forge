import { z } from "zod";
import { DEFAULT_WEIGHTS, PILLARS, createRanker, type CareerData, type Pillar, type Student, type Weights } from "./career-ranking";

/**
 * The student's ranking settings, saved on their workspace so the website, the iOS app and agents all rank the
 * same way: the majors that count (targets) and the majors that count at one school instead (schoolMajors).
 * Without targets the profile's intended majors count; an empty list means no major in particular.
 * weights, flags and listWeights belong to the career ranking released iPhone apps still show.
 */

export type CareerFlags = { col: boolean; va: boolean; stretch: boolean };
/** How much each ranking counts in the Ranked list's average (0 leaves it out). Only the ratio matters. */
export type ListWeights = { usn: number; forbes: number; career: number };
export type CareerSettings = { targets?: string[]; weights?: Weights; flags?: CareerFlags; listWeights?: ListWeights; schoolMajors?: Record<string, string[]> };

export const CAREER_DEFAULT_FLAGS: CareerFlags = { col: true, va: false, stretch: false };

export const careerWeightsSchema = z.object(Object.fromEntries(PILLARS.map((k) => [k, z.number().min(0).max(100)])) as Record<Pillar, z.ZodNumber>)
  .refine((w) => PILLARS.some((k) => w[k] > 0));
const listWeight = z.number().min(0).max(100);
export const listWeightsSchema = z.object({ usn: listWeight, forbes: listWeight, career: listWeight }).strict()
  .refine((w) => w.usn + w.forbes + w.career > 0, "At least one weight must be above 0.");
export const LIST_DEFAULT_WEIGHTS: ListWeights = { usn: 50, forbes: 50, career: 50 };
export const careerFlagsSchema = z.object({ col: z.boolean(), va: z.boolean(), stretch: z.boolean() });
export const careerTargetsSchema = z.array(z.string().max(40)).max(40);

/** Scorecard id → the majors that count there. In a save, an empty list clears that school's. */
export const schoolMajorsSchema = z.record(z.string().regex(/^\d{1,8}$/), careerTargetsSchema).refine((m) => Object.keys(m).length <= 200);

export const careerSettingsSchema = z.object({
  targets: careerTargetsSchema.optional(),
  weights: careerWeightsSchema.optional(),
  flags: careerFlagsSchema.optional(),
  listWeights: listWeightsSchema.optional(),
  schoolMajors: schoolMajorsSchema.optional(),
}).strict();

/** Saved settings read back from a workspace, dropping anything that no longer fits. */
export function readCareerSettings(raw: unknown): CareerSettings | null {
  const parsed = careerSettingsSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/** Saved settings with a change applied: school majors merge school by school, everything else is replaced. */
export function mergeSettings(saved: CareerSettings | null, change: CareerSettings): CareerSettings {
  const { schoolMajors, ...rest } = { ...(saved ?? {}), ...change };
  const merged = Object.fromEntries(Object.entries({ ...(saved?.schoolMajors ?? {}), ...(schoolMajors ?? {}) }).filter(([, k]) => k.length));
  return { ...rest, ...(Object.keys(merged).length && { schoolMajors: merged }) };
}

/** The Ranked list weights saved on a workspace's careerSettings, or equal ones. */
export function readListWeights(raw: unknown): ListWeights {
  return readCareerSettings(raw)?.listWeights ?? { ...LIST_DEFAULT_WEIGHTS };
}

/** The target majors: picked ones that still exist, else the intended majors, else every major. */
export function resolveTargets(all: string[], picked: string[] | undefined, intended: string[]): string[] {
  const keep = (list: string[]) => list.filter((k) => all.includes(k));
  const fromPicked = keep(picked ?? []);
  if (fromPicked.length) return fromPicked;
  const fromIntended = keep(intended);
  return fromIntended.length ? fromIntended : all;
}

export type PathInputs = { intended: string[]; schools: { id: number; major: string[] }[]; settings: CareerSettings | null };

/**
 * Each school's My path rank on the full list (every school ranked, not just the student's own), as a number:
 * a tie "T-12" is 12. The List tab averages this rank with the published ones.
 */
export function pathRanks(data: CareerData, me: PathInputs): { id: number; rank: number }[] {
  const ranker = createRanker(data);
  const all = data.meta.majors.filter((m) => m.target).map((m) => m.key);
  const targets = resolveTargets(all, me.settings?.targets, me.intended);
  const student: Student = {
    targets,
    direct: Object.fromEntries(
      me.schools.map((s) => [s.id, s.major.filter((k) => targets.includes(k))] as const).filter(([, k]) => k.length > 0),
    ),
  };
  const st = { track: "path", ...(me.settings?.flags ?? CAREER_DEFAULT_FLAGS), w: me.settings?.weights ?? { ...DEFAULT_WEIGHTS } };
  return ranker.rank(st, student).map((r) => ({ id: r.s.id, rank: Number(String(r.rk).replace(/^T-/, "")) }));
}
