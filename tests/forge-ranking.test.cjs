const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (mod, file) => mod._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021, esModuleInterop: true, resolveJsonModule: true } }).outputText, file);
const { rankForge, WEIGHTS, CAREER_WEIGHTS } = require('../lib/forge-ranking.ts');
const data = require('../public/data/forge-ranking.json');

const cell = (level, sd = 0.01) => ({ v: Array(5).fill(level), sd: Array(5).fill(sd), pay: [1, 1, 1, 1], est: [], work: [1, 1], above: [1, 1], workEst: false, top: 1, grads: 50, n: 100 });
const school = (id, majors, extra = {}) => ({ id, name: `School ${id}`, city: 'X', state: 'CA', listed: true, usn: id, lac: null, usnAs: id, forbes: id, campus: 3, niche: null, top1: 0.05, stay: 0.5, price: 1, majors: { all: cell(0), ...majors }, ...extra });
const world = (schools) => ({ meta: { corr: { payRich: 0.8, payGrowth: 0.3, richGrowth: 0.5 }, majors: [{ key: 'econ' }, { key: 'cs' }, { key: 'art' }] }, schools });
const byId = (rows, id) => rows.find((r) => r.id === id);

test('weights are 66 career, 15 campus and 19 published, and career is 20/16/16/14', () => {
  assert.deepEqual(WEIGHTS, { career: 66, campus: 15, published: 19 });
  assert.deepEqual(CAREER_WEIGHTS, { pay: 20, job: 16, rich: 16, growth: 14 });
});

test('each school is scored on its best major among the ones picked', () => {
  const w = world([school(1, { econ: cell(1), cs: cell(2) }), school(2, { econ: cell(3), cs: cell(1) }), school(3, { econ: cell(0) })]);
  const rows = rankForge(w, { majors: ['econ', 'cs'] });
  assert.equal(byId(rows, 1).major, 'cs');
  assert.equal(byId(rows, 2).major, 'econ');
  assert.equal(byId(rows, 3).major, 'econ');
  assert.equal(byId(rankForge(w, { majors: ['econ'] }), 1).major, 'econ');
});

test('majors set for one school replace the shared ones there and nowhere else', () => {
  const w = world([school(1, { econ: cell(1), cs: cell(3) }), school(2, { econ: cell(1), cs: cell(2) })]);
  const rows = rankForge(w, { majors: ['cs'], schoolMajors: { 1: ['econ'] } });
  assert.equal(byId(rows, 1).major, 'econ');
  assert.deepEqual(byId(rows, 1).ownMajors, ['econ']);
  assert.equal(byId(rows, 2).major, 'cs');
  assert.equal(byId(rows, 2).ownMajors, null);
  assert.equal(byId(rows, 2).rank, 1);
});

test('a school with none of the picked majors is listed after every school that has one', () => {
  const w = world([school(1, { econ: cell(9) }), school(2, { cs: cell(-3) }), school(3, { cs: cell(-4) })]);
  const rows = rankForge(w, { majors: ['cs'] });
  assert.equal(byId(rows, 1).rank, 3);
  assert.equal(byId(rows, 1).offersNone, true);
});

test('a school outside the list gets the place it would take and moves nobody', () => {
  const base = [school(1, { econ: cell(3) }), school(2, { econ: cell(2) }), school(3, { econ: cell(1) })];
  const before = rankForge(world(base), { majors: ['econ'] });
  const after = rankForge(world([...base, school(4, { econ: cell(2.5) }, { listed: false, usn: 2, usnAs: 2, forbes: 2 })]), { majors: ['econ'] });
  for (const id of [1, 2, 3]) assert.deepEqual(byId(after, id), byId(before, id));
  assert.equal(byId(after, 4).rank, 2);
});

test('a missing campus grade or published rank is left out, not counted as low', () => {
  const same = (extra) => [school(1, { econ: cell(1) }), school(2, { econ: cell(0) }, extra), school(3, { econ: cell(-1) })];
  const row = byId(rankForge(world(same({ campus: null, usnAs: null, forbes: null })), { majors: ['econ'] }), 2);
  assert.equal(row.rank, 2);
  assert.equal(row.parts.campus, null);
  assert.equal(row.parts.published, null);
});

test('noisier estimates give a wider range that always holds the rank', () => {
  const many = (sd) => world(Array.from({ length: 20 }, (_, i) => school(i + 1, { econ: cell(-i / 5, sd) })));
  const width = (sd) => { const r = byId(rankForge(many(sd), { majors: ['econ'] }), 10); assert.ok(r.range[0] <= r.rank && r.rank <= r.range[1]); return r.range[1] - r.range[0]; };
  assert.ok(width(1) > width(0.01));
});

test('unknown majors are ignored', () => {
  const w = world([school(1, { econ: cell(1) }), school(2, { econ: cell(0) })]);
  assert.deepEqual(rankForge(w, { majors: ['nope', '__proto__'] }), rankForge(w));
});

test('the data covers all 171 schools, Bentley included, with no reputation in the career estimates', () => {
  const listed = data.schools.filter((s) => s.listed);
  assert.equal(listed.length, 171);
  assert.ok(listed.some((s) => s.name === 'Bentley University'));
  assert.equal(new Set(data.schools.map((s) => s.id)).size, data.schools.length);
  for (const s of data.schools) for (const [k, c] of Object.entries(s.majors)) {
    assert.ok(c.v.length === 5 && c.v.every(Number.isFinite) && c.sd.every((x) => x > 0), `${s.name} ${k}`);
    assert.ok(c.pay.every((p) => p > 5000 && p < 600000), `${s.name} ${k} ${c.pay}`);
  }
  // Published ranks never reach the career part.
  const swapped = { ...data, schools: data.schools.map((s) => ({ ...s, usnAs: s.usnAs == null ? null : 200 - s.usnAs / 2, forbes: s.forbes == null ? null : 600 - s.forbes })) };
  const career = (d) => Object.fromEntries(rankForge(d, { majors: ['econ', 'cs'] }).map((r) => [r.id, r.parts.career]));
  assert.deepEqual(career(swapped), career(data));
});

test('every ranked school gets a distinct row and places 1 to 171', () => {
  for (const majors of [[], ['econ', 'business', 'cs'], ['nursing']]) {
    const rows = rankForge(data, { majors }).filter((r) => r.listed);
    assert.equal(rows.length, 171);
    assert.equal(rows[0].rank, 1);
    assert.equal(rows[0].score, 100);
    assert.ok(rows.every((r) => r.rank >= 1 && r.rank <= 171 && r.range[0] <= r.rank && r.range[1] >= r.rank));
  }
});
