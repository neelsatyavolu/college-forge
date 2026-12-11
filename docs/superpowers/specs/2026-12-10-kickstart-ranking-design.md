# Kickstart Ranking — design

> **Superseded in parts.** This is the original design. During the build the user changed four things: job quality against the same major nationally now carries half the score; every college is ranked (missing figures are estimated and flagged); the Ranked list averages U.S. News, Forbes, WSJ, career and Kickstart equally (Niche and Princeton Review dropped); and the federal check uses both the 1-year and 3-year rates. The current method is `docs/kickstart/METHODOLOGY.md`.

Date: 2026-12-10. Status: draft for approval.

## Intent

A new Forge ranking that measures how well a college gets its students started on a career: landing internships and a first job or grad-school spot soon after graduating. **Pay is not the point.** The career ranking and the Career Outcomes ranking already measure earnings; Kickstart measures the launch.

It ranks the U.S. News top 100 national universities and the top 50 liberal arts colleges **on one combined list**, and it ranks schools within a college (for example Cornell Engineering or Michigan Ross) where the college publishes their results separately.

## Goals

- One combined ranking of about 160 colleges (national rank ≤ 100 or liberal arts rank ≤ 50 in `public/data/official-rankings.json`, ties included: currently 108 + 53 rows).
- Sub-school rows where a college's first-destination report breaks results out by school.
- A blended score: about 2/3 launch outcomes and 1/3 pipeline (the programs that put students in front of employers).
- Every number traces to an official URL stored next to it.
- A yearly refresh that opens a review PR.
- Visible on `/rankings` and usable, opt-in, on the student's Ranked list. The hub copilot and the MCP server can read it.

## Non-goals

- Per-major scores. Few reports break results out by major.
- Pay, debt, cost or aid in the score.
- Schools outside the universe above (link-added schools stay unranked here).
- A causal claim. Like the Career Outcomes ranking, this describes past graduates and isn't a forecast for any one student.

## Anti-goals (a failure even if it works)

- **Prestige leaking in.** Admit rate, reputation, U.S. News rank, research and spending get no weight. Weights are fixed in `docs/kickstart/METHODOLOGY.md` before any scores are computed, and are never tuned so familiar schools land on top. A weight change needs a written reason in the methodology. This is the standing Forge rule for rankings.
- **Invented numbers.** A figure without an official source URL is not used. AI lookup may find a source but never supplies a number on its own.
- **False precision.** Every row shows a rank range, not just a rank.
- **Changing students' Ranked lists without asking.** Kickstart is off in the Ranked list until a student turns it on.

## Approaches considered

1. **Node fetcher + checked-in sources (chosen).** `scripts/fetch-kickstart.mjs` follows the `scripts/fetch-supplements.mjs` pattern (fetch + cheerio, puppeteer-core only for JS-rendered pages, robots.txt respected), plus a build step that scores into a JSON file the app serves. A yearly GitHub Action opens a review PR. It's one language and matches how Forge already refreshes data.
2. Python pipeline in `ranking/`, next to the Career Outcomes pipeline. Better stats tooling, but this ranking has no next-class outcome to backtest against, so that strength mostly goes unused, and it adds a second scraper stack.
3. Build it in the private `~/Colleges/college-ranking` repo and export it, like the career ranking. That repo is a personal ranking with a different set of schools, and it would keep the methodology out of the public repo.

The user picked 1.

## Decided with the user

- Measure: a blend of outcomes and pipeline, about 2/3 to 1/3.
- Granularity: college plus sub-school where the data splits it out.
- Placement: a new view on `/rankings`, and an opt-in input to the Ranked list.
- Refresh: scrape first, with AI-assisted lookup where scraping fails. Every number must cite an official school URL.

## Measures and weights (proposal, fixed before results)

The split follows the user's blend: outcomes get 2/3 of the score and pipeline gets 1/3. How the weight divides within each group is my call; it goes into the methodology before any data is scored.

**Outcomes — 2/3**

| Measure | Weight | Source | Notes |
|---|---|---|---|
| Career outcome rate: share of the graduating class employed, in grad school, in service or in the military about 6 months out (NACE first-destination standard) | 30 | Each school's first-destination report | Only counted with a knowledge rate of at least 50%. Shrunk toward the universe mean in proportion to the missing share (see Uncertainty). |
| Internship participation: share of graduates with at least one internship, co-op or practicum | 20 | Same reports | Many reports include it; when missing, the measure is left out for that row, never filled in. |
| Launch check: share of federal-aid completers not working and not enrolled 3 years out, inverted | 16.7 | College Scorecard `COUNT_NWNE_3YR` / `COUNT_WNE_3YR` (already loaded by `ranking/`) | Covers every college the same way, so it anchors schools with patchy reports. Available at college level only; sub-schools inherit it. |

**Pipeline — 1/3**

| Measure | Weight | Source | Scoring |
|---|---|---|---|
| Structured work experience: a required or formal co-op, or a required internship | 16.7 | School program pages | Required for all = 1, formal optional co-op or required for some schools = 0.5, none = 0 |
| Funded internships: guaranteed or broadly available funding for unpaid or low-paid internships | 16.7 | School career-center pages | Guaranteed for all students = 1, competitive fund = 0.5, none found = 0 |

Employer reach (distinct employers per 100 graduates) was considered and dropped. It rises mechanically as classes get smaller, and no size adjustment can be justified before seeing the data. *(My call, from the builder check.)*

**Coverage rule (fixed now):** a measure is scored only if at least 70% of the colleges have it when the data is frozen. If one falls short, its weight is spread proportionally over the other measures in the same group, and the methodology records that.

**Scoring:** each measure becomes a z-score within the universe, the weighted average uses the measures a row has, and the final score is the percentile within the scored rows. A row needs the launch check plus at least one report measure to be ranked; otherwise it's listed as "Not enough data".

**Sub-schools:** z-score means and SDs, shrinkage targets and percentiles are computed on college rows only, so sub-schools never shift the statistics or push other colleges down. Each sub-school is scored against that college distribution and shown with the college-scale rank it would hold, nested under its college. *(My call.)* A sub-school row uses its own report figures for the outcome rate and internship participation, and inherits the launch check and pipeline values from its college unless the program is specific to that school (for example a co-op only in engineering).

## Uncertainty

Each report measure is resampled as a binomial using the number of reporting graduates (from the knowledge rate × class size), 2,000 draws. Each row's rank range is the 10th to 90th percentile of its rank across those draws. No tie bands: the range is the honest signal. *(My call.)*

## Data and files

| Path | What |
|---|---|
| `scripts/kickstart/universe.json`, generated (not `data/`, which is gitignored) | College IDs and names from `official-rankings.json` (usn ≤ 100 or lac ≤ 50), matched to Scorecard UNITID |
| `scripts/kickstart/sources.json`, hand-curated | Per college and sub-school: report URL, report year, extraction hints (CSS selector, PDF page or regex), program-page URLs |
| `scripts/kickstart/facts.json`, generated then reviewed | Extracted figures. Each one carries `value`, `sourceUrl`, `reportYear`, `method: "scrape" | "ai-assisted"`, `retrievedAt` |
| `scripts/fetch-kickstart.mjs` | Scraper, writes `facts.json` |
| `scripts/build-kickstart.mjs` | Scoring and bootstrap, writes `public/data/kickstart-ranking.json` |
| `docs/kickstart/METHODOLOGY.md` | Measures, weights and their reasons, coverage rule, limits |
| `.github/workflows/refresh-kickstart.yml` | Yearly (each October), least-privilege, opens a review PR |

Note: `.vercelignore` drops `scripts/*` from deploys, so app code reads only `public/data/kickstart-ranking.json` and never imports from `scripts/`.

**AI fallback:** the GitHub Action has no model keys. When a page can't be scraped, the PR body lists those schools with a runbook, and the maintainer starts an agent that finishes them in the PR branch with web search (a manual step, not a second workflow; *my call*), recording `method: "ai-assisted"` and the official URL it found. The reviewer checks those rows by hand.

## Source and freshness rules (my calls, from the builder check)

- **Official source:** a URL on the college's own domain, or a file or dashboard (Tableau Public, Handshake, Box, CDN PDF) linked from a page on the college's domain. Store both `sourceUrl` and `linkedFrom`; the data-contract test checks that `linkedFrom` (or `sourceUrl`) is on the college's domain from Scorecard `INSTURL`.
- **Report year:** the most recent graduating class, class of 2023 or later. Older figures are not used. The year is shown on each row.
- **Window:** outcome rates measured up to 12 months after graduation are accepted, and the window is stored and shown. Rates measured only at graduation are excluded.

## In the app

- **`/rankings`**: a third view, "Kickstart", next to the existing career views, with one row per college, sub-schools expandable under it, rank and range, the score breakdown per measure, and a source link per figure. Search works the same as on the other views. A short "how this works" panel links to the methodology.
- **Ranked list** (`public/hub/rank-list.js`): add `kickstart` to `WEIGHTS` at weight 1, used only when the student turns on "Include Kickstart" (a new list preference, saved on the workspace, default off). Applications match colleges with the existing `matchSchool`; a student's saved major at that school (`set_school_majors`) picks the sub-school row where one fits, otherwise the college row.
- **Copilot and MCP**: a `get_kickstart_ranking` tool (college or sub-school lookup, plus the top N) in `lib/ranking-tools.ts`, registered in `lib/hub-tools.ts` and `lib/mcp-tools.ts`, and named in `app/mcp/route.ts` INSTRUCTIONS. Update the `lib/hub-guide.ts` entries for the rankings page and the Ranked list (the `tests/hub-guide.test.cjs` test enforces this). The list-preference toggle is added to `set_list_preferences`.

## Left to the builder

- The exact extraction method per source (selector, PDF parser, dashboard export).
- UI details of the Kickstart view, following the existing `/rankings` styles and DESIGN.md.
- Matching sub-schools to majors for the Ranked list (a CIP-family-to-school map is fine).
- The test layout. Required: scoring unit tests (weights, coverage rule, missing data, sub-school inheritance), a data-contract test that every scored figure has a `sourceUrl` on an official school domain, and the hub-guide test passing.

## Risks

- **Coverage.** First-destination reports vary a lot; some colleges publish only a dashboard or nothing. The coverage rule and "Not enough data" handle this honestly, but the first build will take hand work on `sources.json`.
- **Definition drift.** Not every school follows NACE definitions or a 6-month window. Store the definition and window per figure, and exclude figures that don't follow NACE rather than adjusting them.
- **Liberal arts colleges vs universities.** Classes of 400 against classes of 8,000 means wider ranges for small colleges. The bootstrap shows that rather than hiding it.
