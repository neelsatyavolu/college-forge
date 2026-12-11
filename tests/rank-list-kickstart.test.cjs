const test = require('node:test');
const assert = require('node:assert/strict');
const { rankList, rankSummary, WEIGHTS: W } = require('../public/hub/rank-list.js');
const { schools } = require('../public/data/career-ranking.json');

const wavg = (...p) => { const h = p.filter(([r, w]) => r != null && w); return h.reduce((a, [r, w]) => a + r * w, 0) / h.reduce((a, [, w]) => a + w, 0); };
// A made-up Kickstart list: the career file's schools in Forbes order, under their full names, so it tracks the other lists.
const kick = [...schools].sort((a, b) => (a.forbes || 999) - (b.forbes || 999))
  .map((s, i) => ({ name: s.full, rank: i + 1, schools: [] }));
const cornellFull = schools.find((s) => /^Cornell/.test(s.full)).full;
const withSub = kick.map((k) => (k.name === cornellFull ? { ...k, schools: [{ name: 'Engineering', rank: 2, match: ['engineering'] }] } : k));

test('Kickstart counts at weight 1', () => {
  assert.equal(W.kickstart, 1);
});

test('the Kickstart rank joins the average at the national rank of the same standing', () => {
  const [r] = rankList([{ id: 'c', name: 'Cornell University' }], schools, null, null, null, kick);
  const k = r.ranks.kickstart;
  assert.equal(k.rank, kick.find((x) => x.name === cornellFull).rank);
  assert.equal(k.school, null);
  assert.ok(k.national > 0);
  const c = r.ranks;
  assert.equal(r.avg, wavg([c.usnNational, W.usn], [c.niche, W.niche], [c.forbes, W.forbes], [k.national, W.kickstart]));
  assert.match(rankSummary(c).text, /Kickstart #\d+/);
});

test('a sub-school counts when the app’s major is housed there', () => {
  const [eng] = rankList([{ id: 'c', name: 'Cornell University', majors: ['Mechanical Engineering'] }], schools, null, null, null, withSub);
  assert.equal(eng.ranks.kickstart.rank, 2);
  assert.equal(eng.ranks.kickstart.school, 'Engineering');
  const [arts] = rankList([{ id: 'c', name: 'Cornell University', majors: ['History'] }], schools, null, null, null, withSub);
  assert.equal(arts.ranks.kickstart.school, null);
});

test('kickstart toggle changes nothing for uncovered apps', () => {
  const apps = [{ id: 'u', name: 'Unknown College of Nowhere' }, { id: 'g', name: 'Gotham University' }];
  const off = rankList(apps, schools), on = rankList(apps, schools, null, null, null, kick);
  assert.deepEqual(on.map((r) => [r.app.id, r.avg]), off.map((r) => [r.app.id, r.avg]));
  assert.ok(on.every((r) => r.ranks.kickstart == null));
});

test('without a Kickstart list the average is unchanged', () => {
  const [a] = rankList([{ id: 'c', name: 'Cornell University' }], schools);
  const [b] = rankList([{ id: 'c', name: 'Cornell University' }], schools, null, null, null, null);
  assert.equal(a.ranks.kickstart, null);
  assert.equal(a.avg, b.avg);
});
