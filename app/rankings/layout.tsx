import type { ReactNode } from "react";
import type { Metadata } from "next";
import Script from "next/script";
import { THEME_BOOTSTRAP } from "@/lib/theme-bootstrap";

export const metadata: Metadata = {
  title: "College rankings · College Forge",
  description: "Colleges ranked on where they lead in the majors you pick: pay, jobs, growth and getting rich, plus campus life. Cost never counts.",
  openGraph: {
    title: "College rankings · College Forge",
    description: "Colleges ranked on where they lead in the majors you pick. Cost never counts.",
  },
};

export default function RankingsLayout({ children }: { children: ReactNode }) {
  // Shares the hub's stylesheets (the hub is static and bypasses this layout).
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: THEME_BOOTSTRAP }} />
      <meta name="darkreader-lock" />
      {/* eslint-disable-next-line @next/next/no-css-tags */}
      <link rel="stylesheet" href="/styles.css" />
      {/* eslint-disable-next-line @next/next/no-css-tags */}
      <link rel="stylesheet" href="/hub/shell.css" />
      <link rel="stylesheet" href="/hub/workspace.css" />
      <link rel="stylesheet" href="/hub/applications.css" />
      <link rel="stylesheet" href="/hub/forge-list.css" />
      <Script src="/hub/smooth.js" strategy="afterInteractive" />
      {children}
    </>
  );
}
