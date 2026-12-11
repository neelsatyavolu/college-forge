import { KICK_LABELS, type KickMeasure } from "@/lib/kickstart-ranking";

const WEIGHTS: [KickMeasure, string][] = [["quality", "37½"], ["outcome", "18¾"], ["internship", "25"], ["launch", "18¾"], ["coop", "Shown only"], ["funding", "Shown only"]];

export default function KickstartMethodology() {
  return (
    <section className="rk-method" id="kickstart" aria-labelledby="kickstart-title">
      <h2 id="kickstart-title" className="cf-page-title">Kickstart ranking</h2>
      <p className="rk-method__lede">
        The Kickstart tab on <a href="/rankings?view=kickstart">Career rankings</a> measures how well a college gets students
        into internships and a good first job or grad school. Job quality counts most, measured against graduates of the
        same major at other colleges, so a college isn’t rewarded just for having many engineering or business majors.
        Admit rate, reputation, research and spending don’t count. It ranks every U.S. News top 100 national university and top 50 liberal arts
        college (ties included) on one list. The weights below were fixed before any college was scored.
      </p>
      <div className="rk-tablewrap">
        <table className="rk-sources rk-lists">
          <thead><tr><th>Measure</th><th>Weight</th><th>What it is</th></tr></thead>
          <tbody>
            {WEIGHTS.map(([k, w]) => <tr key={k}><td>{KICK_LABELS[k][0]}</td><td>{w}</td><td>{KICK_LABELS[k][1]}</td></tr>)}
          </tbody>
        </table>
      </div>
      <h3 className="rk-method__sub">Rules</h3>
      <ol className="rk-method__steps">
        <li><strong>Job quality, major by major.</strong> For each bachelor’s major a college offers, its graduates’ median earnings 1 and 4 years out are compared with the median for that major across every U.S. college that reports it. The ratios are averaged over the college’s majors, weighted by graduates, so a college full of engineers doesn’t beat one full of English majors just for that. Earnings here stand in for how good the job is, not for getting rich: it is the only national, comparable record of first jobs.</li>
        <li><strong>Enough colleges or none.</strong> A measure from colleges’ own reports counts only if at least 70% of the colleges that publish an outcomes report have it (the two federal measures cover nearly every college). Otherwise its weight is spread over the others. Internship rates are below that bar for now, so the score is currently job quality 50%, career outcomes 25% and working or in school 25%.</li>
        <li><strong>Programs are shown, not scored.</strong> Each college’s co-op and funded-internship programs are listed with their sources, but they don’t count: the available levels are too coarse to rank on (one required internship in one major looks the same as a university-wide co-op), and programs are inputs to the outcomes that are scored.</li>
        <li><strong>Recent and comparable.</strong> An outcome rate counts in full for the class of 2023 or later, measured 1 to 12 months after graduating, with at least half the class reporting.</li>
        <li><strong>Missing reporters.</strong> An outcome rate is pulled toward the average in proportion to the share of the class that didn’t report, so 95% from half the class counts less than 95% from everyone.</li>
        <li><strong>Partial figures.</strong> A published rate that misses a rule (no reporting rate given, measured at graduation, an older class) still counts, but is pulled twice as hard toward the average, with an unstated reporting rate taken as 50%. A rate of plans at graduation isn’t used at all, because many graduates are still searching then; those colleges are estimated.</li>
        <li><strong>Every college is ranked.</strong> When a college publishes no usable figure for a measure, it is estimated from the colleges that do. A line fitted on the federal working-or-in-school rate is used only if it predicts held-out colleges better than the plain average; otherwise the average is used. Estimates are marked and widen the rank range.</li>
        <li><strong>Official sources.</strong> Every figure comes from the college’s own site or a report it links to, and the page links to it. Figures found with AI search are kept only with that link and the exact quoted text, and the quote must show the number.</li>
        <li><strong>Schools inside a college.</strong> Where a college reports results by school (engineering, business), those schools get their own rank on the same scale. They don’t change any college’s score.</li>
        <li><strong>Uncertainty.</strong> The small range under each rank is where the college lands in 80% of 2,000 redraws that allow for how many graduates reported and for the error in any estimate.</li>
      </ol>
      <p className="rk-method__lede">
        Colleges define “outcome” a little differently (some count graduates not seeking work, some don’t), so small gaps
        between colleges mean little. Like the career ranking, this describes recent graduates. It doesn’t estimate what a
        college causes or predict how any one student will do.
      </p>
    </section>
  );
}
