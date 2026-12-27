# Forge ranking: methodology v2.0

One list. It replaces the career ranking, the Kickstart ranking and the old Forge ranking (an average of published lists). The page version is `app/rankings/methodology`; the code is `scripts/forge-ranking/` (data) and `lib/forge-ranking.ts` (scoring).

**These weights and rules were written down before any school was scored (2026-12-26).** They are the owner's choices about what matters, not results of a fit. A change needs a written reason here. Never adjust them because a school's place looks wrong; fix the data instead.

## Schools

Ranked: U.S. News national universities ranked 100 or better, Forbes schools ranked 150 or better (ties included), and Bentley University, added by the owner. 171 in this edition. Other schools students apply to are scored the same way and shown with the place they would take, but don't take up a rank.

## Score

| Part | Weight |
|---|---|
| Career | 66 |
| - Pay | 20 |
| - Getting a job | 16 |
| - Getting rich | 16 |
| - Pay growth | 14 |
| Campus life | 15 |
| U.S. News and Forbes, half each | 19 |

Each of the three parts is put on the same scale (standard deviations across the ranked schools) before weighting, so the weights are what they say. Scores are shown 0 to 100, where 100 is the first school and 0 the last.

No reputation, selectivity or published rank enters the career part. Cost, aid and debt never count.

### Majors

The student picks the majors that count. Each school is scored on the one where its graduates do best on the career part, in real dollars and real rates. So a major that pays more everywhere is worth more, which is what someone open to several majors would face. With no major picked, a school's graduates are compared with graduates of the same majors nationally, so offering engineering is no advantage by itself.

Picks can differ per school, because switching majors is open at some colleges and closed at others. Known switching rules are shown but never applied automatically: they have been researched for only some schools, and applying them would penalize exactly those.

A school that offers none of the picked majors is listed after the others.

### Career

All pay is from College Scorecard, measured in 2022-23 and in 2024 dollars, for graduates who had federal aid. Half of the local price difference is taken out (BEA regional price parities, weighted by the share who stay in the state).

- **Pay.** Median pay 1, 4, 5 and 7 years after graduating, weighted 20/25/25/30.
- **Getting a job.** Half: the share working, of those not in school. Half: the share of those working who earn more than a typical high school graduate, so any job at all isn't enough. Years 1 and 4, weighted 60/40. Colleges' own placement reports aren't used: a third publish nothing usable and nearly all the rest claim 93-99%.
- **Getting rich.** Three quarters: top-quarter pay 7 years out in that major, from the major's pay at the school, the national gap between the middle and the top quarter in the major, and how far the school's own top quarter pulls away. One quarter: the share of students from middle- and upper-income families who reached the top 1% (Opportunity Insights). That share describes people born in 1980-82, which is why it counts less. Where it only exists for a whole state system it isn't used, and top-quarter pay counts fully.
- **Pay growth.** Pay 7 years out compared with what graduates nationally earn from the same starting pay. It is not the raw raise, which would reward low starting pay.

### Missing figures

The government withholds a figure when too few graduates are behind it. A withheld figure is estimated, never set low and never dropped. One model (`scripts/forge-ranking/model.py`) uses everything the school does publish: the same major in other years, related majors, its other majors and its school-wide pay, each trusted as far as it proves reliable across all U.S. colleges. Small programs' published figures are pulled toward the same estimate in proportion to their noise. Estimates are labeled and carry a wider rank range.

### Campus life

Niche's campus, dorm and food grades (campus 1, dorms 0.3, food 0.3). A school without grades is scored on the other two parts, re-weighted.

### U.S. News and Forbes

Each published rank counts on a log scale, so 5 to 10 matters as much as 50 to 100. A liberal arts rank counts at the national rank of the same standing. A list a school isn't on is left out.

### Rank range

The range under a rank is where the school could sit given the error in its career estimates (90%, against each other school). It doesn't cover the choice of weights.
