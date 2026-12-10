const test = require('node:test');
const assert = require('node:assert/strict');
const { chanceOrder } = require('../public/hub/rank-list.js');

const row = (id, avg, stage) => ({ app: { id, name: id, stage }, avg });

test('rank and chances: average rank divided by the chance, best first', () => {
  const rows = [row('reach', 5, 'waiting'), row('match', 30, 'waiting'), row('safety', 120, 'working')];
  const odds = { reach: 4, match: 60, safety: 95 };
  const out = chanceOrder(rows, (app) => odds[app.id]);
  // 5/0.04 = 125, 30/0.6 = 50, 120/0.95 ≈ 126.3
  assert.deepEqual(out.map((r) => r.app.id), ['match', 'reach', 'safety']);
  assert.equal(out[0].chance, 60);
  assert.equal(out[0].score, 50);
});

test('an admission counts as a 100% chance; denials, missing estimates and unranked schools go last', () => {
  const rows = [row('denied', 3, 'denied'), row('none', 10, 'waiting'), row('unranked', null, 'waiting'), row('in', 40, 'admitted'), row('est', 20, 'waiting')];
  const odds = { denied: 50, est: 25, unranked: 90 };
  const out = chanceOrder(rows, (app) => odds[app.id]);
  assert.deepEqual(out.map((r) => r.app.id), ['in', 'est', 'none', 'denied', 'unranked']);
  assert.equal(out[0].chance, 100);
  assert.equal(out[2].score, null);
});

test('the input rows are left as they were', () => {
  const rows = [row('a', 10, 'waiting')];
  chanceOrder(rows, () => 50);
  assert.deepEqual(Object.keys(rows[0]), ['app', 'avg']);
});
