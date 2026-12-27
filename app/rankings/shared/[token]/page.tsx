import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { loadSharedList } from "@/lib/shared-list";
import RankingsPageClient from "../../RankingsPageClient";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "A ranked college list · College Forge",
  description: "A student’s colleges in the order of the Forge ranking.",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

/** A student's ranked list, opened from a link they made on the List tab. */
export default async function SharedListPage({ params }: { params: Promise<{ token: string }> }) {
  const shared = await loadSharedList((await params).token);
  if (!shared) notFound();
  const title = shared.name ? `${shared.name}’s ranked list` : "A ranked college list";
  const rank = new Map(shared.view.rows.map((r) => [r.id, r.rank]));
  return (
    <RankingsPageClient title={title} shared={shared.view}>
      <div className="cf-page">
        <h1 className="cf-page-title">{title}</h1>
        <table className="rk-static">
          <thead><tr><th scope="col">Rank</th><th scope="col">College</th></tr></thead>
          <tbody>{shared.view.mine.map((m) => <tr key={m.appId}><td>{(m.school != null && rank.get(m.school)) || "—"}</td><td>{m.name}</td></tr>)}</tbody>
        </table>
      </div>
    </RankingsPageClient>
  );
}
