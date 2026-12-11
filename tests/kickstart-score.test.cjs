const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const load = () => import(pathToFileURL(path.join(__dirname, '../scripts/kickstart/score.mjs')).href);

const report = (o = {}) => ({ url: 'https://career.x.edu/r', classYear: 2024, windowMonths: 6, knowledgeRate: 0.9, n: 800, ...o });
const college = (i, o = {}) => ({ key: `c${i}`, name: `College ${i}`, state: 'CA', list: 'usn', rank: i, domain: 'x.edu', nwne: 10 + i, wne: 900, quality: { value: 0.9 + i * 0.02, se: 0.01, programs: 10 }, ...o });
const lvl = (level) => ({ level, url: 'https://x.edu/p', quote: level ? 'program' : null });

/** n colleges, all with every measure, values spread so ranks are distinct. */
function fixture(n = 10) {
  const universe = { colleges: Array.from({ length: n }, (_, i) => college(i + 1)) };
  const facts = { colleges: Object.fromEntries(universe.colleges.map((c, i) => [c.key, {
    report: report(),
    outcome: { value: 0.8 + i * 0.015, quote: 'x' },
    internship: { value: 0.5 + i * 0.03, quote: 'x' },
    coop: lvl(i % 3 === 0 ? 1 : 0), funding: lvl(i % 2 ? 0.5 : 0),
  }])) };
  return { universe, facts };
}

const opts = { draws: 200, seed: 7 };

test('weights sum to 100 and every measure is used at full coverage', async () => {
  const { scoreAll, WEIGHTS } = await load();
  const { universe, facts } = fixture();
  const r = scoreAll(universe, facts, opts);
  assert.deepEqual(r.used.sort(), Object.keys(WEIGHTS).sort());
  assert.ok(Math.abs(Object.values(r.weights).reduce((a, b) => a + b, 0) - 100) < 0.01);
  assert.equal(r.colleges.length, 10);
  assert.equal(r.colleges[0].rank, 1);
  assert.equal(r.colleges[0].score, 100);
});

test('a measure below 70% coverage is dropped and the rest are renormalized', async () => {
  const { scoreAll } = await load();
  const { universe, facts } = fixture();
  Object.values(facts.colleges).slice(0, 4).forEach((f) => { delete f.internship; });
  const r = scoreAll(universe, facts, opts);
  assert.ok(!r.used.includes('internship'));
  assert.equal(r.weights.internship, undefined);
  assert.deepEqual(r.weights, { quality: 50, outcome: 25, launch: 25 });
});

test('co-op and funding are shown with sources but never scored', async () => {
  const { scoreAll } = await load();
  const a = fixture(), b = fixture();
  Object.values(b.facts.colleges).forEach((f, i) => { f.coop = lvl(i % 2 ? 1 : 0); f.funding = lvl(1); });
  const ra = scoreAll(a.universe, a.facts, opts), rb = scoreAll(b.universe, b.facts, opts);
  assert.ok(!ra.used.includes('coop') && !ra.used.includes('funding'));
  assert.deepEqual(ra.shown, ['coop', 'funding']);
  assert.deepEqual(rb.colleges.map((c) => [c.key, c.score, c.rank]), ra.colleges.map((c) => [c.key, c.score, c.rank]));
  const c2 = rb.colleges.find((c) => c.key === 'c2');
  assert.equal(c2.measures.coop.value, 1);
  assert.equal(c2.measures.coop.url, 'https://x.edu/p');
  assert.equal(c2.measures.coop.z, undefined);
});

test('filters stale and at-graduation figures', async () => {
  const { usableOutcome } = await load();
  assert.equal(usableOutcome({ report: report({ classYear: 2022 }), outcome: { value: 0.9 } }), null);
  assert.equal(usableOutcome({ report: report({ windowMonths: 0 }), outcome: { value: 0.9 } }), null);
  assert.equal(usableOutcome({ report: report({ windowMonths: 13 }), outcome: { value: 0.9 } }), null);
  assert.equal(usableOutcome({ report: report({ knowledgeRate: 0.4 }), outcome: { value: 0.9 } }), null);
  assert.equal(usableOutcome({ report: report({ knowledgeRate: undefined }), outcome: { value: 0.9 } }), null);
  assert.equal(usableOutcome({ report: report(), outcome: { value: 0.9 } }).value, 0.9);
});

test('every college is ranked; missing figures are estimated and flagged', async () => {
  const { scoreAll } = await load();
  const { universe, facts } = fixture();
  universe.colleges.push(college(11), college(12, { nwne: null, wne: null }));
  facts.colleges.c12 = { ...facts.colleges.c1 };
  const r = scoreAll(universe, facts, opts);
  assert.equal(r.colleges.length, 12);
  assert.deepEqual(r.unranked, []);
  const c11 = r.colleges.find((c) => c.key === 'c11');
  assert.deepEqual(c11.estimated.sort(), ['internship', 'outcome']);
  assert.equal(c11.measures.outcome.estimated, true);
  assert.equal(c11.measures.outcome.url, undefined);
  const c12 = r.colleges.find((c) => c.key === 'c12');
  assert.deepEqual(c12.estimated, ['launch']);
  // An estimate carries its error into the rank range.
  assert.ok(c11.range[1] > c11.range[0]);
});

test('estimates come from the launch check fitted on reporting colleges', async () => {
  const { scoreAll } = await load();
  const { universe, facts } = fixture();
  // Outcome rises with the launch check (nwne falls as i falls), so the fitted line has a slope.
  universe.colleges.push(college(0.5, { key: 'top', nwne: 0 }), college(40, { key: 'low', nwne: 300 }));
  const r = scoreAll(universe, facts, opts);
  const est = (k) => r.colleges.find((c) => c.key === k).measures.outcome.value;
  assert.ok(r.fits.outcome);
  assert.notEqual(est('top'), est('low'));
});

test('colleges without a report do not count against a measure’s coverage', async () => {
  const { scoreAll } = await load();
  const { universe, facts } = fixture();
  for (let i = 11; i <= 30; i++) universe.colleges.push(college(i));
  const r = scoreAll(universe, facts, opts);
  assert.ok(r.used.includes('outcome') && r.used.includes('internship'));
  assert.equal(r.reporters, 10);
  assert.equal(r.colleges.length, 30);
});

test('outcome rate is shrunk toward the mean by the missing share', async () => {
  const { scoreAll } = await load();
  const { universe, facts } = fixture();
  facts.colleges.c1.report.knowledgeRate = 0.5;
  const r = scoreAll(universe, facts, opts);
  const values = Object.values(facts.colleges).map((f) => f.outcome.value);
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const c1 = r.colleges.find((c) => c.key === 'c1');
  assert.ok(Math.abs(c1.measures.outcome.adjusted - (0.5 * 0.8 + 0.5 * mean)) < 1e-9);
  assert.equal(c1.measures.outcome.value, 0.8);
});

test('sub-schools do not change college scores or ranks', async () => {
  const { scoreAll } = await load();
  const a = fixture(), b = fixture();
  b.facts.colleges.c5.schools = [{ name: 'Engineering', match: ['engineering'], outcome: { value: 0.99, quote: 'x' }, internship: { value: 0.95, quote: 'x' } }];
  const ra = scoreAll(a.universe, a.facts, opts), rb = scoreAll(b.universe, b.facts, opts);
  assert.deepEqual(rb.colleges.map((c) => [c.key, c.score, c.rank]), ra.colleges.map((c) => [c.key, c.score, c.rank]));
  const eng = rb.colleges.find((c) => c.key === 'c5').schools[0];
  assert.ok(eng.rank < rb.colleges.find((c) => c.key === 'c5').rank);
  assert.deepEqual(eng.match, ['engineering']);
});

test('job quality is a ratio: estimates and redraws are not capped at 1', async () => {
  const { scoreAll } = await load();
  const { universe, facts } = fixture();
  universe.colleges.push(college(11, { quality: null }));
  const r = scoreAll(universe, facts, opts);
  assert.ok(r.used.includes('quality'));
  const c11 = r.colleges.find((c) => c.key === 'c11');
  assert.ok(c11.estimated.includes('quality'));
  assert.ok(c11.measures.quality.value > 1);
  assert.equal(r.colleges.find((c) => c.key === 'c10').measures.quality.value, 1.1);
});

test('sub-school inherits launch and pipeline, not report figures it lacks', async () => {
  const { scoreAll } = await load();
  const { universe, facts } = fixture();
  facts.colleges.c5.schools = [
    { name: 'Engineering', match: ['engineering'], outcome: { value: 0.9, quote: 'x' }, coop: lvl(1) },
  ];
  const sub = scoreAll(universe, facts, opts).colleges.find((c) => c.key === 'c5').schools[0];
  assert.equal(sub.measures.launch.value, scoreAll(universe, facts, opts).colleges.find((c) => c.key === 'c5').measures.launch.value);
  assert.equal(sub.measures.coop.value, 1);
  assert.equal(sub.measures.funding.value, facts.colleges.c5.funding.level);
  assert.equal(sub.measures.internship, undefined);
});

test('seeded output is deterministic and ranges contain the rank', async () => {
  const { scoreAll } = await load();
  const { universe, facts } = fixture();
  const a = scoreAll(universe, facts, opts), b = scoreAll(universe, facts, opts);
  assert.deepEqual(a.colleges.map((c) => c.range), b.colleges.map((c) => c.range));
  for (const c of a.colleges) assert.ok(c.range[0] <= c.rank && c.rank <= c.range[1], c.key);
});

test('isOfficial accepts subdomains only', async () => {
  const { isOfficial } = await load();
  assert.equal(isOfficial('https://career.cornell.edu/x.pdf', 'cornell.edu'), true);
  assert.equal(isOfficial('https://cornell.edu/x', 'cornell.edu'), true);
  assert.equal(isOfficial('https://cornell.edu.evil.com/x', 'cornell.edu'), false);
  assert.equal(isOfficial('https://notcornell.edu/x', 'cornell.edu'), false);
  assert.equal(isOfficial('not a url', 'cornell.edu'), false);
  assert.equal(isOfficial('https://careers.uw.edu/x', ['washington.edu', 'uw.edu']), true);
});

test('a published rate that misses a rule is kept as partial and pulled harder to the mean', async () => {
  const { scoreAll, publishedOutcome } = await load();
  const p = publishedOutcome({ report: report({ knowledgeRate: undefined, windowMonths: undefined }), outcome: { value: 0.95, quote: 'x' } });
  assert.equal(p.partial, true);
  assert.equal(p.kr, 0.25);
  // Plans at graduation are not comparable, so the college is estimated instead.
  assert.equal(publishedOutcome({ report: report({ windowMonths: 0 }), outcome: { value: 0.68, quote: 'x' } }), null);
  const { universe, facts } = fixture();
  delete facts.colleges.c3.report.knowledgeRate;
  const c3 = scoreAll(universe, facts, opts).colleges.find((c) => c.key === 'c3');
  assert.deepEqual(c3.partial, ['outcome']);
  assert.deepEqual(c3.estimated, []);
  assert.equal(c3.measures.outcome.value, facts.colleges.c3.outcome.value);
});

test('estimates use the mean when the fitted line predicts held-out colleges no better', async () => {
  const { scoreAll } = await load();
  const { universe, facts } = fixture();
  // Outcome unrelated to the launch check: alternate high and low.
  Object.values(facts.colleges).forEach((f, i) => { f.outcome.value = i % 2 ? 0.9 : 0.8; });
  universe.colleges.push(college(11));
  const r = scoreAll(universe, facts, opts);
  assert.equal(r.fits.outcome, null);
  assert.ok(Math.abs(r.colleges.find((c) => c.key === 'c11').measures.outcome.value - 0.85) < 0.02);
});
