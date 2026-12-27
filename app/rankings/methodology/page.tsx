import type { Metadata } from "next";
import checks from "@/docs/forge-ranking/validation.json";
import { FORGE, LISTED_COUNT } from "@/lib/forge-list";
import { CAREER_WEIGHTS, WEIGHTS } from "@/lib/forge-ranking";
import MethodologyClient from "./MethodologyClient";

export const metadata: Metadata = {
  title: "Ranking methodology · College Forge",
  description: "How the Forge college ranking works: what counts and how much, where every figure comes from, how gaps are filled and what it can't tell you.",
};

const ROWS: { n: number; name: string; about: string; sub?: boolean }[] = [
  { n: WEIGHTS.career, name: "Career", about: "Everything below, for the majors you pick." },
  { n: CAREER_WEIGHTS.pay, name: "Pay", about: "Median pay 1, 4, 5 and 7 years after graduating.", sub: true },
  { n: CAREER_WEIGHTS.job, name: "Getting a job", about: "The share working, and the share of them earning more than a typical high school graduate, 1 and 5 years out.", sub: true },
  { n: CAREER_WEIGHTS.rich, name: "Getting rich", about: "What the top quarter earns 7 years out, plus the share of students who reached the top 1%.", sub: true },
  { n: CAREER_WEIGHTS.growth, name: "Pay growth", about: "Pay 7 years out against graduates elsewhere who started at the same pay.", sub: true },
  { n: WEIGHTS.campus, name: "Campus life", about: "Niche grades: campus counts most, then dorms and food." },
  { n: WEIGHTS.published, name: "U.S. News + Forbes", about: "Half each. Going from #10 to #5 counts as much as #100 to #50." },
];
const pct = (n: number) => `${Math.round(100 * n)}%`;

export default function MethodologyPage() {
  const { release, editions, sources, generated } = FORGE.meta;
  const hidden = checks.withheld_majors;
  const noGrades = FORGE.schools.filter((s) => s.listed && !s.niche).length;
  return (
    <MethodologyClient>
      <div className="cf-page">
        <header className="cf-page-header"><div>
          <h1 className="cf-page-title">How the ranking works</h1>
          <p className="cf-page-lede">One ranking of {LISTED_COUNT} colleges, mostly about where they lead. It isn’t an estimate of your chance of getting in, and cost never counts.</p>
        </div></header>
        <article className="rk-method">
          <h2 style={{ marginTop: 0 }}>What counts</h2>
          <dl className="rk-weights">
            {ROWS.map((r) => <div key={r.name} className={r.sub ? "is-sub" : undefined}><dt>{r.name}</dt><dd className="rk-weights__n" style={{ margin: 0 }}>{r.n}%</dd><dd className="rk-weights__about">{r.about}</dd></div>)}
          </dl>
          <p>The weights are a choice about what matters, written down before any college was scored. We don’t change them because a college’s place looks wrong. No reputation, selectivity or published rank enters the career part.</p>

          <h2>Which colleges</h2>
          <p>U.S. News national universities ranked 100 or better, Forbes colleges ranked 150 or better, and Bentley, which we added. If you applied somewhere else, it is scored the same way when we have its data and shown with the place it would take.</p>

          <h2>Your majors</h2>
          <p>Pick the majors you’d be happy in and each college is scored on the one where its graduates do best. With none picked, each of a college’s majors is scored against the same major elsewhere and the scores are averaged by graduates, so offering engineering is no advantage by itself. Pick majors for a sharper answer: a college that teaches one field can land further from the middle than a broad one.</p>
          <p>Switching majors is easy at some colleges and nearly impossible at others. Once you’ve picked majors, you can set different ones for a single college, so it’s only scored on what you could really study there. A college with none of your majors is listed after the ones that have them.</p>

          <h2>When a figure is missing</h2>
          <p>The government withholds a figure when too few graduates are behind it, which mostly hits small colleges. We estimate it from everything else the college publishes: the same major in other years, related majors and its overall pay. We never score a gap as low. Estimates are marked with an asterisk and widen the college’s likely range.</p>
          <p>To test this, we hid {hidden.figures.toLocaleString("en-US")} published figures and estimated them. The typical error was about {pct(hidden.error_model)}, against {pct(hidden.error_school_average)} using the college’s average and {pct(hidden.error_national_figure)} using the major’s national figure. The true figure fell inside our 90% range {pct(hidden.within_90pct_range)} of the time.</p>
          <p>{noGrades} of the {LISTED_COUNT} colleges have no Niche grades in our data yet. We estimate their campus score from how campus grades track the other two parts, so the 66/15/19 split holds for every college, and widen their range.</p>

          <h2>Likely range</h2>
          <p>Open a college to see the places it could land in once the error in its career estimates counts. When two colleges’ ranges overlap a lot, treat them as tied. The range covers that error only, for the major the college is scored on. It doesn’t cover the choice of weights or of major, and it hasn’t been tested against real outcomes.</p>

          <h2>Where the numbers come from</h2>
          <ul>
            <li><a href={sources.scorecard}>College Scorecard</a>, U.S. Department of Education: pay and jobs by major (released {release["Field-of-Study"].release}) and by college ({release.Institution.release}). Pay is in 2024 dollars, measured in 2022-23.</li>
            <li><a href={sources.top1}>Opportunity Insights</a>: the share of students who reached the top 1%.</li>
            <li><a href={sources.prices}>Bureau of Economic Analysis</a>: local prices. We take out half the difference, for graduates who stay in the state.</li>
            <li><a href={sources.niche}>Niche</a>: campus, dorm and food grades.</li>
            <li>U.S. News ({editions.usn}) and Forbes ({editions.forbes}): published ranks.</li>
            <li><a href="https://lehd.ces.census.gov/data/pseo_experimental.html">Census PSEO</a>: used to check the estimates and to set how far a college’s top earners pull ahead. It covers too few colleges to score one directly.</li>
          </ul>

          <h2>What it can’t tell you</h2>
          <ul>
            <li>Federal pay data covers graduates who had federal grants or loans. At some wealthy colleges that’s a minority, and international students aren’t in it.</li>
            <li>Pay is measured up to 7 years out. Medicine and law pay off later.</li>
            <li>The top 1% figures describe people born in 1980 to 1982, so they count for a quarter of “getting rich” and no more.</li>
            <li>Graduates earning more doesn’t prove the college caused it.</li>
            <li>Colleges’ own job placement rates aren’t used. A third publish nothing usable, and nearly all the rest claim 93% or more.</li>
          </ul>
          <p>Last built {generated}. <a href="https://github.com/neelsatyavolu/college-forge/blob/main/docs/forge-ranking/METHODOLOGY.md">Full technical write-up and code</a></p>
        </article>
      </div>
    </MethodologyClient>
  );
}
