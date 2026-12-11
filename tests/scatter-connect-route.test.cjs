// Connecting Scoir or Maia: the route checks the token from Forge's server, stores it encrypted, never returns it.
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

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cf-scatter-connect-'));
process.env.CF_DATA_DIR = dir;
delete process.env.BLOB_READ_WRITE_TOKEN;
process.env.FORGE_TOKEN_KEY = Buffer.alloc(32, 9).toString('base64');

const { NextRequest } = require('next/server');
const route = require('../app/api/workspace/scattergrams/connect/route.ts');
const conn = require('../lib/scatter-connection.ts');

const SCOIR_TOKEN = 'scoir-opaque-session-token-0123456789';
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const MAIA_TOKEN = `${b64({ alg: 'HS256' })}.${b64({ exp: Math.floor(Date.now() / 1000) + 3600 * 48, uid: 1 })}.c2ln`;
let n = 0;
const wsId = () => `connect-ws-${++n}-abcdef`;

function req(method, ws, body) {
  const headers = { cookie: `cf_workspace=${ws}`, origin: 'http://localhost' };
  if (body !== undefined) headers['content-type'] = 'application/json';
  return new NextRequest('http://localhost/api/workspace/scattergrams/connect', { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
}

/** Replace global fetch for one test; `route(url, init)` returns a body or { status, body }. */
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

const scoirOk = (url) => (url.endsWith('student/profile') ? { HighSchool: { Id: 4242 }, canSeeScattergrams: true, studentUnweightedGpa: 3.8, studentHighestSat: 1490 } : []);

test('connecting Scoir stores the token encrypted and never sends it back', async () => {
  const ws = wsId();
  const errors = [];
  const realError = console.error;
  console.error = (...a) => errors.push(a.map(String).join(' '));
  try {
    await withFetch(scoirOk, async (calls) => {
      const res = await route.POST(req('POST', ws, { platform: 'scoir', token: SCOIR_TOKEN }));
      const text = await res.text();
      assert.equal(res.status, 200, text);
      assert.equal(text.includes(SCOIR_TOKEN), false);
      const json = JSON.parse(text);
      assert.equal(json.data.platform, 'scoir');
      assert.deepEqual(json.data.student, { gpa: 3.8, wgpa: null, sat: 1490 });
      assert.equal(new Headers(calls[0].init.headers).get('authentication'), `Bearer ${SCOIR_TOKEN}`);
    });
    const saved = await conn.loadConnection(ws);
    assert.equal(saved.token, SCOIR_TOKEN);
    assert.equal(saved.schoolId, '4242');
    const status = await route.GET(req('GET', ws));
    const statusText = await status.text();
    assert.equal(statusText.includes(SCOIR_TOKEN), false);
    assert.equal('token' in JSON.parse(statusText).data, false);
  } finally {
    console.error = realError;
  }
  assert.equal(errors.some((e) => e.includes(SCOIR_TOKEN)), false);
});

test('bad input is refused before any request', async () => {
  await withFetch(scoirOk, async (calls) => {
    for (const body of [
      { platform: 'scoir', token: 'x'.repeat(5000) },
      { platform: 'scoir', token: 'has spaces in it 0123456789' },
      { platform: 'maia', token: 'not-a-jwt-0123456789', schoolIds: ['1'] },
      { platform: 'scoir', token: SCOIR_TOKEN, schoolId: '12/x' },
      { platform: 'other', token: SCOIR_TOKEN },
    ]) {
      const res = await route.POST(req('POST', wsId(), body));
      assert.equal(res.status, 400, JSON.stringify(body).slice(0, 60));
    }
    assert.equal(calls.length, 0);
  });
});

test('a token Scoir refuses from the server is not stored', async () => {
  const ws = wsId();
  await withFetch(() => ({ status: 401, body: 'Not Authorized' }), async () => {
    const res = await route.POST(req('POST', ws, { platform: 'scoir', token: SCOIR_TOKEN }));
    assert.equal(res.status, 502);
    assert.equal((await res.json()).error, "Scoir didn't accept the connection from Forge's server.");
  });
  assert.equal(await conn.loadConnection(ws), null);
});

test('a school without scattergrams turned on gets a plain answer', async () => {
  await withFetch(() => ({ highSchoolId: 5, canSeeScattergrams: false }), async () => {
    const res = await route.POST(req('POST', wsId(), { platform: 'scoir', token: SCOIR_TOKEN }));
    assert.equal(res.status, 409);
    assert.equal((await res.json()).error, "Your school hasn't turned on scattergrams in Scoir.");
  });
});

test('Maia connects with the first school id that answers', async () => {
  const ws = wsId();
  await withFetch((url, init) => {
    if (url.includes('college_nid_by_unitid/166027')) return { nid: 31 };
    const body = JSON.parse(init.body);
    return body.school_id === '22' ? { 0: { sat: 1500, gpa: 3.9, result: 'Accepted', type: 'Regular Decision' }, student: { gpa: 3.7, sat: 1450 } } : { status: 406, body: 'nope' };
  }, async () => {
    const res = await route.POST(req('POST', ws, { platform: 'maia', token: MAIA_TOKEN, schoolIds: ['11', '22'], studentUid: '9001' }));
    const text = await res.text();
    assert.equal(res.status, 200, text);
    assert.equal(text.includes(MAIA_TOKEN), false);
  });
  const saved = await conn.loadConnection(ws);
  assert.equal(saved.schoolId, '22');
  assert.equal(saved.studentUid, '9001');
  assert.ok(saved.expiresAt <= Date.now() + 48 * 3600 * 1000);
});

test('without FORGE_TOKEN_KEY connecting is unavailable', async () => {
  const key = process.env.FORGE_TOKEN_KEY;
  delete process.env.FORGE_TOKEN_KEY;
  try {
    await withFetch(scoirOk, async () => {
      const res = await route.POST(req('POST', wsId(), { platform: 'scoir', token: SCOIR_TOKEN }));
      assert.equal(res.status, 503);
    });
  } finally {
    process.env.FORGE_TOKEN_KEY = key;
  }
});

test('DELETE disconnects; cross-site requests are refused', async () => {
  const ws = wsId();
  await withFetch(scoirOk, () => route.POST(req('POST', ws, { platform: 'scoir', token: SCOIR_TOKEN })));
  const evil = new NextRequest('http://localhost/api/workspace/scattergrams/connect', { method: 'DELETE', headers: { cookie: `cf_workspace=${ws}`, origin: 'https://evil.example' } });
  assert.equal((await route.DELETE(evil)).status, 403);
  assert.ok(await conn.loadConnection(ws));
  assert.equal((await route.DELETE(req('DELETE', ws))).status, 200);
  assert.equal(await conn.loadConnection(ws), null);
  const status = await (await route.GET(req('GET', ws))).json();
  assert.equal(status.data, null);
});

test('connecting Scoir makes Scoir the shown source', async () => {
  const ws = wsId();
  const store = require('../lib/store.ts');
  await store.writeScattergramText(ws, JSON.stringify({ version: 1, importedAt: 1, classOfYears: null, student: null, colleges: {} }));
  await withFetch(scoirOk, () => route.POST(req('POST', ws, { platform: 'scoir', token: SCOIR_TOKEN })));
  assert.equal(JSON.parse(await store.readScattergramText(ws)).activeSource, 'scoir');
});

test('Scoir connect fails plainly when the school has scattergrams off (403 on class years)', async () => {
  const ws = wsId();
  await withFetch((url) => (url.endsWith('/api/user') ? { HighSchool: { Id: 7 } } : url.endsWith('student/profile') ? {} : { status: 403, body: 'no' }), async () => {
    const res = await route.POST(req('POST', ws, { platform: 'scoir', token: SCOIR_TOKEN }));
    assert.equal(res.status, 409);
    assert.equal((await res.json()).error, "Your school hasn't turned on scattergrams in Scoir.");
  });
  assert.equal(await conn.loadConnection(ws), null);
});

test('one address cannot probe tokens through many workspaces', async () => {
  const fromIp = (ws) => new NextRequest('http://localhost/api/workspace/scattergrams/connect', { method: 'POST', headers: { cookie: `cf_workspace=${ws}`, origin: 'http://localhost', 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.9' }, body: JSON.stringify({ platform: 'scoir', token: SCOIR_TOKEN }) });
  let last;
  await withFetch(() => ({ status: 401, body: 'no' }), async () => {
    for (let i = 0; i < 31; i++) last = await route.POST(fromIp(wsId()));
  });
  assert.equal(last.status, 429);
});

test('Maia connect keeps the refresh token encrypted and returns neither token', async () => {
  const ws = wsId();
  const REFRESH = `${b64({ alg: 'HS256' })}.${b64({ exp: Math.floor(Date.now() / 1000) + 3600 * 24 * 14, token_type: 'refresh' })}.cmVm`;
  await withFetch((url) => (url.includes('college_nid_by_unitid/166027') ? { nid: 31 } : { 0: { sat: 1500, gpa: 3.9, result: 'Accepted', type: 'Regular Decision' } }), async () => {
    const res = await route.POST(req('POST', ws, { platform: 'maia', token: MAIA_TOKEN, refreshToken: REFRESH, schoolIds: ['22'], studentUid: '9001' }));
    const text = await res.text();
    assert.equal(res.status, 200, text);
    assert.equal(text.includes(REFRESH), false);
    assert.ok(JSON.parse(text).data.expiresAt > Date.now() + 29 * 24 * 3600 * 1000, 'kept alive for 30 days');
  });
  const raw = fs.readFileSync(path.join(dir, 'scatter-connections', `${ws}.json`), 'utf8');
  assert.equal(raw.includes(REFRESH), false);
  assert.equal((await conn.loadConnection(ws)).refreshToken, REFRESH);
});

test('a refresh token that is not a JWT is refused', async () => {
  const res = await route.POST(req('POST', wsId(), { platform: 'maia', token: MAIA_TOKEN, refreshToken: 'not-a-jwt-but-long-enough', schoolIds: ['22'] }));
  assert.equal(res.status, 400);
});
