import type { ReactNode } from "react";
import { THEME_BOOTSTRAP } from "@/lib/theme-bootstrap";
import "./landing.css";
import "./legal.css";

const HUB = "/hub/index.html";

export type DocSection = { id: string; title: string; body: ReactNode };

/** The privacy and support pages: the landing page's nav and footer around a run of titled sections. */
export function LegalPage({ title, lede, sections }: { title: string; lede: ReactNode; sections: DocSection[] }) {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: THEME_BOOTSTRAP }} />
      <meta name="darkreader-lock" />
      {/* eslint-disable-next-line @next/next/no-css-tags */}
      <link rel="stylesheet" href="/styles.css" />
      {/* eslint-disable-next-line @next/next/no-css-tags */}
      <link rel="stylesheet" href="/hub/workspace.css" />
      <link rel="stylesheet" href="/hub/quad.css" />

      <div className="lp">
        <header className="lp-nav">
          <a href="/" className="cf-brand"><span aria-hidden="true">✱</span>College Forge</a>
          <nav aria-label="Main">
            <a href="/rankings" className="lp-nav__rankings">Rankings</a>
            <a href={HUB} className="lp-nav__cta">Open <span className="lp-nav__your">your </span>workspace</a>
          </nav>
        </header>

        <main>
          <section className="lg-head" aria-labelledby="lg-title">
            <h1 id="lg-title">{title}</h1>
            <div className="lg-lede">{lede}</div>
          </section>

          <section className="lg-body" aria-label={title}>
            <nav className="lg-toc" aria-label="On this page">
              <ol>
                {sections.map((s) => (
                  <li key={s.id}><a href={`#${s.id}`}>{s.title}</a></li>
                ))}
              </ol>
            </nav>
            <div className="lg-sections">
              {sections.map((s) => (
                <section key={s.id} id={s.id} className="lg-section" aria-labelledby={`${s.id}-h`}>
                  <h2 id={`${s.id}-h`}>{s.title}</h2>
                  <div className="lg-prose">{s.body}</div>
                </section>
              ))}
            </div>
          </section>
        </main>

        <footer className="lp-foot">
          <span>College Forge. Room to find your own path.</span>
          <nav aria-label="Footer">
            <a href="/rankings">Rankings</a>
            <a href="/rankings/methodology">Methodology</a>
            <a href={HUB}>Workspace</a>
            <a href="/privacy">Privacy</a>
            <a href="/support">Support</a>
          </nav>
        </footer>
      </div>
    </>
  );
}
