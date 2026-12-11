import cfRankList from "@/public/hub/rank-list.js";

// The weights the hub itself uses (public/hub/rank-list.js), so this page can't drift from the ranking.
const WEIGHTS = cfRankList.FORGE_WEIGHTS;
const LIST_WEIGHTS = cfRankList.WEIGHTS;

const LISTS: { key: keyof typeof WEIGHTS; edition: string; name: string; why: string }[] = [
  { key: "usn", edition: "usn", name: "U.S. News (national universities and liberal arts)", why: "Broad coverage, mostly outcome data, and stable from year to year." },
  { key: "forbes", edition: "forbes", name: "Forbes America’s Top Colleges", why: "Broad coverage, mostly outcome data, and stable from year to year." },
  { key: "niche", edition: "niche", name: "Niche Best Colleges", why: "Broad, but a large share comes from student reviews, so it leans on popularity." },
  { key: "wsj", edition: "wsj", name: "WSJ/College Pulse", why: "Heavy on outcomes, but its salary measure rewards some narrow schools, it swings from year to year and only its top 100 is public." },
  { key: "pr", edition: "pr", name: "Princeton Review Top 50 Best Value (public and private)", why: "A rating of value for cost and aid, not an overall ranking, split by sector and only 50 deep." },
];

export default function ForgeMethodology({ editions }: { editions: Record<string, string> }) {
  return (
    <section className="rk-method" id="forge" aria-labelledby="forge-title">
      <h2 id="forge-title" className="cf-page-title">Forge ranking</h2>
      <p className="rk-method__lede">
        The Forge ranking on <a href="/hub/index.html#rankings">Official rankings</a> is a <strong>weighted average of published
        rankings</strong>. The weights were set from how each list is built, before looking at where any school landed.
        Several of these lists count cost, aid or debt, so unlike the career ranking below, those do enter here.
      </p>
      <div className="rk-tablewrap">
        <table className="rk-sources rk-lists">
          <thead><tr><th>List</th><th>Weight</th><th>Why</th><th>Edition</th></tr></thead>
          <tbody>
            {LISTS.map((l) => <tr key={l.key}><td>{l.name}</td><td>{WEIGHTS[l.key]}</td><td>{l.why}</td><td>{editions[l.edition] ?? ""}</td></tr>)}
          </tbody>
        </table>
      </div>
      <h3 className="rk-method__sub">How the average works</h3>
      <ol className="rk-method__steps">
        <li><strong>Missing lists are left out.</strong> The average uses only the lists a school is on, with their weights.</li>
        <li><strong>One list is not enough.</strong> A school needs total weight of 1.5 or more, such as U.S. News plus Niche, to get a Forge rank.</li>
        <li><strong>Separate lists are put on one scale.</strong> A U.S. News liberal arts rank and a Princeton Review rank are converted to the U.S. News national rank at the same standing. The conversion is fitted from how each list tracks the Niche and Forbes average, since those two rank every kind of school together.</li>
        <li><strong>Ties.</strong> Schools whose averages are within 0.05 of each other share a rank. The tab shows the top 100.</li>
      </ol>
      <h3 className="rk-method__sub">Your Ranked list</h3>
      <p className="rk-method__lede">
        <a href="/hub/index.html#list">Ranked list</a> orders your own schools by a different average: U.S. News, Forbes, WSJ,
        your career ranking (My path, with the majors and weights you picked) and the <a href="#kickstart">Kickstart ranking</a>,
        each at weight {LIST_WEIGHTS.usn}. Niche and the Princeton Review are left out. Career and Kickstart ranks are converted to the
        national scale the same way as a liberal arts rank.
      </p>
    </section>
  );
}
