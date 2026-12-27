const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (mod, file) => mod._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021, esModuleInterop: true, resolveJsonModule: true } }).outputText, file);
const { rankForge, WEIGHTS, CAREER_WEIGHTS } = require('../lib/forge-ranking.ts');
const data = require('../public/data/forge-ranking.json');

const cell = (level, sd = 0.01) => ({ v: Array(5).fill(level), sd: Array(5).fill(sd), pay: [1, 1, 1, 1], est: [], work: [1, 1], above: [1, 1], workEst: false, top: 1, grads: 50, n: 100, share: 50 });
const school = (id, majors, extra = {}) => ({ id, name: `School ${id}`, city: 'X', state: 'CA', listed: true, usn: id, lac: null, usnAs: id, forbes: id, campus: 3, niche: null, top1: 0.05, stay: 0.5, price: 1, together: { pay: 0.5, work: 0.5, above: 0.5 }, majors: { all: cell(0), ...majors }, ...extra });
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

test('a school limited to one major is compared on the same scale as the rest', () => {
  const w = world([school(1, { econ: cell(10), cs: cell(12) }), school(2, { econ: cell(10), cs: cell(12) }, { usnAs: 1, usn: 1, forbes: 1 }), school(3, { econ: cell(9), cs: cell(9) })]);
  const schoolMajors = { 1: ['econ'], 2: ['cs'], 3: ['econ'] };
  const local = rankForge(w, { majors: ['econ', 'cs'], schoolMajors });
  assert.equal(byId(local, 2).parts.career, 1);
  assert.equal(byId(local, 1).parts.career, 2);
});

test('with no majors picked, limiting a one-program school to its own program changes nothing', () => {
  const real = require('../public/data/forge-ranking.json');
  const babson = real.schools.find((s) => s.name === 'Babson College');
  assert.deepEqual(rankForge(real, { schoolMajors: { [babson.id]: ['business'] } }), rankForge(real));
});

test('with no majors picked, majors where pay varies a lot count no more than the rest', () => {
  const at = (x) => cell(x);
  // Schools 1-40 teach econ and art; art pay barely differs between schools. School 41 teaches only econ.
  const broad = Array.from({ length: 40 }, (_, i) => school(i + 1, { econ: at(10 + i / 40), art: at(9 + i / 4000) }));
  const w = world([...broad, school(41, { econ: at(10 + 30.5 / 40) })]);
  const r = byId(rankForge(w), 41);
  assert.ok(Math.abs(r.parts.career - 10) <= 1, `career place ${r.parts.career}`);
});

test('with no majors picked, the range follows the majors’ own errors and joint programs count once', () => {
  const real = require('../public/data/forge-ranking.json');
  const width = (d) => rankForge(d).reduce((n, r) => n + r.range[1] - r.range[0], 0);
  const noisy = { ...real, schools: real.schools.map((s) => ({ ...s, majors: Object.fromEntries(Object.entries(s.majors).map(([k, c]) => [k, k === 'all' ? c : { ...c, sd: c.sd.map((x) => x * 10) }])) })) };
  assert.ok(width(noisy) > 2 * width(real));
  for (const s of real.schools.filter((x) => x.listed)) {
    const split = Object.entries(s.majors).reduce((n, [k, c]) => n + (k === 'all' ? 0 : c.share), 0);
    assert.ok(split <= s.majors.all.share + 1, `${s.name}: ${split} of ${s.majors.all.share}`);
  }
});

test('schools without the major never change the order of those that have it', () => {
  const real = require('../public/data/forge-ranking.json');
  const bent = { ...real, schools: real.schools.map((s) => (s.majors.nursing ? s : { ...s, majors: { ...s.majors, all: { ...s.majors.all, v: s.majors.all.v.map((x, i) => x + (s.id % 7) * (i % 2 ? 1 : -1)) } } })) };
  const has = new Set(real.schools.filter((s) => s.majors.nursing).map((s) => s.id));
  const own = (d) => rankForge(d, { majors: ['nursing'] }).filter((r) => has.has(r.id));
  assert.ok(own(real).length > 20);
  assert.deepEqual(own(bent), own(real));
});

test('a missing campus grade is estimated, keeps the split and widens the range', () => {
  const real = require('../public/data/forge-ranking.json');
  const base = rankForge(real);
  const id = base[40].id;
  const cut = rankForge({ ...real, schools: real.schools.map((s) => (s.id === id ? { ...s, campus: null } : s)) });
  const [a, b] = [base, cut].map((rows) => rows.find((r) => r.id === id));
  assert.equal(b.parts.campus, null);
  assert.ok(b.range[1] - b.range[0] > a.range[1] - a.range[0]);
  // With every grade gone the estimate is the average, so campus life can't move anyone.
  const none = rankForge({ ...real, schools: real.schools.map((s) => ({ ...s, campus: null })) });
  assert.equal(none.length, base.length);
});

test("a precise school's range still reflects its rivals' uncertainty", () => {
  const w = world(Array.from({ length: 101 }, (_, i) => school(i + 1, { econ: cell((50 - i) / 10, i === 50 ? 1e-8 : 100) }, { usnAs: null, forbes: null, campus: null })));
  const r = byId(rankForge(w, { majors: ['econ'] }), 51);
  assert.ok(r.range[0] < 49 && r.range[1] > 53, String(r.range));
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
  const mit = data.schools.find((s) => s.id === 166683);
  assert.ok(data.meta.majors.find((m) => m.key === 'cs').cip.includes('3039'));
  assert.ok(mit.majors.cs.grads > 300);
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

test('a general computing degree that is really information science counts there, not as computer science', () => {
  const { payRanking, federalResult } = require('../lib/federal-data.ts');
  const of = (id) => data.schools.find((s) => s.id === id).majors;
  const [cornell, washington, austin, berkeley] = [190415, 236948, 228778, 110635];
  for (const id of [cornell, washington]) {
    assert.ok(of(id).it.pay[1] < of(id).cs.pay[1] * 0.8, `${id}`);
    const pay = (major) => payRanking(major).find((r) => r.id === id).pay;
    assert.equal(pay('cs'), of(id).cs.pay[1]);
    assert.ok(pay('it') < pay('cs'));
  }
  // At these the same federal code is the computer science degree.
  for (const id of [austin, berkeley]) assert.ok(!data.meta.infoColleges.includes(id) && of(id).cs.grads > 400);
  const codes = (major) => federalResult({ schools: ['University of Washington'], majors: [major] }).schools[0].programs.map((p) => p.cip);
  assert.ok(!codes('cs').includes('11.01') && codes('it').includes('11.01'));
  assert.deepEqual(codes('11.01'), ['11.01']);
});

test('information science and informatics by name mean that major, not computer science', () => {
  const { picksOf } = require('../lib/forge-list.ts');
  const { cipsFor } = require('../lib/federal-data.ts');
  for (const name of ['Information Science', 'Informatics', 'Information Technology']) assert.deepEqual(picksOf(null, name).majors, ['it'], name);
  assert.deepEqual(picksOf(null, 'Computer and Information Science').majors, ['cs']);
  assert.deepEqual(picksOf(null, 'Computer Science and Information Science').majors.includes('cs'), true);
  const washington = 236948;
  for (const name of ['Informatics', 'information science', 'it']) assert.ok(cipsFor(name, washington).includes('1101'), name);
  for (const name of ['cs', 'Computer science', 'software engineering']) assert.ok(!cipsFor(name, washington).includes('1101'), name);
  assert.ok(cipsFor('software engineering').includes('1101'));
  assert.deepEqual(cipsFor('Information Science/Studies', washington), ['1104']);
});

test('a college whose only computing degree is mixed still offers computer science', () => {
  const oklahomaState = data.schools.find((s) => s.id === 207388);
  assert.ok(oklahomaState.majors.cs && !data.meta.infoColleges.includes(207388));
});

test('Cornell offers information science on its page and in recommendations', () => {
  assert.equal(require('../lib/school-detail.ts').majorFitFor(190415, 'Information Science').offered, true);
  assert.equal(require('../lib/college-recommendations.ts').majorAccess(190415, 'Information Science').offered, true);
});

test('federal searches by title stay fast and find information systems programs', () => {
  const { cipsFor, federalResult } = require('../lib/federal-data.ts');
  assert.ok(cipsFor('information systems').includes('5212'));
  const start = performance.now();
  assert.ok(federalResult({ majors: ['finance'] }).majors[0].top.length > 0);
  assert.ok(performance.now() - start < 1000);
  const washington = federalResult({ majors: ['it'], top: 100 }).majors[0].top.filter((r) => r.school === 'University of Washington');
  assert.ok(washington.some((r) => /General/.test(r.program)));
});
