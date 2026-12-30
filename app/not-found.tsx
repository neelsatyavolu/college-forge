import type { Metadata } from "next";
import { THEME_BOOTSTRAP } from "@/lib/theme-bootstrap";
import { ForgeBrand } from "./brand";
import "./landing.css";
import "./legal.css";

export const metadata: Metadata = { title: "Page not found · College Forge" };

export default function NotFound() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: THEME_BOOTSTRAP }} />
      {/* eslint-disable-next-line @next/next/no-css-tags */}
      <link rel="stylesheet" href="/styles.css" />
      {/* eslint-disable-next-line @next/next/no-css-tags */}
      <link rel="stylesheet" href="/hub/shell.css" />
      <main className="lg-missing">
        <ForgeBrand href="/" label="College Forge home" />
        <h1>There’s no page here</h1>
        <p>The address may have a typo, or the page has moved.</p>
        <div>
          <a className="fg-btn fg-btn--primary" href="/hub/index.html">Open your workspace</a>
          <a className="fg-btn fg-btn--secondary" href="/rankings">Browse the rankings</a>
        </div>
      </main>
    </>
  );
}
