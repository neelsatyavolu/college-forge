const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const Module = require('node:module');
const ts = require('typescript');
require.extensions['.ts'] = (mod, file) => mod._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021, esModuleInterop: true, resolveJsonModule: true } }).outputText, file);
const resolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...args) {
  return resolve.call(this, request.startsWith('@/') ? path.join(__dirname, '..', request.slice(2)) + '.ts' : request, ...args);
};

process.env.SESSION_SECRET = 'test-session-secret-that-is-long-enough-1234';
process.env.PORTAL_LOGINS_KEY = crypto.randomBytes(32).toString('base64');
process.env.FORGE_SERVICE_KEY = 'svc-test-key';
process.env.RESEND_API_KEY = 're_test';
process.env.FORGE_ORIGIN = 'https://forge.test';

const { NextRequest } = require('next/server');
const session = require('../lib/session.ts');
const store = require('../lib/store.ts');
const tracker = require('../lib/tracker.ts');
const service = require('../lib/tracker-service.ts');
const logins = require('../lib/portal-logins.ts');
const setup = require('../lib/portal-setup.ts');
const schedule = require('../lib/check-schedule.ts');
const { runChecks } = require('../lib/portal-check.ts');
const appsRoute = require('../app/api/applications/route.ts');
const duoTrust = require('../lib/duo-trust.ts');
const { DUO_VERIFY_TEXT } = require('../lib/portal-check.ts');
const cleanup = require('../lib/app-cleanup.ts');

/** Runs with a fresh data dir and a stubbed portal engine; `engine(body)` answers each check. */
async function isolated(run, engine = () => ({ status: 200, body: { snapshot: { statusText: 'Submitted', checklist: [], update: '' } } })) {
  const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'forge-ops-'));
  const prev = process.env.CF_DATA_DIR, blob = process.env.BLOB_READ_WRITE_TOKEN, realFetch = globalThis.fetch;
  process.env.CF_DATA_DIR = dir;
  delete process.env.BLOB_READ_WRITE_TOKEN;
  const calls = [];
  const sent = [];
  globalThis.fetch = async (url, init) => {
    if (String(url) === 'https://collegeapps.n3el.dev/api/service/check') {
      const body = JSON.parse(init.body);
      calls.push(body);
      const r = engine(body);
      if (r.lines) return new Response(r.lines.map((l) => JSON.stringify(l)).join('\n') + '\n', { status: 200, headers: { 'content-type': 'application/x-ndjson' } });
      return new Response(JSON.stringify(r.body), { status: r.status });
    }
    if (String(url) === 'https://api.resend.com/emails') { sent.push(JSON.parse(init.body)); return new Response('{}'); }
    throw new Error(`unexpected fetch ${url}`);
  };
  try { await run({ calls, sent }); } finally {
    globalThis.fetch = realFetch;
    if (prev === undefined) delete process.env.CF_DATA_DIR; else process.env.CF_DATA_DIR = prev;
    if (blob !== undefined) process.env.BLOB_READ_WRITE_TOKEN = blob;
    await fs.promises.rm(dir, { recursive: true, force: true });
  }
}

const cookieFor = (workspaceId) => `forge_session=${session.signSession({ sub: `xa_${workspaceId}`, workspaceId, email: 'stu@example.com', name: 'S' })}`;
const post = (workspaceId, body, headers = {}) => appsRoute.POST(new NextRequest('http://localhost/api/applications', {
  method: 'POST', headers: { cookie: cookieFor(workspaceId), 'content-type': 'application/json', ...headers }, body: JSON.stringify(body),
}));
const setLastSlot = (ws, lastSlotAt) => store.updateWorkspace(ws, (w) => ({ ...w, tracker: { ...w.tracker, lastSlotAt } }));


// ── Duo: verify once, then remembered ─────────────────────────────────────

const future = () => Date.now() + 30 * 86_400_000;
const trustCookie = () => ({ name: 'trust', value: 'v1', domain: 'api-1.duosecurity.com', hostOnly: true, path: '/', expires: future() });
const snapshot = { statusText: 'Under review', checklist: [], update: '' };
const needsPush = { status: 422, body: { error: 'This portal asks for two-step verification (like a Duo push), so it has to be checked in your browser.', code: 'mfa', duo: true } };

test('a check stopped by a Duo push says so and is marked for Verify with Duo', () => isolated(async ({ calls }) => {
  const ws = 'duo-1';
  const a = await service.addApp(ws, { name: 'UC Riverside' });
  await service.setLogin(ws, a.id, { username: 'nid001', password: 'p' });
  const [checked] = await runChecks(ws, { appIds: [a.id] });
  assert.equal(checked.portal.ok, false);
  assert.equal(checked.portal.code, 'mfa');
  assert.equal(checked.portal.duo, true);
  assert.equal(checked.portal.error, DUO_VERIFY_TEXT);
  assert.equal(calls[0].push, undefined, 'an ordinary check never asks for a push');
  const view = (await service.listApps(ws)).apps.find((x) => x.id === a.id);
  assert.equal(view.portal.duo, true);
}, () => needsPush));

test('verifying sends one push, streams its code, saves Duo cookies sealed, and later checks send them without a push', () => isolated(async ({ calls }) => {
  const ws = 'duo-2';
  const a = await service.addApp(ws, { name: 'UC Riverside' });
  await service.setLogin(ws, a.id, { username: 'nid001', password: 'p' });
  const res = await post(ws, { action: 'verify-duo', id: a.id });
  assert.match(res.headers.get('content-type'), /ndjson/);
  const lines = (await res.text()).trim().split('\n').map((l) => JSON.parse(l));
  assert.deepEqual(lines[0], { duoCode: '482' });
  const j = lines[lines.length - 1];
  assert.equal(j.success, true);
  assert.equal(j.checked[0].portal.ok, true);
  assert.equal(calls[0].push, true);
  const saved = await duoTrust.readDuoTrust(ws);
  assert.equal(saved[a.id].cookies[0].name, 'trust');
  assert.equal(saved[a.id].username, 'nid001');
  const raw = fs.readdirSync(path.join(process.env.CF_DATA_DIR), { recursive: true }).find((f) => String(f).includes('duo-trust') && String(f).endsWith('.json'));
  assert.ok(raw, 'stored under duo-trust/');
  assert.doesNotMatch(fs.readFileSync(path.join(process.env.CF_DATA_DIR, String(raw)), 'utf8'), /v1|trust"/, 'sealed, not plain');
  await runChecks(ws, { appIds: [a.id] });
  assert.equal(calls[1].push, undefined);
  assert.deepEqual(calls[1].duo.map((c) => c.name), ['trust']);
}, (body) => (body.push ? { lines: [{ duoCode: '482' }, { status: 200, snapshot, duo: [trustCookie()] }] } : body.duo ? { status: 200, body: { snapshot, duo: [trustCookie()] } } : needsPush)));

test('a sweep or several schools never get a push', () => isolated(async ({ calls }) => {
  const ws = 'duo-3';
  const a = await service.addApp(ws, { name: 'UC Riverside' });
  const b = await service.addApp(ws, { name: 'Purdue University' });
  await service.setLogin(ws, a.id, { username: 'u', password: 'p' });
  await service.setLogin(ws, b.id, { username: 'u', password: 'p' });
  await runChecks(ws, { appIds: [a.id, b.id], push: true });
  await runChecks(ws, { appIds: [a.id], push: true, automatic: true });
  assert.ok(calls.length >= 3);
  assert.ok(calls.every((c) => c.push === undefined));
}, () => needsPush));

test('Duo cookies only go with the username they were made with, and leave with the school', () => isolated(async ({ calls }) => {
  const ws = 'duo-4';
  const a = await service.addApp(ws, { name: 'UC Riverside' });
  await service.setLogin(ws, a.id, { username: 'other', password: 'p' });
  await duoTrust.saveDuoTrust(ws, { [a.id]: { username: 'nid001', cookies: [trustCookie()], at: Date.now() } });
  await runChecks(ws, { appIds: [a.id] });
  assert.equal(calls[0].duo, undefined);
  await cleanup.cleanupApps(ws, [a.id]);
  assert.deepEqual(await duoTrust.readDuoTrust(ws), {});
}, () => needsPush));

test('cleanCookies keeps only unexpired duosecurity.com cookies', () => {
  const ok = trustCookie();
  const kept = duoTrust.cleanCookies([ok, { ...ok, domain: 'evil.example' }, { ...ok, expires: Date.now() - 1 }, { ...ok, path: 'x' }, { ...ok, value: 'x'.repeat(5000) }, null, 'str']);
  assert.deepEqual(kept, [ok]);
  assert.deepEqual(duoTrust.cleanCookies('nope'), []);
});

test('verify-duo is limited per hour', () => isolated(async () => {
  const ws = 'duo-5';
  const a = await service.addApp(ws, { name: 'UC Riverside' });
  await service.setLogin(ws, a.id, { username: 'u', password: 'p' });
  let last;
  for (let i = 0; i < 11; i++) last = await post(ws, { action: 'verify-duo', id: a.id });
  assert.equal(last.status, 429);
}, () => needsPush));

test('a denied push comes back as the failed check, with no cookies saved', () => isolated(async () => {
  const ws = 'duo-6';
  const a = await service.addApp(ws, { name: 'UC Riverside' });
  await service.setLogin(ws, a.id, { username: 'u', password: 'p' });
  const lines = (await (await post(ws, { action: 'verify-duo', id: a.id })).text()).trim().split('\n').map((l) => JSON.parse(l));
  const j = lines[lines.length - 1];
  assert.equal(j.success, true);
  assert.equal(j.checked[0].portal.ok, false);
  assert.match(j.checked[0].portal.error, /denied/);
  assert.deepEqual(await duoTrust.readDuoTrust(ws), {});
}, () => ({ lines: [{ duoCode: '11' }, { status: 422, error: "The Duo push was denied, so we didn't sign in.", code: 'mfa' }] })));
