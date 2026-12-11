// Server-side Scoir and Maia scattergram clients: normalizing, matching and the fixed-host fetches.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
require.extensions['.ts'] = (mod, file) => mod._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021, esModuleInterop: true, resolveJsonModule: true } }).outputText, file);
const resolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...args) { return resolve.call(this, request.startsWith('@/') ? path.join(__dirname, '..', request.slice(2)) + '.ts' : request, ...args); };

const scoir = require('../lib/scatter-platforms/scoir.ts');
const maia = require('../lib/scatter-platforms/maia.ts');
const { PlatformError } = require('../lib/scatter-platforms/http.ts');
const { roundKind } = require('../lib/scattergram-summary.ts');

const fixture = (name) => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', name), 'utf8'));
const TOKEN = 't0k';

/** A fetch stand-in that records each call and answers from `route(url, init)`. */
function recorder(route) {
  const calls = [];
  const fn = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    const out = route(String(url), init);
    const status = out && out.status ? out.status : 200;
    const body = out && 'body' in out ? out.body : out;
    return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
  };
  fn.calls = calls;
  return fn;
}

test('Scoir points normalize to results and keep their rounds', () => {
  const points = scoir.normalizeScoirPoints(fixture('scoir-assessments.json'));
  assert.deepEqual(points, [
    { sat: 1520, gpa: 3.95, result: 'Accepted', round: 'Early Decision' },
    { sat: 1450, gpa: 3.81, result: 'Denied', round: 'Regular Decision' },
    { sat: null, gpa: 3.9, result: 'Waitlisted', round: 'Regular Decision' },
    { sat: 1490, gpa: 4.1, result: 'Deferred', round: 'Early Decision II' },
    { sat: 1400, gpa: 3.7, result: 'Other', round: 'Regular Decision' },
    { sat: 1500, gpa: 3.88, result: 'Accepted', round: 'Early Action' },
  ]);
  assert.equal(roundKind('Early Decision II'), 'ed');
});

test('an empty or odd Scoir answer gives no points', () => {
  assert.deepEqual(scoir.normalizeScoirPoints([]), []);
  assert.deepEqual(scoir.normalizeScoirPoints({ message: 'no historical data' }), []);
  assert.deepEqual(scoir.normalizeScoirPoints({ items: fixture('scoir-assessments.json').slice(0, 1) }).length, 1);
});

test('pickScoirCollege refuses to guess between similar names', () => {
  const hits = [
    { scid: '111', name: 'Columbia College', state: 'SC' },
    { scid: '222', name: 'Columbia University in the City of New York', state: 'NY' },
  ];
  assert.equal(scoir.pickScoirCollege(hits, { name: 'Columbia College Chicago', state: 'IL' }), null);
  assert.equal(scoir.pickScoirCollege(hits, { name: 'Columbia University in the City of New York', state: 'NY' }), '222');
  assert.equal(scoir.pickScoirCollege(hits, { name: 'columbia college', state: null }), '111');
  assert.equal(scoir.pickScoirCollege([{ scid: '9', name: 'Cornell University', state: 'NY' }, { scid: '8', name: 'Cornell College', state: 'IA' }], { name: 'Cornell', state: 'NY' }), '9');
});

test('Scoir search reads scid and name from value and tokens', async () => {
  const f = recorder(() => [{ value: 1100516, tokens: { name: 'Cornell University', city: 'Ithaca', state: 'NY' } }, { value: '42', tokens: ['Cornell College', 'Mount Vernon', 'IA'] }]);
  const hits = await scoir.scoirSearch(TOKEN, 'Cornell', f);
  assert.deepEqual(hits, [{ scid: '1100516', name: 'Cornell University', state: 'NY' }, { scid: '42', name: 'Cornell College', state: 'IA' }]);
  assert.match(f.calls[0].url, /^https:\/\/app\.scoir\.com\/api\/university\/search\/name\/Cornell\?/);
});

test('Scoir calls send the Authentication header, never Authorization', async () => {
  const f = recorder((url) => (url.includes('class_years') ? [2024, 2025, 2026] : url.includes('historical_app_data') ? { avgGpa: 3.9, avgSat: 1510 } : fixture('scoir-assessments.json')));
  const out = await scoir.scoirScattergram(TOKEN, '12345', '1100516', f);
  for (const c of f.calls) {
    const h = new Headers(c.init.headers);
    assert.equal(h.get('authentication'), `Bearer ${TOKEN}`);
    assert.equal(h.get('authorization'), null);
    assert.equal(c.init.method || 'GET', 'GET');
  }
  const pts = f.calls.find((c) => c.url.includes('/prospects/assessments'));
  assert.match(pts.url, /^https:\/\/app\.scoir\.com\/api\/highschools\/12345\/prospects\/assessments\?/);
  assert.match(pts.url, /fromYear=2024&toYear=2026/);
  assert.deepEqual(new URL(pts.url).searchParams.getAll('applicationType'), ['']);
  assert.equal(out.points.length, 6);
  assert.deepEqual(out.averages, { gpa: 3.9, sat: 1510 });
});

test('Scoir rejects non-numeric ids before any request', async () => {
  const f = recorder(() => []);
  await assert.rejects(scoir.scoirScattergram(TOKEN, '12/../x', '1', f));
  await assert.rejects(scoir.scoirScattergram(TOKEN, '1', 'abc', f));
  assert.equal(f.calls.length, 0);
});

test('a 401 is an expired error whose message names neither the token nor the host', async () => {
  const f = recorder(() => ({ status: 401, body: 'Not Authorized' }));
  await assert.rejects(scoir.scoirSearch(TOKEN, 'Cornell', f), (e) => {
    assert.ok(e instanceof PlatformError);
    assert.equal(e.kind, 'expired');
    assert.equal(e.message.includes(TOKEN), false);
    assert.equal(e.message.includes('scoir.com'), false);
    return true;
  });
  const busy = recorder(() => ({ status: 500, body: 'not able to respond, Please try after some time' }));
  await assert.rejects(maia.maiaScattergram(TOKEN, '1', '2', 3, busy), (e) => e.kind === 'busy');
  const down = recorder(() => ({ status: 500, body: 'boom' }));
  await assert.rejects(scoir.scoirSearch(TOKEN, 'x', down), (e) => e.kind === 'unavailable');
});

test('Scoir profile finds the high school id and the student marker', async () => {
  const f = recorder(() => ({ HighSchool: { Id: 777, displayScattergrams: true }, canSeeScattergrams: true, studentUnweightedGpa: 3.9, studentWeightedGpa: 4.3, studentHighestSat: 1500 }));
  const p = await scoir.scoirProfile(TOKEN, f);
  assert.deepEqual(p, { highSchoolId: '777', canSeeScattergrams: true, student: { gpa: 3.9, wgpa: 4.3, sat: 1500 }, shape: [] });
  const off = recorder(() => ({ highSchoolId: '5', canSeeScattergrams: false }));
  assert.equal((await scoir.scoirProfile(TOKEN, off)).canSeeScattergrams, false);
});

test('Maia normalizes its scattergram answer', () => {
  assert.deepEqual(maia.normalizeMaia(fixture('maia-scattergram.json')), {
    points: [
      { sat: 1510, gpa: 3.92, result: 'Accepted', round: 'Early Decision' },
      { sat: 1430, gpa: 3.78, result: 'Denied', round: 'Regular Decision' },
      { sat: null, gpa: 3.85, result: 'Waitlisted', round: 'Regular Decision' },
    ],
    averages: { gpa: 3.88, sat: 1490 },
    student: { gpa: 3.9, wgpa: 4.3, sat: 1500 },
  });
});

test('Maia finds a college by federal id before its rate-limited name search', async () => {
  const f = recorder((url) => (url.includes('college_nid_by_unitid/166027') ? { nid: 555 } : { 0: { nid: 1, title: 'X' } }));
  assert.equal(await maia.maiaNidFor(TOKEN, { scorecardId: 166027, name: 'Harvard University' }, f), 555);
  assert.equal(f.calls.length, 1);
  assert.match(f.calls[0].url, /^https:\/\/app-www-maia\.maialearning\.com\/ajs-services\/college_nid_by_unitid\/166027$/);
  assert.equal(new Headers(f.calls[0].init.headers).get('authorization'), `Bearer ${TOKEN}`);

  const g = recorder((url) => (url.includes('unitid') ? {} : { 0: { nid: 9, title: 'Tufts University' }, 1: { nid: 10, title: 'Tufts Something' } }));
  assert.equal(await maia.maiaNidFor(TOKEN, { scorecardId: 168148, name: 'Tufts University' }, g), 9);
  assert.equal(JSON.parse(g.calls[1].init.body).search, 'Tufts University');
  const saved = recorder(() => ({}));
  assert.equal(await maia.maiaNidFor(TOKEN, { scorecardId: 1, name: 'A', nid: 77 }, saved), 77);
  assert.equal(saved.calls.length, 0);
});

test('Maia scattergram posts the same body as the bookmark', async () => {
  const f = recorder(() => fixture('maia-scattergram.json'));
  const out = await maia.maiaScattergram(TOKEN, '42', '9001', 555, f);
  const body = JSON.parse(f.calls[0].init.body);
  assert.deepEqual(body, { class_of_years: '4', app_plan: [], collegeNid: 555, type: 'sat', grading_type: 'gpa', school_id: '42', student_uid: '9001' });
  assert.equal(f.calls[0].init.method, 'POST');
  assert.equal(out.points.length, 3);
});

test('a 403 means scattergrams are off for the school, not an expired sign-in', async () => {
  const f = recorder(() => ({ status: 403, body: 'Forbidden' }));
  await assert.rejects(scoir.scoirSearch(TOKEN, 'Cornell', f), (e) => e.kind === 'forbidden');
});

test('rows Scoir sends in a shape Forge cannot read are an error, not "no applicants"', () => {
  assert.throws(() => scoir.normalizeScoirPoints([{ foo: 1 }, { bar: 2 }]), (e) => e instanceof PlatformError && e.kind === 'unavailable');
  assert.throws(() => scoir.normalizeScoirPoints({ weird: { nested: true } }), (e) => e.kind === 'unavailable');
  assert.deepEqual(scoir.normalizeScoirPoints({ message: 'No historical data' }), []);
  assert.deepEqual(scoir.normalizeScoirPoints(null), []);
});

test('class years that fail to load fall back to recent years; an assessments 404 is empty', async () => {
  const f = recorder((url) => (url.includes('class_years') ? { status: 500, body: 'x' } : url.includes('historical_app_data') ? {} : fixture('scoir-assessments.json')));
  const out = await scoir.scoirScattergram(TOKEN, '1', '2', f);
  assert.equal(out.points.length, 6);
  const missing = recorder((url) => (url.includes('/prospects/assessments') ? { status: 404, body: '' } : url.includes('class_years') ? [2025] : {}));
  assert.deepEqual((await scoir.scoirScattergram(TOKEN, '1', '2', missing)).points, []);
});

test('Maia refresh posts the refresh token to the fixed jwt-refresh URL and returns both new tokens', async () => {
  const jwt = (n) => `aaa.${n}bb.ccc`;
  const f = recorder(() => ({ access_token: jwt('new'), refresh_token: jwt('next') }));
  const out = await maia.maiaRefresh(jwt('old'), f);
  assert.deepEqual(out, { token: jwt('new'), refreshToken: jwt('next') });
  assert.equal(f.calls[0].url, 'https://app-www-maia.maialearning.com/ajs-services/user/jwt-refresh?skipAuthorization=true');
  assert.equal(f.calls[0].init.method, 'POST');
  assert.deepEqual(JSON.parse(f.calls[0].init.body), { refresh_token: jwt('old') });
  assert.equal(JSON.stringify(f.calls[0].init.headers).toLowerCase().includes('authorization'), false);
  const wrapped = recorder(() => ({ data: { access_token: jwt('w'), refresh_token: jwt('x') } }));
  assert.deepEqual(await maia.maiaRefresh(jwt('old'), wrapped), { token: jwt('w'), refreshToken: jwt('x') });
});

test('a Maia refresh that is refused or unreadable means the sign-in is gone', async () => {
  await assert.rejects(maia.maiaRefresh('aaa.bbb.ccc', recorder(() => ({ status: 401, body: 'no' }))), (e) => e.kind === 'expired');
  await assert.rejects(maia.maiaRefresh('aaa.bbb.ccc', recorder(() => ({ status: 400, body: 'bad token' }))), (e) => e.kind === 'expired');
  await assert.rejects(maia.maiaRefresh('aaa.bbb.ccc', recorder(() => ({ access_token: 'not a jwt' }))), (e) => e.kind === 'expired');
  await assert.rejects(maia.maiaRefresh('aaa.bbb.ccc', recorder(() => ({ status: 503, body: 'down' }))), (e) => e.kind === 'busy');
});

test('the Scoir profile is read wherever Scoir nests the school and the student record', async () => {
  const nested = { record: { Profile: { studentUnweightedGpa: 3.81, studentHighestSat: 1490 }, HighSchool: { Id: 777, displayScattergrams: true } } };
  const p = await scoir.scoirProfile(TOKEN, recorder(() => nested));
  assert.equal(p.highSchoolId, '777');
  assert.equal(p.canSeeScattergrams, true);
  assert.deepEqual(p.student, { gpa: 3.81, wgpa: null, sat: 1490 });
  const flat = await scoir.scoirProfile(TOKEN, recorder(() => ({ user: { high_school_id: '888' } })));
  assert.equal(flat.highSchoolId, '888');
  const camel = await scoir.scoirProfile(TOKEN, recorder(() => ({ data: { student: { highSchool: { id: 999 } } } })));
  assert.equal(camel.highSchoolId, '999');
  const off = await scoir.scoirProfile(TOKEN, recorder(() => ({ record: { HighSchool: { Id: 1, displayScattergrams: false } } })));
  assert.equal(off.canSeeScattergrams, false);
});

test('a Scoir profile without a school id reports its field names, never values', async () => {
  const p = await scoir.scoirProfile(TOKEN, recorder(() => ({ record: { FirstName: 'Secret', Nested: { Email: 'x@y.z' } } })));
  assert.equal(p.highSchoolId, null);
  assert.deepEqual(p.shape, ['record', 'record.FirstName', 'record.Nested', 'record.Nested.Email']);
  assert.equal(JSON.stringify(p.shape).includes('Secret'), false);
});

test('Scoir connect reads the school from /api/user, as Scoir\'s own app does', async () => {
  const f = recorder((url) => (url.endsWith('/api/user')
    ? { canSeeScattergrams: true, HighSchool: { Id: 4321, displayScattergrams: true, SchoolName: 'Test HS' } }
    : { Id: 1, Academics: { UnweightedGPA: 3.72, WeightedGPA: 4.1 } }));
  const p = await scoir.scoirProfile(TOKEN, f);
  assert.equal(p.highSchoolId, '4321');
  assert.equal(p.canSeeScattergrams, true);
  assert.deepEqual(p.student, { gpa: 3.72, wgpa: 4.1, sat: null });
  assert.ok(f.calls.some((c) => c.url === 'https://app.scoir.com/api/user'));
  const off = recorder((url) => (url.endsWith('/api/user') ? { canSeeScattergrams: false, HighSchool: { Id: 4321, displayScattergrams: true } } : {}));
  assert.equal((await scoir.scoirProfile(TOKEN, off)).canSeeScattergrams, false);
});

test('Scoir rows use the unweighted GPA and displayType round, and never keep names', () => {
  const pts = scoir.normalizeScoirPoints([
    { id: 1, gpa: 4.4, gpau: 3.9, sat: 1500, act: 0, systemState: 'accepted_state', accepted: true, displayType: 'Early Decision', studentName: 'Someone' },
    { id: 2, gpa: 4.0, gpau: 3.6, sat: 1350, systemState: 'denied_state', displayType: 'Regular Decision', studentName: 'Someone Else' },
  ]);
  assert.deepEqual(pts, [
    { sat: 1500, gpa: 3.9, result: 'Accepted', round: 'Early Decision' },
    { sat: 1350, gpa: 3.6, result: 'Denied', round: 'Regular Decision' },
  ]);
  assert.equal(JSON.stringify(pts).includes('Someone'), false);
});

test('Scoir averages use the unweighted GPA even when the weighted one comes first', async () => {
  const f = recorder((url) => (url.includes('class_years') ? [2025] : url.includes('historical_app_data')
    ? { Years: [], Overall: { Applied: 10, Accepted: 4, AverageSAT: 1480, AverageACT: 33, AverageWeightedGPA: 4.3, AverageUnweightedGPA: 3.85 } }
    : [{ gpau: 3.9, sat: 1500, systemState: 'accepted_state' }]));
  const out = await scoir.scoirScattergram(TOKEN, '1', '2', f);
  assert.deepEqual(out.averages, { gpa: 3.85, sat: 1480 });
});

test('Scoir school ids can be hex or UUID strings, and anything path-unsafe is refused', async () => {
  for (const id of ['5f2a9c0e1b3d4e5f6a7b8c9d', '0d3f6a2e-8b1c-4c7e-9a5d-2f4e6b8c0a1d', 4321]) {
    const f = recorder((url) => (url.endsWith('/api/user') ? { canSeeScattergrams: true, HighSchool: { Id: id } } : {}));
    assert.equal((await scoir.scoirProfile(TOKEN, f)).highSchoolId, String(id));
  }
  for (const bad of ['../admin', 'a/b', 'x?y=1', '', 'a'.repeat(80)]) {
    const f = recorder((url) => (url.endsWith('/api/user') ? { HighSchool: { Id: bad } } : {}));
    assert.equal((await scoir.scoirProfile(TOKEN, f)).highSchoolId, null);
  }
  const f = recorder((url) => (url.includes('class_years') ? [2025] : []));
  await scoir.scoirScattergram(TOKEN, '5f2a9c0e1b3d4e5f6a7b8c9d', '1100516', f);
  assert.ok(f.calls.some((c) => c.url.includes('/api/highschools/5f2a9c0e1b3d4e5f6a7b8c9d/prospects/assessments')));
});

test('Scoir points come from the Applications envelope with Scoir\'s own field names', () => {
  const raw = { Total: 3, ResultsUnderThreshold: false, Applications: [
    { Id: 'a', FirstName: 'Some', LastName: 'One', UnweightedGPA: 3.9, WeightedGPA: 4.4, HighestSAT: 1480, HighestComboSAT: 1500, HighestACT: 0, SystemState: 'accepted_state', Accepted: true, Type: 'Early Decision' },
    { Id: 'b', UnweightedGPA: 3.6, WeightedGPA: 4.0, HighestSAT: 1350, HighestComboSAT: 0, SystemState: 'denied_state', Type: 'Regular Decision' },
    { Id: 'c', UnweightedGPA: 3.8, HighestSAT: 1400, SystemState: 'waitlisted_state', WaitListed: true, DeadlineClassification: 'Regular Decision' },
  ] };
  const pts = scoir.normalizeScoirPoints(raw);
  assert.deepEqual(pts, [
    { sat: 1500, gpa: 3.9, result: 'Accepted', round: 'Early Decision' },
    { sat: 1350, gpa: 3.6, result: 'Denied', round: 'Regular Decision' },
    { sat: 1400, gpa: 3.8, result: 'Waitlisted', round: 'Regular Decision' },
  ]);
  assert.equal(JSON.stringify(pts).includes('Some'), false);
  assert.deepEqual(scoir.normalizeScoirPoints({ Total: 0, ResultsUnderThreshold: true, Applications: [] }), []);
  assert.deepEqual(scoir.normalizeScoirPoints({ Total: 0, Applications: null }), []);
});

test('Scoir points ask for every application type, the way Scoir\'s app does', async () => {
  const f = recorder((url) => (url.includes('class_years') ? [2024, 2026] : { Applications: [] }));
  await scoir.scoirScattergram(TOKEN, '5f2a9c0e1b3d4e5f6a7b8c9d', '1100516', f);
  const u = new URL(f.calls.find((c) => c.url.includes('/prospects/assessments')).url);
  assert.deepEqual(u.searchParams.getAll('applicationType'), ['']);
  assert.equal(u.searchParams.get('fromYear'), '2024');
});

test('Scoir names match through Forge spellings like "--Ann Arbor" and ", College Park"', () => {
  const hit = (scid, name, state) => ({ scid, name, state });
  assert.equal(scoir.pickScoirCollege([hit('1', 'University of Michigan', 'MI'), hit('2', 'Michigan State University', 'MI')], { name: 'University of Michigan--Ann Arbor', state: 'MI' }), '1');
  assert.equal(scoir.pickScoirCollege([hit('3', 'University of Maryland', 'MD')], { name: 'University of Maryland, College Park', state: 'MD' }), '3');
  assert.equal(scoir.pickScoirCollege([hit('4', 'The University of Texas at Austin', 'TX')], { name: 'The University of Texas--Austin', state: 'TX' }), '4');
  assert.equal(scoir.pickScoirCollege([hit('5', 'Purdue University', 'IN'), hit('6', 'Purdue University Northwest', 'IN')], { name: 'Purdue University--Main Campus', state: 'IN' }), '5');
});

test('Scoir failures say which step and status for the logs, never ids, names or the token', async () => {
  const f = recorder((url) => (url.includes('class_years') ? [2025] : url.includes('assessments') ? { status: 400, body: 'bad' } : {}));
  await assert.rejects(scoir.scoirScattergram(TOKEN, '5f2a9c0e1b3d4e5f6a7b8c9d', '1100516', f), (e) => {
    assert.equal(e.kind, 'unavailable');
    assert.equal(e.detail, 'highschools/{id}/prospects/assessments: status 400');
    return true;
  });
  const g = recorder((url) => (url.includes('class_years') ? [2025] : url.includes('assessments') ? { Rows: [{ FirstName: 'Pat', Score: 1 }], Meta: { x: 1 } } : {}));
  await assert.rejects(scoir.scoirScattergram(TOKEN, '5f2a9c0e1b3d4e5f6a7b8c9d', '1100516', g), (e) => {
    assert.match(e.detail, /points shape/);
    assert.match(e.detail, /Rows/);
    assert.equal(/Pat|5f2a9c|1100516/.test(e.detail), false);
    assert.equal(e.detail.includes(TOKEN), false);
    return true;
  });
});

test('Scoir class years follow Scoir\'s own rule: ScatterStartYear up to the current seniors, seniors only when included', async () => {
  assert.deepEqual(scoir.scoirYears({ ScatterStartYear: 2024, CurrentSeniorYear: 2027, IncludeSeniorsInScattergram: false }, [2019, 2020, 2027, 2028]), { from: 2024, to: 2026 });
  assert.deepEqual(scoir.scoirYears({ ScatterStartYear: 2024, CurrentSeniorYear: 2027, IncludeSeniorsInScattergram: true }, []), { from: 2024, to: 2027 });
  assert.deepEqual(scoir.scoirYears({ ScatterStartYear: 0, CurrentSeniorYear: 2027 }, [2021, 2022]), { from: 2021, to: 2026 });
  assert.equal(scoir.scoirYears({ ScatterStartYear: 2027, CurrentSeniorYear: 2027 }, []), null);
  assert.equal(scoir.scoirYears(null, [2024]), undefined);

  const f = recorder((url) => (url.endsWith('/api/user') ? { HighSchool: { Id: 'abc12345', ScatterStartYear: 2024, CurrentSeniorYear: 2027, IncludeSeniorsInScattergram: false } }
    : url.includes('class_years') ? [2019, 2027, 2028] : { Applications: [] }));
  await scoir.scoirScattergram(TOKEN, 'abc12345', '1100516', f);
  const u = new URL(f.calls.find((c) => c.url.includes('/prospects/assessments')).url);
  assert.equal(u.searchParams.get('fromYear'), '2024');
  assert.equal(u.searchParams.get('toYear'), '2026');
});

test('a Scoir lookup returns the student\'s own marker from /api/user, superscored like Scoir\'s chart', async () => {
  const user = { HighestSAT: 1430, HighestComboSAT: 1450, Profile: { Academics: { UnweightedGPA: 3.97, WeightedGPA: 4.3 } }, HighSchool: { Id: 'abc12345', ScatterStartYear: 2024, CurrentSeniorYear: 2027 } };
  const f = recorder((url) => (url.endsWith('/api/user') ? user : url.includes('class_years') ? [2024] : { Applications: [] }));
  const out = await scoir.scoirScattergram(TOKEN, 'abc12345', '1100516', f);
  assert.deepEqual(out.student, { gpa: 3.97, wgpa: 4.3, sat: 1450 });
  const none = recorder((url) => (url.endsWith('/api/user') ? { HighSchool: { Id: 'abc12345' } } : url.includes('class_years') ? [2024] : { Applications: [] }));
  assert.equal((await scoir.scoirScattergram(TOKEN, 'abc12345', '1100516', none)).student, null);
});

test('a busy Scoir answer is retried once after a short pause', async () => {
  let n = 0;
  const f = recorder(() => (n++ === 0 ? { status: 429, body: 'Too many' } : [{ value: '1100516', tokens: ['Cornell University', 'Ithaca', 'NY'] }]));
  const hits = await scoir.scoirSearch(TOKEN, 'Cornell University', f);
  assert.equal(hits.length, 1);
  assert.equal(f.calls.length, 2);
  const always = recorder(() => ({ status: 503, body: 'down' }));
  await assert.rejects(scoir.scoirSearch(TOKEN, 'Cornell University', always), (e) => e.kind === 'busy');
  assert.equal(always.calls.length, 2);
});
