# Forge ranking: methodology v2.0

One list. It replaces the career ranking, the Kickstart ranking and the old Forge ranking (an average of published lists). The page version is `app/rankings/methodology`; the code is `scripts/forge-ranking/` (data) and `lib/forge-ranking.ts` (scoring).

**These weights were written down before any school was scored (2026-12-26), and have not changed since.** They are the owner's choices about what matters, not results of a fit. A change needs a written reason here. Never adjust them because a school's place looks wrong; fix the data instead.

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

The student picks the majors that count. Each school is scored on the one where its graduates do best on the career part, in real dollars and real rates. So a major that pays more everywhere is worth more, which is what someone open to several majors would face. With no major picked, each of a school's majors is scored against the same major at the other ranked schools, on that major's own scale, and the scores are averaged by graduates, a program that counts toward several majors being split between them. It answers how a typical graduate stands among graduates of the same major elsewhere, so offering engineering is no advantage by itself. Majors fewer than 20 ranked schools offer are left out. A college that teaches one field can still land further from the middle than a broad one, because averaging unlike strengths evens them out. The likely range carries each major's own error and how those errors move together at that school.

Picks can differ per school, because switching majors is open at some colleges and closed at others. Known switching rules are shown but never applied automatically: they have been researched for only some schools, and applying them would penalize exactly those.

A school that offers none of the picked majors is listed after the others.

### Career

All pay is from College Scorecard, measured in 2022-23 and in 2024 dollars, for graduates who had federal aid. Half of the local price difference is taken out (BEA regional price parities, weighted by the share who stay in the state).

- **Pay.** Median pay 1, 4, 5 and 7 years after graduating, weighted 20/25/25/30.
- **Getting a job.** Half: the share working, of those not in school. Half: the share of those working who earn more than a typical high school graduate, so any job at all isn't enough. Years 1 and 5, weighted 60/40. Colleges' own placement reports aren't used: a third publish nothing usable and nearly all the rest claim 93-99%.
- **Getting rich.** Three quarters: top-quarter pay 7 years out in that major, from the major's pay at the school, the national gap between the middle and the top quarter in the major, and how far the school's own top quarter pulls away (a small correction: that figure covers everyone who enrolled, 10 years on, so only two fifths of it counts, the share that shows up inside majors in Census records). One quarter: the share of students from middle- and upper-income families who reached the top 1% (Opportunity Insights). That share describes people born in 1980-82, which is why it counts less. Where it only exists for a whole state system it isn't used, and top-quarter pay counts fully.
- **Pay growth.** Pay 7 years out compared with what graduates nationally earn from the same starting pay. It is not the raw raise, which would reward low starting pay.

### Missing figures

The government withholds a figure when too few graduates are behind it. A withheld figure is estimated, never set low and never dropped. One model (`scripts/forge-ranking/model.py`) uses everything the school does publish: the same major in other years, related majors, its other majors and its school-wide pay, each trusted as far as it proves reliable across all U.S. colleges. Small programs' published figures are pulled toward the same estimate in proportion to their noise. Estimates are labeled and carry a wider rank range. A program no college in the country publishes pay for starts from the pay of the major it counts toward.

A program counts toward every major its federal title names, so Economics and Computer Science counts for both. A major that is several programs is their average, weighted by graduates; a shown figure is labeled an estimate when programs holding more than a tenth of the graduates are withheld.

The government publishes pay for "general computing" as one program, and colleges file different degrees under it: computer science at UT Austin, informatics at Washington. Where at least two thirds of a college's graduates under that code are in its information technology or informatics codes (IPEDS Completions, the classes behind the pay figures), it counts as information science and IT there, not as computer science. A college with no separate computer science program needs 95%, so a mixed program that includes its computer science still counts as that.

### Campus life

Niche's campus, dorm and food grades (campus 1, dorms 0.3, food 0.3). A school without grades gets an estimate from how campus grades track the career and published parts (least squares over the ranked schools with grades), and that estimate's error widens its range. A school on neither published list is estimated from its career part the same way. The 66/15/19 split therefore holds for every school.

### U.S. News and Forbes

Each published rank counts on a log scale, so 5 to 10 matters as much as 50 to 100. A liberal arts rank counts at the national rank of the same standing. A list a school isn't on is left out.

### Rank range

Every school's career score is redrawn 400 times within its own estimation error, all schools at once, and the range is where the school lands in the middle 90% of those rankings. It covers the error in the career estimates, and in a campus or published part that had to be estimated, for the major the school is scored on: not the choice of weights, the top 1% share, prices, or which major came out best.

## Checks

`scripts/forge-ranking/validate.py` writes `validation.json`. The model it tests is fitted only on colleges outside the ranking.

- **Hidden majors.** A fifth of the published programs at ranked schools are hidden and estimated from the rest.
- **Later classes.** Pay of 2017-19 graduates predicted from 2014-16 graduates.
- **Another source.** Top-quarter pay and pay growth within majors against Census state records.

These check the pay estimates one figure at a time. They don't prove the rank ranges or the weights right, and nothing here shows a college causes the pay.

## Known limits

- Federal pay covers graduates who had federal grants or loans: at some rich colleges, a minority. International students aren't in it.
- Pay is measured up to 7 years out. Medicine and law pay off later than that.
- The classes measured graduated between 2014 and 2022.
- Year 4 counts for working, above a high school graduate and in state aren't used: the government still publishes an older class for them than for year-4 pay.

## Changes after the first run

All are defects found by review or by checking inputs, not by where a school placed.

- One scale for every major in play, so a school with its own majors is compared fairly with the rest.
- The rank range simulates every school at once; it had left out rivals' error.
- Programs with no national figure are estimated; they had been dropped.
- Job measures moved from years 1 and 4 to 1 and 5, because the year-4 counts mix two classes.
- Joint programs count toward each major they name.
- A college's general computing program counts as information science where that is what it is. It had counted as computer science everywhere, which mixed Informatics into Washington's computer science and Information Science into Cornell's.
- With no major picked, schools were compared on their average pay lead, scaled afterwards. Majors where pay varies a lot between schools, such as business, then counted for more than the rest. Each major is now put on its own scale first.
- School-wide pay in year 4 is no longer used to estimate withheld majors, or for the overall Pay list, which uses year 5. The Department of Education says a code error put some graduate students into it; program figures and the other years are unaffected ([erratum, October 15, 2026](https://collegescorecard.ed.gov/files/GraduateStudentsEarningsErrata.pdf)).
