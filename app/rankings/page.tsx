import type { Metadata } from "next";
import { LISTED_COUNT, majorLabel, rankFor } from "@/lib/forge-list";
import RankingsPageClient from "./RankingsPageClient";

export const metadata: Metadata = {
  title: "College rankings · College Forge",
  description: `${LISTED_COUNT} colleges ranked on where they lead: pay, jobs, growth and getting rich in the majors you pick, plus campus life and the U.S. News and Forbes ranks.`,
};

/** The ranking is in the page itself, so it reads without JavaScript; the live list takes over once loaded. */
export default function RankingsPage() {
  const rows = rankFor({ majors: [], schoolMajors: {} }).filter((r) => r.listed);
  return (
    <RankingsPageClient>
      <div className="cf-page">
        <header className="cf-page-header"><div>
          <h1 className="cf-page-title">College rankings</h1>
          <p className="cf-page-lede">{LISTED_COUNT} colleges ranked on where they lead: 66% career, 15% campus life, 19% U.S. News and Forbes. <a href="/rankings/methodology">How it works</a></p>
        </div></header>
        <table className="rk-static">
          <thead><tr><th scope="col">Rank</th><th scope="col">College</th><th scope="col" className="rk-num">Score</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.id}><td>{r.rank}</td><td>{r.name.replace("--", ", ")}{r.major ? ` (${majorLabel(r.major)})` : ""}</td><td className="rk-num">{r.score.toFixed(1)}</td></tr>)}</tbody>
        </table>
      </div>
    </RankingsPageClient>
  );
}
