const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const load = () => import(pathToFileURL(path.join(__dirname, '../scripts/kickstart/check.mjs')).href);
const universe = require('../scripts/kickstart/universe.json');
const facts = require('../scripts/kickstart/facts.json');
const ranking = require('../public/data/kickstart-ranking.json');
const byKey = Object.fromEntries(universe.colleges.map((c) => [c.key, c]));

test('every fact belongs to a college in the universe', () => {
  for (const k of Object.keys(facts.colleges)) assert.ok(byKey[k], k);
});

test('every source is the college’s own site or linked from it', async () => {
  const { sourceChecks } = await load();
  for (const [k, f] of Object.entries(facts.colleges)) {
    const c = byKey[k];
    for (const s of sourceChecks(f, [c.domain, ...(c.aliases || [])])) assert.ok(s.ok, `${k} ${s.where}: ${s.url}`);
  }
});

test('every rate is shown by its quote, and every level is a known level', async () => {
  const { rateBacked } = await load();
  for (const [k, f] of Object.entries(facts.colleges)) {
    for (const fig of [f.outcome, f.internship, ...(f.schools || []).flatMap((s) => [s.outcome, s.internship])].filter(Boolean)) {
      assert.ok(fig.value >= 0 && fig.value <= 1, k);
      assert.ok(rateBacked(fig), `${k}: ${fig.value} not in "${fig.quote}"`);
    }
    for (const l of [f.coop, f.funding].filter(Boolean)) {
      assert.ok([0, 0.5, 1].includes(l.level), k);
      assert.ok(l.url, k);
      if (l.level > 0) assert.ok(l.quote, `${k}: a program level needs a quote`);
    }
  }
});

test('the published ranking ranks every college once', () => {
  assert.equal(ranking.colleges.length, universe.colleges.length);
  assert.equal(new Set(ranking.colleges.map((c) => c.key)).size, ranking.colleges.length);
  for (const c of ranking.colleges) assert.ok(c.range[0] <= c.rank && c.rank <= c.range[1], c.key);
});

test('quote and rate checks', async () => {
  const { quoteHasRate, rateParts, rateBacked, checkFact } = await load();
  assert.equal(quoteHasRate('93% of the class', 0.93), true);
  assert.equal(quoteHasRate('93.4% of the class', 0.934), true);
  assert.equal(quoteHasRate('83% of the class', 0.93), false);
  assert.equal(quoteHasRate('Ninety-five percent of graduates', 0.95), true);
  assert.equal(quoteHasRate('Eighty-seven percent of students', 0.87), true);
  assert.equal(quoteHasRate('Seventy percent of students', 0.7), true);
  assert.equal(quoteHasRate('Ninety-five percent of graduates', 0.9), false);
  assert.deepEqual(rateParts('72% were employed 24% were in graduate school', 0.96), [72, 24]);
  assert.deepEqual(rateParts('Seeking: 2%', 0.98), [100, -2]);
  assert.equal(rateBacked({ value: 0.96, quote: '72% employed, 24% grad school', parts: [72, 24] }), true);
  assert.equal(rateBacked({ value: 0.96, quote: '72% employed', parts: [72, 24] }), false);
  assert.equal(checkFact('<p>93%  of the  Class</p>', '93% of the class'), 'ok');
  assert.equal(checkFact('93% of the\nClass', '93% of the class'), 'ok');
  assert.equal(checkFact('Placed: 93 %', '93% of the class'), 'number');
  assert.equal(checkFact('91% of the class', '93% of the class'), 'changed');
});
