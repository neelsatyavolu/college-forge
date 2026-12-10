# Kickstart Ranking Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rank the U.S. News top 100 national universities and top 50 liberal arts colleges (and their sub-schools) on how well they launch careers, and show it on /rankings, the Ranked list, the copilot and the MCP server.

**Architecture:** Hand-checked facts (`scripts/kickstart/facts.json`, every figure with an official URL and the quoted text) plus federal Scorecard counts (`scripts/kickstart/universe.json`) are scored offline by a pure ESM module into `public/data/kickstart-ranking.json`. The app only reads that JSON. A yearly fetcher re-checks every quoted figure against its page and opens a review PR listing what needs a fresh report.

**Tech Stack:** Node ESM scripts (fetch, cheerio, pdf-parse), node:test `.cjs` tests, Next.js app (React client components), plain-JS hub (`public/hub`).

**Spec:** `docs/superpowers/specs/2026-12-10-kickstart-ranking-design.md`

## Global Constraints

- Weights (fixed): outcome rate 30, internship rate 20, launch check 16.7, structured work 16.7, funded internships 16.7.
- Coverage: a measure is scored only if ≥ 70% of colleges have it; otherwise its weight spreads proportionally over its group (outcomes: outcome, internship, launch; pipeline: coop, funding).
- Outcome-rate figures count only if class year ≥ 2023, window 1–12 months, knowledge rate ≥ 0.5.
- Official source: `sourceUrl` or `linkedFrom` host ends with the college's Scorecard `INSTURL` domain.
- Universe: `official-rankings.json` `lists.usn` rank ≤ 100 or `lists.lac` rank ≤ 50, ties included.
- Bootstrap: 2,000 draws, seeded; rank range = 10th–90th percentile.
- No `scripts/` import from `app/` or `lib/` (`.vercelignore` drops them).
- Public repo: no secrets, no student data.

## Review Focus

- A college in the universe with no facts at all → listed under `unranked` with reason, never crashes the build. (Task 2 test `unranked without report measures`.)
- A figure from an older class (2022) or measured at graduation → ignored, not scored. (Task 2 test `filters stale and at-graduation figures`.)
- Ranked list for a student whose apps include no Kickstart school while the toggle is on → order identical to toggle off. (Task 5 test `kickstart toggle changes nothing for uncovered apps`.)
- Name matching for colleges with campus suffixes or "The" (e.g. "The Ohio State University", "University of Michigan-Ann Arbor") → matched to the right Scorecard row. (Task 1 test `matches campus names`.)
- Copilot asked about a school not in the ranking → clear "not in the Kickstart Ranking" answer, not an error. (Task 6 test `lookup of uncovered school`.)

---

### Task 1: Universe and federal launch check

**Files:**
- Create: `scripts/kickstart/universe.mjs`, `scripts/kickstart/build-universe.mjs` (CLI), `scripts/kickstart/universe.json` (generated)
- Test: `tests/kickstart-universe.test.cjs`

**Interfaces:**
- Produces: `selectUniverse(official) -> {key, name, city, state, list: "usn"|"lac", rank}[]`; `matchScorecard(entry, rows, overrides) -> row|null`; `universe.json = {generated, source, colleges: [{key, name, state, list, rank, unitid, domain, nwne, wne}]}`. `key` = slugify(name) (same rule as `scripts/rankings/usnews.mjs` `slugify`).

- [ ] Tests: `selectUniverse` keeps usn ≤ 100 and lac ≤ 50 with ties (rank 100 twice → both kept), drops 101; `matchScorecard` matches "University of Michigan" (MI) to INSTNM "University of Michigan-Ann Arbor", "The Ohio State University" to "Ohio State University-Main Campus", prefers MAIN=1, and uses an override `{key: unitid}` when given.
- [ ] Implement; CLI: `node scripts/kickstart/build-universe.mjs --scorecard <Most-Recent-Cohorts-Institution.csv>` writes `universe.json`; exits non-zero listing any unmatched colleges.
- [ ] Run it against `ranking/data/raw/institution/Most-Recent-Cohorts-Institution.csv`; add overrides until every college matches; commit.

### Task 2: Scoring

**Files:**
- Create: `scripts/kickstart/score.mjs`, `scripts/build-kickstart.mjs` (CLI → `public/data/kickstart-ranking.json`)
- Test: `tests/kickstart-score.test.cjs`

**Interfaces:**
- Consumes: `universe.json`; `facts.json = {colleges: {[key]: Facts}}` where
  `Facts = {report?: {url, linkedFrom?, classYear, windowMonths, knowledgeRate, n?}, outcome?: Fig, internship?: Fig, coop?: Lvl, funding?: Lvl, schools?: [{name, match: string[], report, outcome?, internship?, coop?, funding?}], notes?}`,
  `Fig = {value: 0..1, quote, url?}` (url defaults to report.url), `Lvl = {level: 0|0.5|1, url, quote}`.
- Produces: `scoreAll(universe, facts, {draws=2000, seed=1}) -> Ranking`;
  `Ranking = {generated, weights, used: string[], colleges: Row[], unranked: {key, name, reason}[]}`;
  `Row = {key, name, state, list, listRank, score (0–100), rank, range: [lo, hi], measures: {[m]: {value, z, url?, classYear?, windowMonths?}}, schools: SubRow[]}`; `SubRow = {name, match, score, rank, range, measures}`.
  Also `isOfficial(url, domain) -> boolean`.

- [ ] Tests (synthetic fixtures): weights sum to 100 after redistribution; a measure below 70% coverage is dropped and `used` omits it; `filters stale and at-graduation figures`; `unranked without report measures`; shrinkage `v' = kr·v + (1−kr)·mean`; sub-schools don't change college scores or ranks (score with and without them, compare); sub-school inherits launch/coop/funding unless it has its own; seeded output is deterministic; `isOfficial` accepts `career.cornell.edu` for `cornell.edu`, rejects `cornell.edu.evil.com`.
- [ ] Implement. Binomial resampling n: `report.n`, else `round(knowledgeRate × classSize)` is unknown → fallback n = 300 (documented). Launch check n = nwne + wne.
- [ ] Commit.

### Task 3: Facts collection (data)

**Files:** `scripts/kickstart/facts.json`; Test: `tests/kickstart-data.test.cjs`

- [ ] Research each universe college (parallel agents, ~20 colleges each) from official first-destination reports and program pages; every figure has a URL and the verbatim quote containing it; `method: "ai-assisted"`.
- [ ] Data-contract test: every fact key is in the universe; every figure has a URL that `isOfficial` for that college (via url or `report.linkedFrom`); values in range; quote contains the number.
- [ ] Build `public/data/kickstart-ranking.json`; commit.

### Task 4: Yearly refresh

**Files:** `scripts/fetch-kickstart.mjs`, `.github/workflows/refresh-kickstart.yml`

- [ ] `checkFact(text, fig) -> "ok"|"changed"` (pure, tested in `tests/kickstart-data.test.cjs`): normalized quote found in page text → ok.
- [ ] CLI fetches each unique URL (HTML via cheerio text, PDF via pdf-parse, robots.txt respected via `scripts/supplements/http.mjs` `createFetcher` if it fits), writes a Markdown report (stale/failed figures, colleges whose classYear < current year − 1) to `--report`.
- [ ] Workflow: October 15 yearly + dispatch, `permissions: contents: write, pull-requests: write`, downloads Scorecard institution zip, rebuilds universe + ranking, opens PR with the report and an AI-fallback runbook.

### Task 5: App surfaces

**Files:**
- Create: `lib/kickstart-ranking.ts` (types + `findKickstart(data, name)`), `app/rankings/KickstartList.tsx`, `docs/kickstart/METHODOLOGY.md`
- Modify: `app/rankings/RankingsClient.tsx` (tab "Kickstart" → renders KickstartList, hides CareerSettings), `app/rankings/rankings.css`, `public/hub/rank-list.js` (`rankList(..., career, kickstart)`, `WEIGHTS.kickstart = 1`, `kickstartLink`), `public/hub/RankList.jsx` (toggle "Include Kickstart", localStorage `cf.rankListKickstart`), `lib/rank-list-view.ts` (optional kickstart arg)
- Test: `tests/rank-list.test.cjs` additions

- [ ] Tests: kickstart rank joins the average only when passed; picks the sub-school whose `match` word is in the app's majors; `kickstart toggle changes nothing for uncovered apps`.
- [ ] Implement, view at 1440 / 1000 / 390 widths (no production data: worktree without `.env.local`).

### Task 6: Copilot and MCP

**Files:** `lib/ranking-tools.ts`, `lib/hub-tools.ts`, `lib/mcp-tools.ts`, `app/mcp/route.ts`, `lib/hub-guide.ts`; Test: `tests/kickstart-tools.test.cjs`, `tests/hub-guide.test.cjs`

- [ ] `get_kickstart_ranking({school?, top?})` reads `public/data/kickstart-ranking.json`; returns the row (with sub-schools, measures, sources) or top N; `lookup of uncovered school` returns `{found: false, note}`. `get_ranked_list` gains `include_kickstart`.
- [ ] Hub-guide entries for the Kickstart view and the Ranked list toggle; `npm test` green; commit.
