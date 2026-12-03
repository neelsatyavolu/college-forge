const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (mod, file) => mod._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021, esModuleInterop: true } }).outputText, file);
process.env.SESSION_SECRET = 'x'.repeat(40);
const { signView, viewTarget, viewAccess, withoutCapabilities } = require('../lib/view-as.ts');

const session = (sub) => ({ sub, workspaceId: 'w', email: 'e', name: 'n', exp: 0 });

test('only a listed viewer with their own live token views anyone', () => {
  process.env.FORGE_VIEWER_SUBS = 'admin1';
  const token = signView('admin1', 'student1', 1000);
  assert.equal(viewTarget(token, session('admin1'), 2000), 'student1');
  assert.equal(viewTarget(token, session('other'), 2000), null);
  assert.equal(viewTarget(token, null, 2000), null);
  assert.equal(viewTarget(token, session('admin1'), 1000 + 3_700_000), null, 'expired');
  assert.equal(viewTarget(`${token}x`, session('admin1'), 2000), null, 'tampered');
  assert.equal(viewTarget(signView('other', 'student1', 1000), session('other'), 2000), null, 'not a viewer');
  process.env.FORGE_VIEWER_SUBS = '';
  assert.equal(viewTarget(token, session('admin1'), 2000), null, 'access removed');
});

test('viewing is read-only and keeps private routes closed', () => {
  assert.equal(viewAccess('GET', '/api/workspace'), 'student');
  for (const method of ['POST', 'PATCH', 'PUT', 'DELETE']) assert.equal(viewAccess(method, '/api/workspace'), 'refused');
  for (const path of ['/api/upload', '/api/workspace/export', '/api/workspace/calendar', '/api/connections', '/api/ai/chat', '/api/auth/codex/status', '/api/workspace/copilot-chats']) assert.equal(viewAccess('GET', path), 'refused', path);
  assert.equal(viewAccess('DELETE', '/api/view-as'), 'own');
});

test('a viewed response carries nothing that opens the student\'s things another way', () => {
  const out = withoutCapabilities({ data: { recoveryCode: 'ABC', calendarFeed: { token: 'c' }, shares: [{ token: 't' }], tracker: { apps: [{ name: 'X', portalUrl: 'https://x.test/?key=1' }] } } });
  assert.deepEqual(out, { data: { shares: [], tracker: { apps: [{ name: 'X', portalUrl: '' }] } } });
});
