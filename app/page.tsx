import type { Metadata } from "next";
import rankings from "@/public/data/rankings/top250.json";
import { FORGE, LISTED_COUNT, rankFor } from "@/lib/forge-list";
import { THEME_BOOTSTRAP } from "@/lib/theme-bootstrap";
import { ForgeBrand } from "./brand";
import "./landing.css";

export const metadata: Metadata = {
  title: "College Forge · Plan your college applications",
  description:
    "A free workspace for your college applications: a list built on graduate outcomes, essays against the real prompts, and every deadline on one timeline.",
};

const HUB = "/hub/index.html";
const GITHUB = "https://github.com/neelsatyavolu/college-forge";
const GITHUB_MARK =
  "M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z";

type Kind = "deadline" | "milestone";
type Pin = { date: string; label: string; detail: string; kind: Kind; side: "up" | "down" };

// A sample senior's fall. Positions are computed from the dates below.
const SEASON_START = Date.UTC(2026, 8, 1);
const SEASON_END = Date.UTC(2027, 0, 10);
const MONTHS = [
  { label: "September", at: Date.UTC(2026, 8, 1) },
  { label: "October", at: Date.UTC(2026, 9, 1) },
  { label: "November", at: Date.UTC(2026, 10, 1) },
  { label: "December", at: Date.UTC(2026, 11, 1) },
  { label: "January", at: Date.UTC(2027, 0, 1) },
];
const PINS: (Pin & { at: number })[] = [
  { at: Date.UTC(2026, 8, 15), date: "Sep 15", label: "Ask two teachers for letters", detail: "Tracked until both are sent", kind: "milestone", side: "up" },
  { at: Date.UTC(2026, 9, 1), date: "Oct 1", label: "Personal statement final", detail: "Common App, 650 words", kind: "milestone", side: "down" },
  { at: Date.UTC(2026, 9, 15), date: "Oct 15", label: "UNC Chapel Hill", detail: "Early action", kind: "deadline", side: "up" },
  { at: Date.UTC(2026, 10, 1), date: "Nov 1", label: "Dartmouth, Michigan", detail: "Early decision I, early action", kind: "deadline", side: "down" },
  { at: Date.UTC(2026, 11, 1), date: "Dec 1", label: "Supplements drafted", detail: "For five regular decision schools", kind: "milestone", side: "up" },
  { at: Date.UTC(2027, 0, 1), date: "Jan 1", label: "Regular decision", detail: "Five schools", kind: "deadline", side: "down" },
];

// Holds the timeline's draw-in until its rule scrolls into view. The flag lives on <html>,
// which the root layout already exempts from hydration checks.
const PLAY_ON_VIEW = `(function(){var t=document.querySelector(".lp-track__rule"),h=document.documentElement;if(!t||!("IntersectionObserver" in window)||t.getBoundingClientRect().top<innerHeight*0.85)return;h.setAttribute("data-lp-waiting","");var o=new IntersectionObserver(function(e){if(e[0].isIntersecting){h.removeAttribute("data-lp-waiting");o.disconnect();}},{rootMargin:"0px 0px -15% 0px"});o.observe(t);})();`;

const pct = (t: number) => `${(((t - SEASON_START) / (SEASON_END - SEASON_START)) * 100).toFixed(2)}%`;

const FEATURES = [
  {
    title: "Colleges for you",
    body: `Recommendations drawn from ${rankings.n_ranked.toLocaleString("en-US")} ranked colleges, filtered by region and setting. Schools are sorted into reach, target and likely only where admissions data supports it. Where evidence is missing, Forge says so instead of guessing.`,
  },
  {
    title: "Essays",
    body: "The 2026–27 Common App prompts and each school’s supplements, with their word limits. Drafts save as you type.",
  },
  {
    title: "Every application, tracked",
    body: "Each school’s status, round, deadline and decision date in one list. Save a portal login and Forge checks it up to three times a day, on your schedule, flags missing documents, and keeps a posted decision covered until you choose to open it.",
  },
  {
    title: "Your counselor, in the loop",
    body: "Send a read-only link they can comment on, or export a brief, a calendar file or paste-ready text for your applications.",
  },
];

const TRUST = [
  {
    title: "One Xanom account",
    body: "Sign in with the Xanom account you use for Mullwell, Lodestar and Tare, and your workspace follows you to any device. Moving from College Apps takes one step.",
  },
  {
    title: "Your AI, or none",
    body: "Connect your own Grok or ChatGPT account and the copilot can read your transcript, fill in your profile and build your plan. Or add Forge as a connector in Grok, ChatGPT or Claude and ask them about your applications. Everything also works by hand.",
  },
  {
    title: "Nothing submitted for you",
    body: "Forge isn’t connected to the Common App and never submits anything. It signs in to an application portal only to read your status, and only with a login you saved. Passwords stay encrypted.",
  },
];

const money = (n: number) => `$${Math.round(n / 100) / 10}k`;
// The ranking's top five with no majors picked, and each one's median pay 4 years out.
const TOP = rankFor({ majors: [], schoolMajors: {} }).slice(0, 5)
  .map((r) => ({ ...r, pay4: FORGE.schools.find((s) => s.id === r.id)!.majors.all.pay[1] }));

export default function LandingPage() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: THEME_BOOTSTRAP }} />
      <meta name="darkreader-lock" />
      {/* eslint-disable-next-line @next/next/no-css-tags */}
      <link rel="stylesheet" href="/styles.css" />
      {/* eslint-disable-next-line @next/next/no-css-tags */}
      <link rel="stylesheet" href="/hub/shell.css" />

      <div className="lp">
        <header className="lp-nav">
          <ForgeBrand href="/" label="College Forge home" />
          <nav aria-label="Main">
            <a href="/rankings" className="lp-nav__rankings">Rankings</a>
            <a href={GITHUB} className="lp-nav__github" aria-label="College Forge on GitHub">
              <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="currentColor">
                <path d={GITHUB_MARK} />
              </svg>
              <span>GitHub</span>
            </a>
            <a href={HUB} className="fg-btn fg-btn--secondary lp-nav__cta"><span>Open <span className="lp-nav__your">your </span>workspace</span></a>
          </nav>
        </header>

        <main>
          <section className="lp-hero" aria-labelledby="lp-title">
            <h1 id="lp-title">Plan your college applications, from first list to <span className="fg-mark">last deadline</span>.</h1>
            <div className="lp-hero__side">
              <p>
                Forge is a free workspace for high school seniors. Build a college list from how graduates actually did,
                draft essays against the real prompts, and keep every deadline, letter and form in one place.
              </p>
              <div className="lp-actions">
                <a className="fg-btn fg-btn--primary" href={HUB}>Open your workspace</a>
                <a className="fg-btn fg-btn--secondary" href="/rankings">Browse the rankings</a>
              </div>
              <p className="lp-note">Free, with no account to create.</p>
            </div>
          </section>

          <div className="lp-shot">
            {["light", "dark"].map((theme) => (
              <picture key={theme} className={`lp-shot__${theme}`}>
                <source media="(max-width: 640px)" srcSet={`/landing/today-phone-${theme}.webp`} width={780} height={1240} />
                <img src={`/landing/today-${theme}.webp`} width={2400} height={1420} loading="lazy"
                  alt="The Today page for a sample student: application deadlines and decision dates on one line, today’s two tasks, and this week’s calendar." />
              </picture>
            ))}
          </div>

          <section className="lp-season" aria-labelledby="lp-season-title">
            <div className="lp-season__head">
              <h2 id="lp-season-title">The whole season on one line</h2>
              <p>
                A sample fall. Forge builds yours from your list: which round for each school, their deadlines, and the
                essays and letters that have to land before them.
              </p>
            </div>
            <div className="lp-track" role="list">
              <div className="lp-track__rule" aria-hidden="true" />
              {MONTHS.map((m) => (
                <span key={m.label} className="lp-track__month" style={{ left: pct(m.at) }} aria-hidden="true">{m.label}</span>
              ))}
              {PINS.map((p, i) => (
                <div
                  key={p.date}
                  role="listitem"
                  className={`lp-pin lp-pin--${p.kind} lp-pin--${p.side}${i === PINS.length - 1 ? " lp-pin--end" : ""}`}
                  style={{ left: pct(p.at), animationDelay: `${300 + i * 110}ms` }}
                >
                  <span className="lp-pin__dot" aria-hidden="true" />
                  <span className="lp-pin__text">
                    <time>{p.date}</time>
                    <strong>{p.label}</strong>
                    <span>{p.detail}</span>
                  </span>
                </div>
              ))}
            </div>
            <script dangerouslySetInnerHTML={{ __html: PLAY_ON_VIEW }} />
            <ul className="lp-legend" aria-label="Legend">
              <li><span className="lp-legend__dot lp-legend__dot--deadline" aria-hidden="true" />School deadline</li>
              <li><span className="lp-legend__dot lp-legend__dot--milestone" aria-hidden="true" />Your milestone</li>
            </ul>
          </section>

          <section className="lp-features" aria-labelledby="lp-features-title">
            <h2 id="lp-features-title">What’s in the workspace</h2>
            <dl>
              {FEATURES.map((f) => (
                <div key={f.title} className="lp-feature">
                  <dt>{f.title}</dt>
                  <dd>{f.body}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section className="lp-rank" aria-labelledby="lp-rank-title">
            <div className="lp-rank__copy">
              <h2 id="lp-rank-title">One ranking, built on where colleges lead</h2>
              <p>
                Pick your majors and each college is scored on its best one: jobs, pay, growth and getting rich make up 66%,
                campus life 15%, U.S. News and Forbes 19%. Cost, aid and debt never count.
              </p>
              <p className="lp-rank__links">
                <a href="/rankings">See all {LISTED_COUNT} colleges</a>
                <a href="/rankings/methodology">How the ranking works</a>
              </p>
            </div>
            <figure className="lp-rank__table">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Rank</th>
                    <th scope="col">College</th>
                    <th scope="col" className="lp-num">Pay, year 4</th>
                    <th scope="col" className="lp-num">Score</th>
                  </tr>
                </thead>
                <tbody>
                  {TOP.map((r) => (
                    <tr key={r.id}>
                      <td className="lp-rank__n">{r.rank}</td>
                      <th scope="row">{r.name}<span>{r.city}, {r.state}</span></th>
                      <td className="lp-num">{money(r.pay4)}</td>
                      <td className="lp-num">{r.score.toFixed(1)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <figcaption>
                No majors picked. Pay is the median four years after graduating, from the U.S. Department of Education’s
                College Scorecard.
              </figcaption>
            </figure>
          </section>

          <section className="lp-trust" aria-label="Privacy and AI">
            {TRUST.map((t) => (
              <div key={t.title}>
                <h3>{t.title}</h3>
                <p>{t.body}</p>
              </div>
            ))}
          </section>

          <section className="lp-close" aria-labelledby="lp-close-title">
            <h2 id="lp-close-title">Start with what you know. Change anything later.</h2>
            <a className="fg-btn fg-btn--primary" href={HUB}>Open your workspace</a>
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
