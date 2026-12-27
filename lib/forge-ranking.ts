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
  /** Graduates it brings to the all-majors average: a program that counts toward several majors is split between them. */
  share: number;
  /** Estimates and errors with those joint programs split, for the all-majors average; absent when it has none. */
  split?: { v: number[]; sd: number[] };
};
export type ForgeSchool = {
  id: number; name: string; city: string; state: string; listed: boolean;
  usn: number | null; lac: number | null; usnAs: number | null; forbes: number | null;
  campus: number | null;
  niche: { campus?: string; dorms?: string; food?: string; url?: string; checked?: string } | null;
  top1: number | null; stay: number; price: number;
  /** How closely the errors of its majors move together, 0 to 1, by measure. */
  together: { pay: number; work: number; above: number };
  majors: Record<string, MajorCell>;
};
export type ForgeMajor = { key: string; label: string; short: string; cip: string[] };
export type ForgeData = {
  meta: {
    version: string; generated: string; slope: number;
    corr: { payRich: number; payGrowth: number; richGrowth: number };
    /** Colleges (all, not just ranked) whose general computing degree, CIP 11.01, is information science or IT. */
    infoColleges: number[];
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
  /** The other majors that count and it offers, with the career place each would give it. Best first. */
  also: { major: string; career: number }[];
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
/** Each measure's error on the career scale. */
type Errors = { pay: number; rich: number; growth: number; work: number; above: number };
type Scored = Cell & { pillars: Record<Pillar, number>; career: number; sd: number; e: Errors };

/** How the pay-based errors of two majors (or one with itself) multiply out: they come from the same pay estimates. */
const payErrors = (a: Errors, b: Errors, corr: ForgeData["meta"]["corr"]) => a.pay * b.pay + a.rich * b.rich + a.growth * b.growth
  + (a.pay * b.rich + a.rich * b.pay) * corr.payRich + (a.pay * b.growth + a.growth * b.pay) * corr.payGrowth + (a.rich * b.growth + a.growth * b.rich) * corr.richGrowth;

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
    const v = payErrors(e, e, corr) + e.work ** 2 + e.above ** 2;
    return { ...c, pillars: p, career: PILLARS.reduce((n, k) => n + w(k) * p[k], 0), sd: Math.sqrt(Math.max(v, 0)), e };
  };
}

/** A major needs this many ranked schools for a school's place in it to mean anything. */
const MIN_FIELD = 20;

/**
 * Career scores with no major picked: each of a school's majors against the same major at the ranked schools, on that
 * major's own scale, averaged by graduates. It answers "how does a typical graduate here stand among graduates of
 * the same major elsewhere", so majors where pay varies a lot between schools count no more than the rest.
 */
function acrossMajors(schools: ForgeSchool[], majors: string[], corr: ForgeData["meta"]["corr"]): Scored[] {
  const byMajor = new Map(majors.flatMap((major) => {
    const cells: Cell[] = schools.flatMap((school) => { const c = school.majors[major]; return c ? [{ school, major, cell: { ...c, ...c.split } }] : []; });
    if (cells.filter((c) => c.school.listed).length < MIN_FIELD) return [];
    const score = careerScorer(cells, schools, corr);
    return [[major, new Map(cells.map((c) => [c.school.id, score(c)]))] as const];
  }));
  const whole = schools.map((school): Cell => ({ school, major: "all", cell: school.majors.all }));
  const general = whole.map(careerScorer(whole, schools, corr));
  return general.map((g) => {
    const own = [...byMajor.values()].flatMap((m) => m.get(g.school.id) ?? []);
    if (!own.length) return g;
    const total = own.reduce((n, o) => n + o.cell.share, 0);
    const avg = (f: (o: Scored) => number) => own.reduce((n, o) => n + o.cell.share * f(o), 0) / total;
    const { together } = g.school;
    const v = avg((a) => avg((b) => {
      const k = a === b ? { pay: 1, work: 1, above: 1 } : together;
      return k.pay * payErrors(a.e, b.e, corr) + k.work * a.e.work * b.e.work + k.above * a.e.above * b.e.above;
    }));
    return { ...g, sd: Math.sqrt(Math.max(v, 0)), career: avg((o) => o.career), pillars: Object.fromEntries(PILLARS.map((k) => [k, avg((o) => o.pillars[k])])) as Record<Pillar, number> };
  });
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

/**
 * A part some schools have no data for, estimated from how it tracks the parts they do have (least squares over the
 * ranked schools with data), so the weights hold for everyone and a gap is neither a penalty nor a bonus.
 */
function filler(rows: { x: number[]; y: number }[]): (x: number[]) => { value: number; sd: number } {
  const k = rows[0]?.x.length ?? 0;
  if (rows.length < k + 3) return () => ({ value: 0, sd: 1 });
  const X = rows.map((r) => [1, ...r.x]);
  const A = Array.from({ length: k + 1 }, (_, i) => [...Array.from({ length: k + 1 }, (_, j) => X.reduce((n, r) => n + r[i] * r[j], 0) + (i === j ? 1e-6 : 0)), X.reduce((n, r, m) => n + r[i] * rows[m].y, 0)]);
  for (let i = 0; i <= k; i++) for (let j = 0; j <= k; j++) {
    if (j === i) continue;
    const f = A[j][i] / A[i][i];
    for (let c = i; c <= k + 1; c++) A[j][c] -= f * A[i][c];
  }
  const b = A.map((r, i) => r[k + 1] / r[i]);
  const at = (x: number[]) => b[0] + x.reduce((n, v, i) => n + v * b[i + 1], 0);
  // The spread around the line, plus the line's own uncertainty at a typical point.
  const sd = Math.sqrt((rows.reduce((n, r) => n + (r.y - at(r.x)) ** 2, 0) / (rows.length - k - 1)) * (1 + (k + 1) / rows.length));
  return (x) => ({ value: at(x), sd });
}

/** One simulated total for a school, given a source of standard normal draws. */
type Entry = { draw: (n: () => number) => number; group: number; listed: boolean };

/** Each school's 5th to 95th percentile place when every estimate moves within its own error at once. */
function rankRanges(entries: Entry[]): [number, number][] {
  const normal = normals(20261226);
  const places = entries.map(() => new Array<number>(DRAWS));
  for (let d = 0; d < DRAWS; d++) {
    const sim = entries.map((e) => e.draw(normal));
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
  /** Majors that count at one school instead (Scorecard id → keys), where switching is limited. Needs majors. */
  schoolMajors?: Record<string, string[]>;
};

export function rankForge(data: ForgeData, options: RankOptions = {}): ForgeRow[] {
  const known = new Set(data.meta.majors.map((m) => m.key));
  const clean = (k: string[] | undefined) => [...new Set((k ?? []).filter((x) => known.has(x)))];
  const everywhere = clean(options.majors);
  // With no majors picked every school is measured against the same majors elsewhere; one school's picks would put it
  // on the other yardstick, so they wait until majors are picked.
  const own = (s: ForgeSchool) => { if (!everywhere.length) return null; const k = clean(options.schoolMajors?.[String(s.id)]); return k.length ? k : null; };
  const inPlay = (s: ForgeSchool) => own(s) ?? everywhere;

  // One scale for every major in play anywhere, so a school limited to some majors is compared fairly with the rest.
  const union = [...new Set([...everywhere, ...data.schools.flatMap((s) => own(s) ?? [])])];
  const cells: Cell[] = data.schools.flatMap((school) =>
    union.flatMap((major) => (school.majors[major] ? [{ school, major, cell: school.majors[major] }] : [])));
  const general = acrossMajors(data.schools, [...known], data.meta.corr);
  const real = cells.length ? careerScorer(cells, data.schools, data.meta.corr) : null;

  const picked = data.schools.map((school, i) => {
    const keys = inPlay(school);
    if (!keys.length) return { ...general[i], offersNone: false, others: [] as Scored[] };
    const options = keys.flatMap((major) => (school.majors[major] && real ? [real({ school, major, cell: school.majors[major] })] : []));
    if (!options.length) return { ...general[i], offersNone: true, others: [] as Scored[] };
    const [best, ...others] = [...options].sort((a, b) => b.career - a.career);
    return { ...best, offersNone: false, others };
  });

  const listed = picked.filter((p) => p.school.listed);
  const inRace = listed.filter((p) => !p.offersNone);
  const careerScale = scale((inRace.length > 1 ? inRace : listed).map((p) => p.career));
  const logScale = (f: (s: ForgeSchool) => number | null) => scale(listed.map((p) => f(p.school)).filter((v): v is number => v != null).map((v) => -Math.log(v)));
  const usn = logScale((s) => s.usnAs), forbes = logScale((s) => s.forbes);
  const published = new Map(data.schools.map((s) => [s.id, publishedOf(s, usn, forbes)]));
  const pubScale = scale(listed.map((p) => published.get(p.school.id)).filter((v): v is number => v != null));
  const campusScale = scale(listed.map((p) => p.school.campus).filter((v): v is number => v != null));

  const zCareer = (p: typeof picked[number]) => z(p.career, careerScale);
  const zPub = (s: ForgeSchool) => { const v = published.get(s.id); return v == null ? null : z(v, pubScale); };
  // Fitted on schools with a major that counts: the others' career scores are on another yardstick.
  const fitted = inRace.length > 1 ? inRace : listed;
  const fillPub = filler(fitted.flatMap((p) => { const y = zPub(p.school); return y == null ? [] : [{ x: [zCareer(p)], y }]; }));
  const fillCampus = filler(fitted.flatMap((p) => { const v = zPub(p.school); return v == null || p.school.campus == null ? [] : [{ x: [zCareer(p), v], y: z(p.school.campus, campusScale) }]; }));

  const scored = picked.map((p) => {
    const pub = published.get(p.school.id) ?? null;
    const parts = {
      career: zCareer(p),
      campus: p.school.campus == null ? null : z(p.school.campus, campusScale),
      published: pub == null ? null : z(pub, pubScale),
    };
    // An estimated part moves with the career score it is estimated from, so all three are drawn together.
    const totalWith = (n: () => number) => {
      const career = parts.career + (p.sd / careerScale.s) * n();
      const guess = (f: { value: number; sd: number }) => f.value + f.sd * n();
      const pub = parts.published ?? guess(fillPub([career]));
      const campus = parts.campus ?? guess(fillCampus([career, pub]));
      return (WEIGHTS.career * career + WEIGHTS.campus * campus + WEIGHTS.published * pub) / 100;
    };
    return { p, parts, total: totalWith(() => 0), draw: totalWith };
  });

  const field = scored.filter((s) => s.p.school.listed);
  const ahead = (a: typeof scored[number], b: typeof scored[number]) =>
    a.p.offersNone !== b.p.offersNone ? !a.p.offersNone : a.total > b.total;
  const placeIn = (pick: (s: typeof scored[number]) => number | null, s: typeof scored[number]) => {
    const v = pick(s);
    return v == null ? null : 1 + field.filter((o) => o !== s && (pick(o) ?? -Infinity) > v).length;
  };
  // Career places compare schools on one yardstick; those with none of the majors come after all the others.
  const eligible = field.filter((s) => !s.p.offersNone).length;
  const careerPlace = (pick: (s: typeof scored[number]) => number, s: typeof scored[number]) =>
    1 + (s.p.offersNone ? eligible : 0) + field.filter((o) => o !== s && o.p.offersNone === s.p.offersNone && pick(o) > pick(s)).length;
  const totals = field.filter((s) => !s.p.offersNone).map((s) => s.total);
  const hi = Math.max(...totals), lo = Math.min(...totals);

  const ranges = rankRanges(scored.map((s) => ({ draw: s.draw, group: s.p.offersNone ? 1 : 0, listed: s.p.school.listed })));

  return scored.map((s, i) => {
    const others = field.filter((o) => o !== s);
    const rank = 1 + others.filter((o) => ahead(o, s)).length;
    const range: [number, number] = [Math.min(rank, ranges[i][0]), Math.max(rank, ranges[i][1])];
    const { school } = s.p;
    return {
      id: school.id, name: school.name, city: school.city, state: school.state, rank, listed: school.listed, range,
      score: Math.round(Math.min(100, Math.max(0, ((s.total - lo) / (hi - lo || 1)) * 100)) * 10) / 10,
      major: s.p.major === "all" ? null : s.p.major, offersNone: s.p.offersNone,
      also: s.p.others.map((o) => ({ major: o.major, career: 1 + field.filter((f) => f !== s && !f.p.offersNone && f.p.career > o.career).length })),
      parts: { career: careerPlace((x) => x.parts.career, s), campus: placeIn((x) => x.parts.campus, s), published: placeIn((x) => x.parts.published, s) },
      pillars: Object.fromEntries(PILLARS.map((k) => [k, careerPlace((x) => x.p.pillars[k], s)])) as Record<Pillar, number>,
      ownMajors: own(school),
    };
  }).sort((a, b) => a.rank - b.rank || Number(b.listed) - Number(a.listed) || b.score - a.score);
}
