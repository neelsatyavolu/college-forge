/**
 * The Forge ranking: one list of colleges, 66% career, 15% campus life, 19% U.S. News and Forbes.
 *
 * public/data/forge-ranking.json holds each school's career estimates by major (scripts/forge-ranking/build.py);
 * this file picks each school's best major among the ones that count and turns everything into scores and places.
 * Weights and rules are fixed in docs/forge-ranking/METHODOLOGY.md. Don't change them to move a school.
 */
export const WEIGHTS = { career: 66, campus: 15, published: 19 } as const;
export const CAREER_WEIGHTS = { pay: 20, job: 16, rich: 16, growth: 14 } as const;
/** How much of "getting rich" is top-quarter pay; the rest is the share of students who reached the top 1%. */
const RICH_PAY_SHARE = 0.75;
/** The rank range: this many simulated rankings, and the share of them it covers. Seeded, so a page never flickers. */
const DRAWS = 400;
const RANGE = 0.9;

export type Pillar = keyof typeof CAREER_WEIGHTS;
const PILLARS = Object.keys(CAREER_WEIGHTS) as Pillar[];
const CAREER_TOTAL = PILLARS.reduce((n, k) => n + CAREER_WEIGHTS[k], 0);

export type MajorCell = {
  /** Estimates: pay, work, above, rich, growth (logs and log-odds). */
  v: number[];
  /** Their standard errors. */
  sd: number[];
  /** Median pay 1, 4, 5 and 7 years out; est lists the positions that are estimates. */
  pay: number[];
  est: number[];
  work: number[];
  above: number[];
  workEst: boolean;
  top: number;
  grads: number;
  n: number;
};
export type ForgeSchool = {
  id: number; name: string; city: string; state: string; listed: boolean;
  usn: number | null; lac: number | null; usnAs: number | null; forbes: number | null;
  campus: number | null;
  niche: { campus?: string; dorms?: string; food?: string; url?: string; checked?: string } | null;
  top1: number | null; stay: number; price: number;
  majors: Record<string, MajorCell>;
};
export type ForgeMajor = { key: string; label: string; short: string; cip: string[] };
export type ForgeData = {
  meta: {
    version: string; generated: string; slope: number;
    corr: { payRich: number; payGrowth: number; richGrowth: number };
    majors: ForgeMajor[]; editions: Record<string, string>;
    release: Record<string, { url: string; release: string }>;
    sources: Record<string, string>;
  };
  schools: ForgeSchool[];
};

export type ForgeRow = {
  id: number; name: string; city: string; state: string;
  /** Place among the ranked schools; for a school outside them, the place it would take. */
  rank: number;
  listed: boolean;
  range: [number, number];
  score: number;
  /** The major this school is scored on, or null for all its majors compared with the same majors elsewhere. */
  major: string | null;
  /** True when it offers none of the majors that count, so it is listed after the others. */
  offersNone: boolean;
  /** Places in each part, among the ranked schools. */
  parts: { career: number; campus: number | null; published: number | null };
  pillars: Record<Pillar, number>;
  /** Majors that count here, when set just for this school. */
  ownMajors: string[] | null;
};

const mean = (x: number[]) => x.reduce((a, b) => a + b, 0) / (x.length || 1);
function scale(x: number[]): { m: number; s: number } {
  const m = mean(x);
  return { m, s: Math.sqrt(mean(x.map((v) => (v - m) ** 2))) || 1 };
}
const z = (v: number, t: { m: number; s: number }) => (v - t.m) / t.s;

type Cell = { school: ForgeSchool; major: string; cell: MajorCell };
type Scored = Cell & { pillars: Record<Pillar, number>; career: number; sd: number };

/** Career scores for every school and major in play, on one scale set by the ranked schools. */
function careerScorer(cells: Cell[], schools: ForgeSchool[], corr: ForgeData["meta"]["corr"]) {
  const ref = cells.filter((c) => c.school.listed);
  const base = ref.length ? ref : cells;
  const of = (i: number) => scale(base.map((c) => c.cell.v[i]));
  const [pay, work, above, rich, growth] = [0, 1, 2, 3, 4].map(of);
  const top1 = scale(schools.filter((s) => s.listed && s.top1 != null).map((s) => Math.log(s.top1! + 0.005)));
  const rawJob = (c: MajorCell) => (z(c.v[1], work) + z(c.v[2], above)) / 2;
  const rawRich = (c: Cell) => RICH_PAY_SHARE * z(c.cell.v[3], rich) + (1 - RICH_PAY_SHARE) * z(Math.log(c.school.top1! + 0.005), top1);
  const job = scale(base.map((c) => rawJob(c.cell)));
  const withTop = base.filter((c) => c.school.top1 != null);
  const both = scale(withTop.map(rawRich));
  return (c: Cell): Scored => {
    const has = c.school.top1 != null && withTop.length > 1;
    const p: Record<Pillar, number> = {
      pay: z(c.cell.v[0], pay), job: z(rawJob(c.cell), job),
      rich: has ? z(rawRich(c), both) : z(c.cell.v[3], rich), growth: z(c.cell.v[4], growth),
    };
    const w = (k: Pillar) => CAREER_WEIGHTS[k] / CAREER_TOTAL;
    const e = {
      pay: w("pay") * c.cell.sd[0] / pay.s,
      rich: w("rich") * c.cell.sd[3] / rich.s * (has ? RICH_PAY_SHARE / both.s : 1),
      growth: w("growth") * c.cell.sd[4] / growth.s,
      work: w("job") * c.cell.sd[1] / work.s / 2 / job.s, above: w("job") * c.cell.sd[2] / above.s / 2 / job.s,
    };
    const v = e.pay ** 2 + e.rich ** 2 + e.growth ** 2 + e.work ** 2 + e.above ** 2
      + 2 * (e.pay * e.rich * corr.payRich + e.pay * e.growth * corr.payGrowth + e.rich * e.growth * corr.richGrowth);
    return { ...c, pillars: p, career: PILLARS.reduce((n, k) => n + w(k) * p[k], 0), sd: Math.sqrt(Math.max(v, 0)) };
  };
}

/** A school's standing on the published lists: closer to 0 is better; a list it isn't on is left out. */
function publishedOf(s: ForgeSchool, usn: { m: number; s: number }, forbes: { m: number; s: number }): number | null {
  const parts = [s.usnAs == null ? null : z(-Math.log(s.usnAs), usn), s.forbes == null ? null : z(-Math.log(s.forbes), forbes)].filter((v): v is number => v != null);
  return parts.length ? mean(parts) : null;
}

/** Standard normal draws from a fixed seed (mulberry32, Box-Muller). */
function normals(seed: number): () => number {
  let a = seed;
  const u = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u());
}

type Entry = { total: number; sd: number; group: number; listed: boolean };

/** Each school's 5th to 95th percentile place when every career score moves within its own error at once. */
function rankRanges(entries: Entry[]): [number, number][] {
  const draw = normals(20261226);
  const places = entries.map(() => new Array<number>(DRAWS));
  for (let d = 0; d < DRAWS; d++) {
    const sim = entries.map((e) => e.total + e.sd * draw());
    const order = entries.map((_, i) => i).sort((a, b) => entries[a].group - entries[b].group || sim[b] - sim[a]);
    let ahead = 0;
    for (const i of order) {
      places[i][d] = ahead + 1;
      if (entries[i].listed) ahead++;
    }
  }
  const at = (sorted: number[], q: number) => sorted[Math.min(DRAWS - 1, Math.floor(q * DRAWS))];
  return places.map((p) => { const x = [...p].sort((a, b) => a - b); return [at(x, (1 - RANGE) / 2), at(x, (1 + RANGE) / 2)]; });
}

export type RankOptions = {
  /** Majors that count everywhere. None: all of a school's majors, each against the same major elsewhere. */
  majors?: string[];
  /** Majors that count at one school instead (Scorecard id → keys), for schools where switching is limited. */
  schoolMajors?: Record<string, string[]>;
};

export function rankForge(data: ForgeData, options: RankOptions = {}): ForgeRow[] {
  const known = new Set(data.meta.majors.map((m) => m.key));
  const clean = (k: string[] | undefined) => [...new Set((k ?? []).filter((x) => known.has(x)))];
  const everywhere = clean(options.majors);
  const own = (s: ForgeSchool) => { const k = clean(options.schoolMajors?.[String(s.id)]); return k.length ? k : null; };
  const inPlay = (s: ForgeSchool) => own(s) ?? everywhere;

  // One scale for every major in play anywhere, so a school limited to some majors is compared fairly with the rest.
  const union = [...new Set([...everywhere, ...data.schools.flatMap((s) => own(s) ?? [])])];
  const cells: Cell[] = data.schools.flatMap((school) =>
    union.flatMap((major) => (school.majors[major] ? [{ school, major, cell: school.majors[major] }] : [])));
  const all: Cell[] = data.schools.map((school) => ({ school, major: "all", cell: school.majors.all }));
  const general = careerScorer(all, data.schools, data.meta.corr);
  const real = cells.length ? careerScorer(cells, data.schools, data.meta.corr) : null;

  const picked = data.schools.map((school, i) => {
    const keys = inPlay(school);
    if (!keys.length) return { ...general(all[i]), offersNone: false };
    const options = keys.flatMap((major) => (school.majors[major] && real ? [real({ school, major, cell: school.majors[major] })] : []));
    if (!options.length) return { ...general(all[i]), offersNone: true };
    return { ...options.reduce((a, b) => (b.career > a.career ? b : a)), offersNone: false };
  });

  const listed = picked.filter((p) => p.school.listed);
  const inRace = listed.filter((p) => !p.offersNone);
  const careerScale = scale((inRace.length > 1 ? inRace : listed).map((p) => p.career));
  const logScale = (f: (s: ForgeSchool) => number | null) => scale(listed.map((p) => f(p.school)).filter((v): v is number => v != null).map((v) => -Math.log(v)));
  const usn = logScale((s) => s.usnAs), forbes = logScale((s) => s.forbes);
  const published = new Map(data.schools.map((s) => [s.id, publishedOf(s, usn, forbes)]));
  const pubScale = scale(listed.map((p) => published.get(p.school.id)).filter((v): v is number => v != null));
  const campusScale = scale(listed.map((p) => p.school.campus).filter((v): v is number => v != null));

  const scored = picked.map((p) => {
    const pub = published.get(p.school.id) ?? null;
    const parts = {
      career: z(p.career, careerScale),
      campus: p.school.campus == null ? null : z(p.school.campus, campusScale),
      published: pub == null ? null : z(pub, pubScale),
    };
    const have = (Object.keys(WEIGHTS) as (keyof typeof WEIGHTS)[]).filter((k) => parts[k] != null);
    const w = have.reduce((n, k) => n + WEIGHTS[k], 0);
    return {
      p, parts, total: have.reduce((n, k) => n + WEIGHTS[k] * parts[k]!, 0) / w,
      sd: (WEIGHTS.career / w) * (p.sd / careerScale.s),
    };
  });

  const field = scored.filter((s) => s.p.school.listed);
  const ahead = (a: typeof scored[number], b: typeof scored[number]) =>
    a.p.offersNone !== b.p.offersNone ? !a.p.offersNone : a.total > b.total;
  const placeIn = (pick: (s: typeof scored[number]) => number | null, s: typeof scored[number]) => {
    const v = pick(s);
    return v == null ? null : 1 + field.filter((o) => o !== s && (pick(o) ?? -Infinity) > v).length;
  };
  const totals = field.filter((s) => !s.p.offersNone).map((s) => s.total);
  const hi = Math.max(...totals), lo = Math.min(...totals);

  const ranges = rankRanges(scored.map((s) => ({ total: s.total, sd: s.sd, group: s.p.offersNone ? 1 : 0, listed: s.p.school.listed })));

  return scored.map((s, i) => {
    const others = field.filter((o) => o !== s);
    const rank = 1 + others.filter((o) => ahead(o, s)).length;
    const range: [number, number] = [Math.min(rank, ranges[i][0]), Math.max(rank, ranges[i][1])];
    const { school } = s.p;
    return {
      id: school.id, name: school.name, city: school.city, state: school.state, rank, listed: school.listed, range,
      score: Math.round(Math.min(100, Math.max(0, ((s.total - lo) / (hi - lo || 1)) * 100)) * 10) / 10,
      major: s.p.major === "all" ? null : s.p.major, offersNone: s.p.offersNone,
      parts: { career: placeIn((x) => x.parts.career, s)!, campus: placeIn((x) => x.parts.campus, s), published: placeIn((x) => x.parts.published, s) },
      pillars: Object.fromEntries(PILLARS.map((k) => [k, placeIn((x) => x.p.pillars[k], s)!])) as Record<Pillar, number>,
      ownMajors: own(school),
    };
  }).sort((a, b) => a.rank - b.rank || Number(b.listed) - Number(a.listed) || b.score - a.score);
}
