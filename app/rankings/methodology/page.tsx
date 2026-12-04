import type { Metadata } from "next";
import career from "@/public/data/career-ranking.json";
import official from "@/public/data/official-rankings.json";
import MethodologyClient from "./MethodologyClient";

export const metadata: Metadata = {
  title: "Ranking methodology · College Forge",
  description: "How the Forge ranking and the College Forge career ranking are computed: inputs, weights, sources and limits.",
};

export default function MethodologyPage() {
  return <MethodologyClient count={career.schools.length} generated={career.meta.generated} editions={official.editions} />;
}
