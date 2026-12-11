// Looking up any college's scattergram live from a connected Scoir or Maia account.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
require.extensions['.ts'] = (mod, file) => mod._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021, esModuleInterop: true, resolveJsonModule: true } }).outputText, file);
const resolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...args) {
  if (request.startsWith('@/')) {
    const base = path.join(__dirname, '..', request.slice(2));
    return resolve.call(this, fs.existsSync(base + '.ts') ? base + '.ts' : base, ...args);
  }
  return resolve.call(this, request, ...args);
};

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cf-scatter-live-'));
process.env.CF_DATA_DIR = dir;
delete process.env.BLOB_READ_WRITE_TOKEN;
process.env.FORGE_TOKEN_KEY = Buffer.alloc(32, 3).toString('base64');

const { NextRequest } = require('next/server');
const store = require('../lib/store.ts');
const conn = require('../lib/scatter-connection.ts');
const live = require('../lib/scatter-live.ts');
const route = require('../app/api/workspace/scattergrams/lookup/route.ts');

const DAY = 86400000;
const TOKEN = 'scoir-live-token-abcdefghijklmnop';
let n = 0;
const wsId = () => `live-ws-${++n}-abcdef`;
// Each test runs far apart in simulated time so the per-second limit never carries over.
let clock = Date.UTC(2026, 11, 10);
const tick = () => (clock += 2 * 3600 * 1000);

async function connect(ws, platform = 'scoir', now = clock) {
  await conn.saveConnection(ws, { platform, token: TOKEN, schoolId: '4242', studentUid: platform === 'maia' ? '9001' : null, connectedAt: now - 1000, expiresAt: now + 20 * DAY, student: { gpa: 3.9, wgpa: null, sat: 1500 } });
}

async function withFetch(handler, run) {
  const real = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    const out = handler(String(url), init);
    const status = out && out.status ? out.status : 200;
    const body = out && 'body' in out ? out.body : out;
    return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
  };
  try { return await run(calls); } finally { globalThis.fetch = real; }
}

const scoirApi = (hits = [{ value: 1100516, tokens: { name: 'Cornell University', state: 'NY' } }]) => (url) => {
  if (url.includes('/university/search/name/')) return hits;
  if (url.includes('class_years')) return [2024, 2025, 2026];
  if (url.includes('historical_app_data')) return { avgGpa: 3.95 };
  return [{ gpa: 3.95, sat: 1520, systemState: 'accepted_state', round: 'Early Decision' }, { gpa: 3.7, sat: 1400, systemState: 'denied_state', round: 'Regular Decision' }];
};

test('a Scoir lookup saves the college with its scid, then reuses the scid', async () => {
  const ws = wsId();
  const now = tick();
  await connect(ws, 'scoir', now);
  await withFetch(scoirApi(), async (calls) => {
    const r = await live.fetchLive(ws, 'cornell-university', { now });
    assert.equal(r.ok, true);
    assert.equal(r.cached, false);
    assert.equal(r.college.source, 'scoir');
    assert.equal(r.college.platformId, '1100516');
    assert.equal(r.college.n, 2);
    assert.ok(calls.some((c) => c.url.includes('/search/name/')));
    calls.length = 0;
    const again = await live.fetchLive(ws, 'cornell-university', { now: now + 5000, refresh: true });
    assert.equal(again.ok, true);
    assert.equal(calls.some((c) => c.url.includes('/search/name/')), false);
  });
  const saved = JSON.parse(await store.readScattergramText(ws));
  assert.equal(saved.activeSource, 'scoir');
  assert.deepEqual(saved.students.scoir, { gpa: 3.9, wgpa: null, sat: 1500 });
});

test('a college fetched in the last week comes from storage unless refreshed', async () => {
  const ws = wsId();
  const now = tick();
  await connect(ws, 'scoir', now);
  await withFetch(scoirApi(), () => live.fetchLive(ws, 'cornell-university', { now }));
  await withFetch(scoirApi(), async (calls) => {
    const r = await live.fetchLive(ws, 'cornell-university', { now: now + 6 * DAY });
    assert.equal(r.ok, true);
    assert.equal(r.cached, true);
    assert.equal(calls.length, 0);
  });
});

test('an expired sign-in deletes the connection and asks to reconnect', async () => {
  const ws = wsId();
  const now = tick();
  await connect(ws, 'scoir', now);
  await withFetch(() => ({ status: 401, body: 'Not Authorized' }), async () => {
    const r = await live.fetchLive(ws, 'cornell-university', { now });
    assert.deepEqual({ ok: r.ok, error: r.error, platform: r.platform }, { ok: false, error: 'reconnect', platform: 'scoir' });
  });
  assert.equal(await conn.loadConnection(ws, now), null);
});

test('a second lookup within a second waits its turn instead of failing; only the hourly cap refuses', async () => {
  const ws = wsId();
  const now = tick();
  await connect(ws, 'scoir', now);
  await withFetch(scoirApi(), async () => {
    assert.equal((await live.fetchLive(ws, 'cornell-university', { now })).ok, true);
    const started = Date.now();
    const second = await live.fetchLive(ws, 'cornell-university', { now: now + 300, refresh: true });
    assert.equal(second.error, undefined);
    assert.ok(Date.now() - started >= 500, 'waited for the next second');
  });
  const ws2 = wsId();
  await connect(ws2, 'scoir', now);
  const store = require('../lib/rate-limit.ts');
  for (let i = 0; i < live.PER_HOUR; i++) await store.allow(`scatter-live:${ws2}:h`, live.PER_HOUR, 60 * 60 * 1000, now);
  await withFetch(scoirApi(), async () => {
    assert.equal((await live.fetchLive(ws2, 'cornell-university', { now: now + 5000 })).error, 'rate_limited');
  });
});

test('an ambiguous Scoir name returns candidates and saves nothing', async () => {
  const ws = wsId();
  const now = tick();
  await connect(ws, 'scoir', now);
  const hits = [{ value: 1, tokens: { name: 'Columbia College', state: 'SC' } }, { value: 2, tokens: { name: 'Columbia College', state: 'MO' } }];
  await withFetch(scoirApi(hits), async () => {
    const r = await live.fetchLive(ws, 'columbia-university', { now });
    assert.equal(r.ok, false);
    assert.equal(r.error, 'not_found');
    assert.deepEqual(r.candidates, [{ scid: '1', name: 'Columbia College', state: 'SC' }, { scid: '2', name: 'Columbia College', state: 'MO' }]);
  });
  assert.equal(await store.readScattergramText(ws), null);
});

test('picking a candidate scid fetches that college', async () => {
  const ws = wsId();
  const now = tick();
  await connect(ws, 'scoir', now);
  await withFetch(scoirApi([]), async (calls) => {
    const r = await live.fetchLive(ws, 'columbia-university', { now, scid: '777' });
    assert.equal(r.ok, true);
    assert.equal(r.college.platformId, '777');
    assert.equal(calls.some((c) => c.url.includes('/search/name/')), false);
  });
});

test('unknown colleges and missing connections get plain errors', async () => {
  const ws = wsId();
  const now = tick();
  assert.equal((await live.fetchLive(ws, 'cornell-university', { now })).error, 'not_connected');
  await connect(ws, 'scoir', now);
  assert.equal((await live.fetchLive(ws, 'no-such-college-xyz', { now })).error, 'unknown_college');
});

test('a Maia lookup uses the federal id and the stored school', async () => {
  const ws = wsId();
  const now = tick();
  await connect(ws, 'maia', now);
  await withFetch((url, init) => {
    if (url.includes('college_nid_by_unitid/')) return { nid: 31 };
    const body = JSON.parse(init.body);
    assert.equal(body.school_id, '4242');
    assert.equal(body.student_uid, '9001');
    return { 0: { sat: 1500, gpa: 3.9, result: 'Accepted', type: 'Regular Decision' }, student: { gpa: 3.85, sat: 1480 } };
  }, async () => {
    const r = await live.fetchLive(ws, 'cornell-university', { now });
    assert.equal(r.ok, true);
    assert.equal(r.college.source, 'maia');
    assert.equal(r.college.maiaNid, 31);
  });
  assert.deepEqual(JSON.parse(await store.readScattergramText(ws)).students.maia, { gpa: 3.85, wgpa: null, sat: 1480 });
});

test('the lookup route answers without the token and checks its input', async () => {
  const ws = wsId();
  await connect(ws, 'scoir', Date.now());
  const post = (body) => new NextRequest('http://localhost/api/workspace/scattergrams/lookup', { method: 'POST', headers: { cookie: `cf_workspace=${ws}`, origin: 'http://localhost', 'content-type': 'application/json' }, body: JSON.stringify(body) });
  await withFetch(scoirApi(), async () => {
    const res = await route.POST(post({ slug: 'cornell-university' }));
    const text = await res.text();
    assert.equal(res.status, 200, text);
    assert.equal(text.includes(TOKEN), false);
    const json = JSON.parse(text);
    assert.equal(json.success, true);
    assert.ok(json.data.scattergrams.colleges['cornell-university']);
  });
  assert.equal((await route.POST(post({ slug: '../etc' }))).status, 400);
  assert.equal((await route.POST(post({ slug: 'cornell-university', scid: '12a' }))).status, 400);
});

test('a 403 on lookup keeps the connection and says scattergrams are off', async () => {
  const ws = wsId();
  const now = tick();
  await connect(ws, 'scoir', now);
  await withFetch(() => ({ status: 403, body: 'Forbidden' }), async () => {
    const r = await live.fetchLive(ws, 'cornell-university', { now });
    assert.equal(r.error, 'not_enabled');
  });
  assert.ok(await conn.loadConnection(ws, now));
});

test('an unreadable Scoir answer saves nothing', async () => {
  const ws = wsId();
  const now = tick();
  await connect(ws, 'scoir', now);
  await withFetch((url) => (url.includes('/search/name/') ? [{ value: 5, tokens: { name: 'Cornell University', state: 'NY' } }] : url.includes('/prospects/assessments') ? [{ unexpected: 1 }] : []), async () => {
    const r = await live.fetchLive(ws, 'cornell-university', { now });
    assert.equal(r.error, 'unavailable');
  });
  assert.equal(await store.readScattergramText(ws), null);
});

test('the copilot only resolves exact college names', () => {
  assert.equal(live.resolveCollegeSlug('Washington Univ'), null, 'no partial matches');
  assert.equal(live.resolveCollegeSlug('cornell university'), 'cornell-university');
  assert.equal(live.resolveCollegeSlug('cornell-university'), 'cornell-university');
});

const jwtAt = (expMs, tag = 'x') => `${Buffer.from('{"alg":"HS256"}').toString('base64url')}.${Buffer.from(JSON.stringify({ exp: Math.floor(expMs / 1000), tag })).toString('base64url')}.sig`;

test('a Maia lookup renews an access token about to expire and saves the rotated refresh token', async () => {
  const ws = wsId();
  const now = tick();
  const oldRefresh = jwtAt(now + 20 * DAY, 'r0');
  await conn.saveConnection(ws, { platform: 'maia', token: jwtAt(now + 60 * 1000, 'a0'), refreshToken: oldRefresh, accessExpiresAt: now + 60 * 1000, schoolId: '4242', studentUid: '9001', connectedAt: now - 1000, expiresAt: now + 20 * DAY, student: null });
  const newAccess = jwtAt(now + 3600 * 1000, 'a1');
  const newRefresh = jwtAt(now + 25 * DAY, 'r1');
  await withFetch((url, init) => {
    if (url.includes('jwt-refresh')) return { access_token: newAccess, refresh_token: newRefresh };
    assert.equal(init.headers.authorization, `Bearer ${newAccess}`, 'uses the renewed token');
    if (url.includes('college_nid_by_unitid/')) return { nid: 31 };
    return { 0: { sat: 1500, gpa: 3.9, result: 'Accepted', type: 'Regular Decision' } };
  }, async (calls) => {
    const r = await live.fetchLive(ws, 'cornell-university', { now });
    assert.equal(r.ok, true);
    assert.equal(calls.filter((c) => c.url.includes('jwt-refresh')).length, 1);
  });
  const saved = await conn.loadConnection(ws, now);
  assert.equal(saved.token, newAccess);
  assert.equal(saved.refreshToken, newRefresh);
  assert.equal(saved.accessExpiresAt, now + 3600 * 1000 - ((now + 3600 * 1000) % 1000));
});

test('a refused Maia refresh deletes the connection and asks to reconnect', async () => {
  const ws = wsId();
  const now = tick();
  await conn.saveConnection(ws, { platform: 'maia', token: jwtAt(now - 1000), refreshToken: jwtAt(now + DAY), accessExpiresAt: now - 1000, schoolId: '4242', studentUid: '9001', connectedAt: now - 5000, expiresAt: now + DAY, student: null });
  await withFetch(() => ({ status: 401, body: 'no' }), async () => {
    const r = await live.fetchLive(ws, 'cornell-university', { now });
    assert.equal(r.error, 'reconnect');
  });
  assert.equal(await conn.loadConnection(ws, now), null);
});

test('the hourly keep-alive renews Maia connections close to expiry and drops refused ones', async () => {
  const now = tick();
  const soon = wsId(), later = wsId(), dead = wsId(), scoir = wsId();
  const save = (ws, exp, tag) => conn.saveConnection(ws, { platform: 'maia', token: jwtAt(now + 600e3, tag), refreshToken: jwtAt(exp, tag), accessExpiresAt: now + 600e3, schoolId: '4242', studentUid: '9001', connectedAt: now - 1000, expiresAt: exp, student: null });
  await save(soon, now + 30 * 60e3, 'soon');
  await save(later, now + 115 * 60e3, 'later');
  await save(dead, now + 20 * 60e3, 'dead');
  await connect(scoir, 'scoir', now);
  const renewedExp = now + 2 * 3600e3;
  await withFetch((url, init) => {
    assert.ok(url.includes('jwt-refresh'), 'only renewals are called');
    const tag = JSON.parse(Buffer.from(JSON.parse(init.body).refresh_token.split('.')[1], 'base64url')).tag;
    return tag === 'dead' ? { status: 401, body: 'no' } : { access_token: jwtAt(now + 3600e3, 'a'), refresh_token: jwtAt(renewedExp, 'r') };
  }, async (calls) => {
    const out = await live.renewMaiaConnections(now);
    assert.deepEqual(out, { renewed: 1, dropped: 1 });
    assert.equal(calls.length, 2, 'the one with plenty of time left is not renewed');
  });
  assert.equal((await conn.loadConnection(soon, now)).expiresAt, renewedExp - (renewedExp % 1000));
  assert.equal(await conn.loadConnection(dead, now), null);
  assert.ok(await conn.loadConnection(later, now));
  assert.ok(await conn.loadConnection(scoir, now));
});

test('renewal never extends a connection past 30 days from connecting', async () => {
  const now = tick();
  const ws = wsId();
  const connectedAt = now - 30 * DAY + 10 * 60e3;
  await conn.saveConnection(ws, { platform: 'maia', token: jwtAt(now + 600e3), refreshToken: jwtAt(now + 20 * 60e3, 'r'), accessExpiresAt: now + 600e3, schoolId: '4242', studentUid: null, connectedAt, expiresAt: now + 10 * 60e3, student: null });
  await withFetch(() => ({ access_token: jwtAt(now + 3600e3), refresh_token: jwtAt(now + 7200e3) }), async () => { await live.renewMaiaConnections(now); });
  assert.equal((await conn.loadConnection(ws, now)).expiresAt, connectedAt + 30 * DAY);
});
