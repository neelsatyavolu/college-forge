// The student's Scoir or Maia sign-in, kept encrypted so Forge can look up scattergrams live.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const Module = require('node:module');
const ts = require('typescript');
require.extensions['.ts'] = (mod, file) => mod._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021, esModuleInterop: true, resolveJsonModule: true } }).outputText, file);
const resolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...args) { return resolve.call(this, request.startsWith('@/') ? path.join(__dirname, '..', request.slice(2)) + '.ts' : request, ...args); };

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cf-scatter-conn-'));
process.env.CF_DATA_DIR = dir;
delete process.env.BLOB_READ_WRITE_TOKEN;
process.env.FORGE_TOKEN_KEY = Buffer.alloc(32, 7).toString('base64');

const store = require('../lib/store.ts');
const vault = require('../lib/token-vault.ts');
const conn = require('../lib/scatter-connection.ts');

const DAY = 86400000;
const NOW = Date.UTC(2026, 11, 10);
const TOKEN = 'opaque-scoir-token-abc123';
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (claims) => `${b64({ alg: 'HS256' })}.${b64(claims)}.sig`;
const sample = (over = {}) => ({ platform: 'scoir', token: TOKEN, schoolId: '12345', studentUid: null, connectedAt: NOW, expiresAt: NOW + 30 * DAY, student: { gpa: 3.9, wgpa: null, sat: 1500 }, ...over });

test('a saved connection opens again and the stored text does not contain the token', async () => {
  await conn.saveConnection('ws-a', sample());
  const raw = fs.readFileSync(path.join(dir, 'scatter-connections', 'ws-a.json'), 'utf8');
  assert.equal(raw.includes(TOKEN), false);
  const back = await conn.loadConnection('ws-a', NOW + DAY);
  assert.equal(back.token, TOKEN);
  assert.equal(back.schoolId, '12345');
});

test('connectionExpiry uses the JWT exp when sooner, else 30 days', () => {
  assert.equal(conn.connectionExpiry(TOKEN, NOW), NOW + 30 * DAY);
  const soon = Math.floor((NOW + 2 * DAY) / 1000);
  assert.equal(conn.connectionExpiry(jwt({ exp: soon }), NOW), soon * 1000);
  const late = Math.floor((NOW + 90 * DAY) / 1000);
  assert.equal(conn.connectionExpiry(jwt({ exp: late }), NOW), NOW + 30 * DAY);
});

test('loadConnection deletes the connection and returns null once it has expired', async () => {
  await conn.saveConnection('ws-b', sample({ expiresAt: NOW + DAY }));
  assert.equal(await conn.loadConnection('ws-b', NOW + 2 * DAY), null);
  assert.equal(fs.existsSync(path.join(dir, 'scatter-connections', 'ws-b.json')), false);
});

test('connectionStatus never carries the token', () => {
  const s = conn.connectionStatus(sample());
  assert.equal('token' in s, false);
  assert.deepEqual(s, { platform: 'scoir', connectedAt: NOW, expiresAt: NOW + 30 * DAY });
  assert.equal(conn.connectionStatus(null), null);
});

test('saveConnection refuses without FORGE_TOKEN_KEY', async () => {
  const saved = process.env.FORGE_TOKEN_KEY;
  delete process.env.FORGE_TOKEN_KEY;
  try {
    await assert.rejects(conn.saveConnection('ws-c', sample()), conn.ConnectionUnavailableError);
  } finally {
    process.env.FORGE_TOKEN_KEY = saved;
  }
});

test('deleteConnection removes it', async () => {
  await conn.saveConnection('ws-d', sample());
  await conn.deleteConnection('ws-d');
  assert.equal(await conn.loadConnection('ws-d', NOW), null);
});

test('resetWorkspace and retireWorkspace delete the connection; copyWorkspace copies it', async () => {
  await store.getWorkspace('ws-reset');
  await conn.saveConnection('ws-reset', sample());
  await store.resetWorkspace('ws-reset');
  assert.equal(await conn.loadConnection('ws-reset', NOW), null);

  await store.getWorkspace('ws-anon');
  await conn.saveConnection('ws-anon', sample());
  assert.equal(await store.copyWorkspace('ws-anon', 'ws-account'), true);
  assert.equal((await conn.loadConnection('ws-account', NOW)).token, TOKEN);
  await store.retireWorkspace('ws-anon');
  assert.equal(await conn.loadConnection('ws-anon', NOW), null);
});

test('the AI vault still seals and opens as before', () => {
  const entry = { provider: 'codex', tokens: { access: 'x' }, savedAt: 1, createdAt: 1, binding: 'b' };
  assert.deepEqual(vault.openVault(vault.sealVault(entry)), entry);
});

test('the sweep deletes expired connections nobody has opened', async () => {
  await conn.saveConnection('ws-idle', sample({ expiresAt: NOW + DAY }));
  await conn.saveConnection('ws-live', sample({ expiresAt: NOW + 20 * DAY }));
  const removed = await conn.sweepConnections(NOW + 2 * DAY);
  assert.equal(removed, 1);
  assert.equal(fs.existsSync(path.join(dir, 'scatter-connections', 'ws-idle.json')), false);
  assert.equal(fs.existsSync(path.join(dir, 'scatter-connections', 'ws-live.json')), true);
});

test('the connect popup loads no third-party or analytics scripts', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'hub', 'scatter-connect.html'), 'utf8');
  const srcs = [...html.matchAll(/<script[^>]*src="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(srcs, ['./scatter-connect.js']);
});

test('a Maia connection lasts as long as its refresh token, capped at 30 days', () => {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const jwt = (exp) => `${b64({ alg: 'HS256' })}.${b64({ exp: Math.floor(exp / 1000) })}.sig`;
  assert.equal(conn.connectionExpiry(jwt(NOW + 3600e3), NOW, jwt(NOW + 7 * DAY)), NOW + 7 * DAY);
  assert.equal(conn.connectionExpiry(jwt(NOW + 3600e3), NOW, jwt(NOW + 90 * DAY)), NOW + 30 * DAY);
  assert.equal(conn.connectionExpiry(jwt(NOW + 3600e3), NOW), NOW + 3600e3);
});

test('a renewing Maia connection reports its 30-day end, not the two-hour window', () => {
  const base = sample({ platform: 'maia', expiresAt: NOW + 2 * 3600e3, connectedAt: NOW });
  assert.equal(conn.connectionStatus({ ...base, refreshToken: 'a.b.c' }).expiresAt, NOW + 30 * DAY);
  assert.equal(conn.connectionStatus(base).expiresAt, NOW + 2 * 3600e3);
});
