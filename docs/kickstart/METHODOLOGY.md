# Kickstart Ranking: methodology v1.0

How well a college gets students into internships and a first job or grad school. **Pay does not count**, and neither do admit rate, reputation, research or spending. The page version is `app/rankings/KickstartMethodology.tsx`; the code is `scripts/kickstart/score.mjs`.

## Colleges

Every U.S. News national university ranked 100 or better and liberal arts college ranked 50 or better, ties included (`official-rankings.json`, currently 161), matched to College Scorecard (`scripts/kickstart/universe.json`, overrides in `overrides.json`). All of them are ranked on one list.

## Measures and weights

Fixed before any college was scored. Outcomes are two-thirds, programs one-third.

| Measure | Weight | Source |
|---|---|---|
| Career outcome rate: share employed, in grad school, service or military about 6 months out | 30 | The college's first-destination report |
| Internship rate: share of graduates with at least one internship, co-op or practicum | 20 | Same, or the career center |
| Working or in school: federally aided completers working or enrolled 1 and 3 years out (mean of the two) | 16⅔ | College Scorecard `COUNT_WNE_1YR`/`COUNT_NWNE_1YR`, `COUNT_WNE_3YR`/`COUNT_NWNE_3YR` |
| Co-op or required internship: all students = 1, some schools or an optional co-op = 0.5, none = 0 | 16⅔ | Program pages |
| Funded internships: guaranteed for all = 1, competitive fund = 0.5, none = 0 | 16⅔ | Career center pages |

## Rules

1. **Coverage.** A measure counts only if at least 70% of the colleges that publish a usable outcome or internship rate have it. Otherwise its weight is spread over the other measures in its group, and weights are renormalized to 100. In v1.0 only the outcome rate and the federal measure pass (internship 45%, funding about 50%, co-op about 10% of reporters), so the score is 64% outcome rate and 36% federal measure.
2. **Full figures.** An outcome rate counts in full for the class of 2023 or later, measured 1–12 months after graduating, with a knowledge rate of at least 50%. It is shrunk toward the mean: `kr·v + (1−kr)·mean`.
3. **Partial figures.** A published rate that misses a rule is kept, but its knowledge rate (0.5 when unstated) is halved before shrinking.
4. **Estimates (every college is ranked).** A missing measure is estimated from colleges that publish it: by least squares on the federal measure if that line has lower leave-one-out error than the mean, else by the mean. In v1.0 the line lost to the mean. Estimates are flagged, carry their residual SD into the rank range, and never enter the means and SDs used for z-scores.
5. **Score.** Each measure becomes a z-score against published figures; the weighted mean of z-scores gives a 0–100 percentile among colleges and a rank.
6. **Sub-schools.** Schools inside a college with their own published rates are scored against the college distribution and shown with the college-scale rank they'd hold. They never change college statistics or ranks. On the Ranked list, the school whose `match` words appear in the student's saved major counts.
7. **Uncertainty.** 2,000 seeded redraws: published rates by binomial error with the reporting count (300 when unknown), estimates by their residual SD. The range is the 10th–90th percentile of rank.
8. **Sources.** Every figure has an official URL (the college's registrable domain or an alias in `overrides.json`, or a file linked from it via `report.linkedFrom`) and a verbatim quote that shows the number, or its parts (`parts`) when a report gives the components. `tests/kickstart-data.test.cjs` enforces both.

## Limits

Colleges define "outcome" differently (some count graduates not seeking work). Knowledge rates vary. v1.0 facts were collected by AI-assisted search (`method: "ai-assisted"`) and are being reviewed; `node scripts/fetch-kickstart.mjs` lists figures whose quotes no longer match their pages. This describes recent graduates; it is not a causal estimate.

## Refresh

`.github/workflows/refresh-kickstart.yml` runs each October 15: rebuilds federal data, re-checks every quote, rebuilds the ranking and opens a PR with the report and a runbook for updating `facts.json`.
