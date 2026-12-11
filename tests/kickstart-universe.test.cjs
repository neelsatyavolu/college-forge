const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const load = () => import(pathToFileURL(path.join(__dirname, '../scripts/kickstart/universe.mjs')).href);
const loadCsv = () => import(pathToFileURL(path.join(__dirname, '../scripts/kickstart/build-universe.mjs')).href);

test('selectUniverse keeps national <= 100 and liberal arts <= 50, ties included', async () => {
  const { selectUniverse } = await load();
  const official = { lists: {
    usn: [{ rank: 1, name: 'A U' }, { rank: 100, name: 'B U' }, { rank: 100, name: 'C U' }, { rank: 101, name: 'D U' }],
    lac: [{ rank: 50, name: 'E College' }, { rank: 51, name: 'F College' }],
  } };
  const u = selectUniverse(official);
  assert.deepEqual(u.map((e) => e.name), ['A U', 'B U', 'C U', 'E College']);
  assert.equal(u[3].list, 'lac');
  assert.equal(u[0].key, 'a-u');
});

test('matches campus names', async () => {
  const { matchScorecard } = await load();
  const rows = [
    { UNITID: '1', INSTNM: 'University of Michigan-Ann Arbor', STABBR: 'MI', MAIN: '1' },
    { UNITID: '2', INSTNM: 'University of Michigan-Dearborn', STABBR: 'MI', MAIN: '0' },
    { UNITID: '3', INSTNM: 'Ohio State University-Main Campus', STABBR: 'OH', MAIN: '1' },
    { UNITID: '4', INSTNM: 'Miami University-Oxford', STABBR: 'OH', MAIN: '1' },
  ];
  assert.equal(matchScorecard({ key: 'm', name: 'University of Michigan', state: 'MI' }, rows).UNITID, '1');
  assert.equal(matchScorecard({ key: 'o', name: 'The Ohio State University', state: 'OH' }, rows).UNITID, '3');
  assert.equal(matchScorecard({ key: 'x', name: 'Miami University', state: 'OH' }, rows), null);
  assert.equal(matchScorecard({ key: 'x', name: 'Miami University', state: 'OH' }, rows, { x: 4 }).UNITID, '4');
});

test('domainOf strips scheme, www and path', async () => {
  const { domainOf } = await load();
  assert.equal(domainOf('www.cornell.edu/'), 'cornell.edu');
  assert.equal(domainOf('https://www.umich.edu/x'), 'umich.edu');
  assert.equal(domainOf('newbrunswick.rutgers.edu'), 'rutgers.edu');
  assert.equal(domainOf(''), null);
});

test('readCsv handles quoted commas', async () => {
  const { readCsv } = await loadCsv();
  const rows = readCsv('A,B,C\n1,"x, y",3\r\n4,5,6\n', ['A', 'B']);
  assert.deepEqual(rows, [{ A: '1', B: 'x, y' }, { A: '4', B: '5' }]);
});

test('job quality compares each major with the national median for that major', async () => {
  const { jobQuality } = await import(pathToFileURL(path.join(__dirname, '../scripts/kickstart/universe.mjs')).href);
  const row = (id, cip, e1, n = 10) => ({ UNITID: id, CIPCODE: cip, CREDLEV: '3', EARN_MDN_1YR: String(e1), EARN_COUNT_WNE_1YR: String(n), EARN_MDN_4YR: '', EARN_COUNT_WNE_4YR: '' });
  // Five colleges in each major; English pays less than engineering everywhere.
  const rows = [1, 2, 3, 4, 5].flatMap((i) => [row(i, '2301', 30000 + i * 1000), row(i, '1409', 70000 + i * 1000)]);
  rows.push({ ...row(9, '2301', 99999), CREDLEV: '5' }); // graduate programs are ignored
  const q = jobQuality(rows);
  // College 3 is at the median in both majors.
  assert.equal(q.get('3').value, 1);
  // College 5 is above the median in both, by more in English (35k vs 33k) than in engineering (75k vs 73k).
  assert.ok(q.get('5').value > 1 && q.get('5').value < 35 / 33);
  assert.ok(q.get('1').value < 1);
  assert.equal(q.get('9'), undefined);
  // A college of all-English majors at the median scores the same as one of engineers at the median.
  const only = jobQuality([...rows, row(7, '2301', 33000), row(8, '1409', 73000)]);
  assert.equal(only.get('7').value, only.get('8').value);
});
