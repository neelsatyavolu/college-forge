const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const ts = require('typescript');
const Module = require('node:module');
require.extensions['.ts'] = (mod, file) => mod._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021, esModuleInterop: true, resolveJsonModule: true } }).outputText, file);
const resolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...args) { return resolve.call(this, request.startsWith('@/') ? path.join(__dirname, '..', request.slice(2)) + '.ts' : request, ...args); };
process.env.CF_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'forge-pangram-'));
delete process.env.BLOB_READ_WRITE_TOKEN;
process.env.SESSION_SECRET = 'synthetic-session-secret-for-pangram-tests-0123';
process.env.PORTAL_LOGINS_KEY = crypto.randomBytes(32).toString('base64');
const { NextRequest } = require('next/server');
const { signInAccount, signSession, SESSION_COOKIE } = require('../lib/session.ts');
const { updateWorkspace, getWorkspace, publicShareView } = require('../lib/store.ts');
const { readDoc } = require('../lib/doc-store.ts');
const { summarize, signIn, PangramError, MAX_FLAGGED } = require('../lib/pangram.ts');
const { readPangram, savePangram, withSession } = require('../lib/pangram-login.ts');
const { openJson } = require('../lib/portal-logins.ts');
const pg = require('../app/api/pangram/route.ts');
const scan = require('../app/api/pangram/scan/route.ts');
const workspaceRoute = require('../app/api/workspace/route.ts');

// Synthetic people and credentials only.
const PASSWORD = 'synthetic-pg-password-7c1';
const ANON = 'anonsession0000000000000000000000';
const SESSION = 'signedinsession00000000000000000';
const ANON_CSRF = 'anon-csrf-token';
const CSRF = 'signed-in-csrf-token';
let n = 0;
async function student() {
  n += 1;
  const account = await signInAccount({ sub: `test-pg-student-${n}`, email: `pg${n}@forge.invalid`, name: 'Pat Student' }, null);
  return { account, cookie: `${SESSION_COOKIE}=${signSession({ sub: account.sub, workspaceId: account.workspaceId, email: account.email, name: account.name })}` };
}
const call = (handler, url, cookie, body, extra = {}) =>
  handler(new NextRequest(`https://forge.test${url}`, { method: body ? 'POST' : 'GET', headers: { cookie, 'content-type': 'application/json', ...extra }, body: body ? JSON.stringify(body) : undefined }));

const words = (k) => Array.from({ length: k }, (_, i) => `word${i}`).join(' ');
/** A finished dashboard result for `text`: its first 20 characters are AI-generated, the rest human. */
const result = (text) => ({
  response: {
    overall: {
      stage: 'STAGE_SUCCESS', version: '4.1', headline: 'AI Assisted', prediction: 'We believe this text is mixed.', prediction_short: 'Mixed',
      fraction_ai: 0.3, fraction_ai_assisted: 0.2, fraction_human: 0.5,
      windows: [
        { text: 'truncated by pangram', label: 'AI-Generated', start_index: 0, end_index: 20, ai_likelihood: 0.97 },
        { text: text.slice(20), label: 'Human Written', start_index: 20, end_index: text.length, ai_likelihood: 0.02 },
      ],
    },
  },
});

/** Stubs fetch; `handler(path, init, cookie)` returns [status, body, setCookies?]. Records every call. */
function stubFetch(handler) {
  const real = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    const u = new URL(String(url));
    const cookie = (init.headers && init.headers.cookie) || '';
    calls.push({ host: u.host, path: u.pathname, init, cookie, body: init.body ? JSON.parse(init.body) : null });
    const [status, body, cookies = []] = await handler(u.pathname, init, cookie);
    const headers = new Headers({ 'content-type': 'application/json' });
    for (const c of cookies) headers.append('set-cookie', c);
    return new Response(JSON.stringify(body), { status, headers });
  };
  return { calls, restore: () => { globalThis.fetch = real; } };
}
/** Pangram's sign-in: an anonymous session from get-csrf, the login, then the signed-in session's CSRF token. */
const signinOk = (p, init, cookie) => {
  if (p === '/api/accounts/get-csrf/') {
    return cookie.includes(SESSION) ? [200, { csrfToken: CSRF }] : [200, { csrfToken: ANON_CSRF }, [`sessionid=${ANON}; Max-Age=31536000; Path=/; HttpOnly; Secure`]];
  }
  if (p === '/api/login/') {
    if (!cookie.includes(ANON) || init.headers['x-csrftoken'] !== ANON_CSRF) return [403, { detail: 'CSRF Failed' }];
    return [200, { id: 1, email: 'a@forge.invalid' }, [`sessionid=${SESSION}; Max-Age=31536000; Path=/; HttpOnly; Secure`]];
  }
  return null;
};
/** The scan: a 202 task, one "processing" poll, then the result for whatever text was sent. */
function scanOk() {
  let sent = '';
  let polls = 0;
  return (p, init, cookie) => {
    if (p === '/api/classify-text-sliding-window/') {
      if (!cookie.includes(SESSION) || init.headers['x-csrftoken'] !== CSRF) return [403, { detail: 'not signed in' }];
      sent = JSON.parse(init.body).text;
      return [202, { task_id: 'task-1' }];
    }
    if (p === '/api/classify-text-sliding-window/status/') {
      polls += 1;
      return [200, { tasks: [polls === 1 ? { task_id: 'task-1', status: 'processing' } : { task_id: 'task-1', status: 'success', result: result(sent) }] }];
    }
    return null;
  };
}

test('summarize survives malformed responses, cuts flagged passages from the sent text and caps them', () => {
  for (const bad of [null, 'x', 42, [], { response: 'no' }, { response: { overall: { windows: [1, null] } } }, { response: { overall: { fraction_ai: 'high', prediction_short: 7 } } }]) {
    const s = summarize(bad);
    assert.equal(s.verdict, 'unknown');
    assert.equal(s.ai, 0);
    assert.deepEqual(s.flagged, []);
  }
  const text = words(30);
  const s = summarize(result(text), text);
  assert.equal(s.verdict, 'mixed');
  assert.equal(s.mixed, 0.2, 'AI-assisted share');
  assert.deepEqual(s.flagged, [{ sentence: text.slice(0, 20).trim(), prob: 0.97, label: 'AI-Generated' }]);
  const outOfRange = summarize({ overall: { prediction_short: 'AI', fraction_ai: 7, windows: [{ text: ' own text ', label: 'AI-Generated', start_index: 0, end_index: 999 }] } }, 'short');
  assert.equal(outOfRange.verdict, 'ai');
  assert.equal(outOfRange.ai, 1, 'shares clamp to 0-1');
  assert.equal(outOfRange.flagged[0].sentence, 'own text', 'offsets past the text fall back to Pangram\'s window text');
  // Pangram collapses each run of line breaks to one "\n" and counts its offsets in that shorter text (seen live:
  // 443 characters sent, last window ending at 439). The passage must still be cut from the draft exactly.
  const draft = 'First paragraph is human.\n\nSecond one too.\r\n\r\nThe flagged part starts here and ends here.';
  const flaggedStart = draft.indexOf('The flagged');
  const shift = 1 + 3; // "\n\n" -> "\n" and "\r\n\r\n" -> "\n"
  const shifted = { overall: { prediction_short: 'Mixed', windows: [
    { label: 'Human Written', start_index: 0, end_index: flaggedStart - shift },
    { label: 'AI-Generated', start_index: flaggedStart - shift, end_index: draft.length - shift, text: 'The flagged part st' },
  ] } };
  assert.equal(summarize(shifted, draft).flagged[0].sentence, 'The flagged part starts here and ends here.');
  const many = { overall: { prediction_short: 'AI', windows: Array.from({ length: 100 }, (_, i) => ({ text: `P${i}.`, label: 'AI-Assisted' })) } };
  assert.equal(summarize(many).flagged.length, MAX_FLAGGED);
  assert.equal(summarize(many).flaggedCount, 100);
});

test('signIn follows the dashboard flow and refuses a login that sets no new session', async () => {
  const ok = stubFetch(signinOk);
  try {
    const s = await signIn('a@forge.invalid', PASSWORD, 1000);
    assert.deepEqual(s, { sessionId: SESSION, csrf: CSRF, expiresAt: 1000 + 31536000 });
    assert.deepEqual(ok.calls.map((c) => c.path), ['/api/accounts/get-csrf/', '/api/login/', '/api/accounts/get-csrf/']);
    assert.deepEqual(ok.calls[1].body, { email: 'a@forge.invalid', password: PASSWORD });
    assert.ok(ok.calls.every((c) => c.host === 'web.pangram.com' && c.init.redirect === 'error'), 'only the fixed host, no redirects');
  } finally {
    ok.restore();
  }
  const noSession = stubFetch((p, init, cookie) => (p === '/api/login/' ? [200, { id: 1 }] : signinOk(p, init, cookie)));
  try {
    await assert.rejects(signIn('a@forge.invalid', PASSWORD), /login/);
  } finally {
    noSession.restore();
  }
  const refused = stubFetch((p, init, cookie) => (p === '/api/login/' ? [401, { message: 'bad' }] : signinOk(p, init, cookie)));
  try {
    await assert.rejects(signIn('a@forge.invalid', PASSWORD), (e) => e instanceof PangramError && e.kind === 'login');
  } finally {
    refused.restore();
  }
});

test('sealed login round-trips and is bound to its workspace', async () => {
  await savePangram('test-pg-ws-a', { email: 'a@forge.invalid', password: PASSWORD });
  assert.equal((await readPangram('test-pg-ws-a')).password, PASSWORD);
  const sealed = await readDoc('pangram/test-pg-ws-a.json');
  assert.ok(!JSON.stringify(sealed).includes(PASSWORD), 'stored encrypted');
  assert.throws(() => openJson('forge-pangram:test-pg-ws-b', sealed), 'another workspace cannot open it');
  assert.throws(() => openJson('forge-gptzero:test-pg-ws-a', sealed), 'another purpose cannot open it');
});

test('connect checks the login with Pangram first and saves nothing when it fails', async () => {
  const s = await student();
  const errors = [];
  const realError = console.error;
  console.error = (...args) => errors.push(args.map(String).join(' '));
  const stub = stubFetch((p, init, cookie) => (p === '/api/login/' ? [401, { message: 'bad login' }] : signinOk(p, init, cookie)));
  try {
    assert.equal((await call(pg.POST, '/api/pangram', '', { action: 'connect', email: 'pg@forge.invalid', password: PASSWORD })).status, 401);
    assert.equal((await call(pg.POST, '/api/pangram', s.cookie, { action: 'connect', email: 'pg@forge.invalid', password: PASSWORD }, { origin: 'https://evil.xanom.co' })).status, 403);
    assert.equal((await call(pg.POST, '/api/pangram', s.cookie, { action: 'connect', email: 'nope', password: PASSWORD })).status, 400);
    const bad = await call(pg.POST, '/api/pangram', s.cookie, { action: 'connect', email: 'pg@forge.invalid', password: PASSWORD });
    assert.equal(bad.status, 400);
    assert.match((await bad.json()).error, /didn't accept/);
    assert.equal(await readPangram(s.account.workspaceId), null);
  } finally {
    stub.restore();
  }
  const ok = stubFetch(signinOk);
  try {
    const res = await (await call(pg.POST, '/api/pangram', s.cookie, { action: 'connect', email: 'Pg@Forge.invalid', password: PASSWORD })).json();
    assert.equal(res.success, true);
    assert.equal(res.data.connected, true);
    assert.ok(!JSON.stringify(res).includes(PASSWORD) && !JSON.stringify(res).includes(SESSION));
    assert.equal((await readPangram(s.account.workspaceId)).session.sessionId, SESSION, 'the session is cached');
    const status = await (await call(pg.GET, '/api/pangram', s.cookie)).json();
    assert.equal(status.data.connected, true);
    assert.match(status.data.email, /^p•+@forge\.invalid$/);
  } finally {
    ok.restore();
    console.error = realError;
  }
  assert.ok(errors.every((line) => !line.includes(PASSWORD) && !line.includes(SESSION)), 'logs carry no password or session');
});

test('connect is rate-limited', async () => {
  const s = await student();
  const stub = stubFetch(() => [401, {}]);
  try {
    const statuses = [];
    for (let i = 0; i < 6; i++) statuses.push((await call(pg.POST, '/api/pangram', s.cookie, { action: 'connect', email: 'pg@forge.invalid', password: PASSWORD })).status);
    assert.equal(statuses[5], 429);
  } finally {
    stub.restore();
  }
});

test('withSession signs in again once on a refused session, then gives up', async () => {
  const ws = 'test-pg-ws-session';
  await savePangram(ws, { email: 'a@forge.invalid', password: PASSWORD, session: { sessionId: 'stale', csrf: 'x', expiresAt: Date.now() / 1000 + 3600 } });
  const stub = stubFetch(signinOk);
  try {
    const used = [];
    const fn = async (session) => {
      used.push(session.sessionId);
      if (session.sessionId === 'stale') throw new PangramError('login', 403);
      return 'ok';
    };
    assert.equal(await withSession(ws, fn), 'ok');
    assert.deepEqual(used, ['stale', SESSION]);
    assert.equal(stub.calls.filter((c) => c.path === '/api/login/').length, 1);
    assert.equal((await readPangram(ws)).session.sessionId, SESSION, 'the new session is cached');
    await assert.rejects(withSession(ws, async () => { throw new PangramError('login', 403); }), /login/);
  } finally {
    stub.restore();
  }
});

test('scan reads the saved draft, needs 50 words, saves only totals and stays out of share links', async () => {
  const s = await student();
  const ws = s.account.workspaceId;
  const essayId = (await getWorkspace(ws)).essays.commonApp[0].id;
  assert.equal((await call(scan.POST, '/api/pangram/scan', '', { essayId })).status, 401);
  assert.equal((await call(scan.POST, '/api/pangram/scan', s.cookie, { essayId: 'not-an-essay' })).status, 404);
  await updateWorkspace(ws, (w) => ({ ...w, essayDrafts: { ...w.essayDrafts, [essayId]: words(20) } }));
  assert.match((await (await call(scan.POST, '/api/pangram/scan', s.cookie, { essayId })).json()).error, /at least 50 words/);

  await updateWorkspace(ws, (w) => ({ ...w, essayDrafts: { ...w.essayDrafts, [essayId]: words(120) } }));
  assert.equal((await call(scan.POST, '/api/pangram/scan', s.cookie, { essayId })).status, 409, 'not connected yet');

  await savePangram(ws, { email: 'a@forge.invalid', password: PASSWORD });
  const scanning = scanOk();
  const stub = stubFetch((p, init, cookie) => signinOk(p, init, cookie) || scanning(p, init, cookie));
  try {
    const res = await (await call(scan.POST, '/api/pangram/scan', s.cookie, { essayId, text: 'ignored client text' })).json();
    assert.equal(res.success, true);
    assert.equal(res.result.verdict, 'mixed');
    assert.deepEqual(res.result.flagged, [{ sentence: words(120).slice(0, 20).trim(), prob: 0.97, label: 'AI-Generated' }]);
    const sent = stub.calls.find((c) => c.path === '/api/classify-text-sliding-window/');
    assert.equal(sent.body.text, words(120), 'the server draft, not the request text');
    assert.equal(sent.body.include_plagiarism, false);
    assert.equal(sent.body.insert_to_repository, false, 'the essay is not added to Pangram\'s similarity repository');
    assert.deepEqual(stub.calls.filter((c) => c.path.endsWith('/status/')).map((c) => c.body), [{ task_ids: ['task-1'] }, { task_ids: ['task-1'] }]);
    assert.ok(stub.calls.every((c) => c.host === 'web.pangram.com'));
  } finally {
    stub.restore();
  }
  const saved = (await getWorkspace(ws)).essayAiChecks[essayId];
  assert.equal(saved.source, 'pangram');
  assert.equal(saved.verdict, 'mixed');
  assert.equal(saved.mixed, 0.2);
  assert.equal(saved.words, 120);
  assert.equal(saved.flagged, undefined, 'passages are not stored');
  assert.equal(publicShareView(await getWorkspace(ws)).essayAiChecks, undefined, 'share links never see checks');

  const broke = stubFetch((p, init, cookie) => signinOk(p, init, cookie) || [402, { error_type: 'no_credits_remaining' }]);
  try {
    const res = await call(scan.POST, '/api/pangram/scan', s.cookie, { essayId });
    assert.equal(res.status, 429);
    assert.match((await res.json()).error, /out of credits/);
  } finally {
    broke.restore();
  }
  const failedTask = stubFetch((p, init, cookie) => signinOk(p, init, cookie) || (p.endsWith('/status/') ? [200, { tasks: [{ task_id: 'task-1', status: 'failed' }] }] : [202, { task_id: 'task-1' }]));
  try {
    assert.equal((await call(scan.POST, '/api/pangram/scan', s.cookie, { essayId })).status, 502);
  } finally {
    failedTask.restore();
  }
});

test('a task id that is not a plain id never reaches a URL', async () => {
  const s = await student();
  const ws = s.account.workspaceId;
  const essayId = (await getWorkspace(ws)).essays.commonApp[0].id;
  await updateWorkspace(ws, (w) => ({ ...w, essayDrafts: { ...w.essayDrafts, [essayId]: words(80) } }));
  await savePangram(ws, { email: 'a@forge.invalid', password: PASSWORD });
  const stub = stubFetch((p, init, cookie) => signinOk(p, init, cookie) || [202, { task_id: '../../evil' }]);
  try {
    assert.equal((await call(scan.POST, '/api/pangram/scan', s.cookie, { essayId })).status, 502);
    assert.ok(!stub.calls.some((c) => c.path.includes('evil')));
  } finally {
    stub.restore();
  }
});

test('a check that finishes after the draft changed is not saved', async () => {
  const s = await student();
  const ws = s.account.workspaceId;
  const essayId = (await getWorkspace(ws)).essays.commonApp[0].id;
  await updateWorkspace(ws, (w) => ({ ...w, essayDrafts: { ...w.essayDrafts, [essayId]: words(80) } }));
  await savePangram(ws, { email: 'a@forge.invalid', password: PASSWORD });
  const scanning = scanOk();
  const stub = stubFetch(async (p, init, cookie) => {
    if (p === '/api/classify-text-sliding-window/') await updateWorkspace(ws, (w) => ({ ...w, essayDrafts: { ...w.essayDrafts, [essayId]: words(90) } }));
    return signinOk(p, init, cookie) || scanning(p, init, cookie);
  });
  try {
    const res = await (await call(scan.POST, '/api/pangram/scan', s.cookie, { essayId })).json();
    assert.equal(res.success, true);
    assert.equal(res.result.flaggedCount, 1);
  } finally {
    stub.restore();
  }
  assert.equal((await getWorkspace(ws)).essayAiChecks, undefined, 'the newer draft keeps no stale verdict');
});

test('reset deletes the Pangram login', async () => {
  const s = await student();
  await savePangram(s.account.workspaceId, { email: 'a@forge.invalid', password: PASSWORD });
  const req = new NextRequest('https://forge.test/api/workspace', { method: 'POST', headers: { cookie: s.cookie, 'content-type': 'application/json', origin: 'https://forge.test' }, body: JSON.stringify({ action: 'reset' }) });
  assert.equal((await workspaceRoute.POST(req)).status, 200);
  assert.equal(await readPangram(s.account.workspaceId), null);
});

test('a refused fresh sign-in marks the saved login failed: no more Pangram calls until it is re-entered', async () => {
  const s = await student();
  const ws = s.account.workspaceId;
  await savePangram(ws, { email: 'a@forge.invalid', password: PASSWORD });
  const stub = stubFetch((p, init, cookie) => (p === '/api/login/' ? [401, { message: 'bad login' }] : signinOk(p, init, cookie)));
  try {
    await assert.rejects(withSession(ws, async () => 'never'), /login/);
    const after = stub.calls.length;
    const saved = await readPangram(ws);
    assert.equal(saved.failed, true);
    assert.equal(saved.password, '', 'the refused password is not kept');
    await assert.rejects(withSession(ws, async () => 'never'), /login/);
    assert.equal(stub.calls.length, after, 'no automatic retry with the refused login');

    const status = (await (await call(pg.GET, '/api/pangram', s.cookie)).json()).data;
    assert.equal(status.connected, false);
    assert.equal(status.failed, true);
    assert.match(status.error, /Pangram sign-in failed/);

    const essayId = (await getWorkspace(ws)).essays.commonApp[0].id;
    await updateWorkspace(ws, (w) => ({ ...w, essayDrafts: { ...w.essayDrafts, [essayId]: words(80) } }));
    const res = await call(scan.POST, '/api/pangram/scan', s.cookie, { essayId });
    assert.equal(res.status, 409);
    assert.match((await res.json()).error, /Pangram sign-in failed. Re-enter your login/);
    assert.equal(stub.calls.length, after, 'the scan does not call Pangram either');
  } finally {
    stub.restore();
  }
  const ok = stubFetch(signinOk);
  try {
    assert.equal((await (await call(pg.POST, '/api/pangram', s.cookie, { action: 'connect', email: 'a@forge.invalid', password: PASSWORD })).json()).data.connected, true);
    assert.equal((await readPangram(ws)).failed, undefined);
  } finally {
    ok.restore();
  }
});

test('workspace ids that change when cleaned are refused, so file name and AAD always match', async () => {
  for (const bad of ['../x', 'a/b', 'ws a', 'x'.repeat(65), '', 'ws\u0000']) {
    await assert.rejects(savePangram(bad, { email: 'a@forge.invalid', password: PASSWORD }), /workspace id/);
    await assert.rejects(readPangram(bad), /workspace id/);
  }
});

test('an oversized Pangram response is cut off while streaming, not after reading it all', async () => {
  const real = globalThis.fetch;
  let pulled = 0;
  const chunk = new Uint8Array(64 * 1024).fill(32);
  globalThis.fetch = async () => new Response(new ReadableStream({
    pull(controller) { pulled += chunk.length; controller.enqueue(chunk); }, // endless, no content-length
  }), { status: 200 });
  try {
    await assert.rejects(signIn('a@forge.invalid', PASSWORD), /upstream/);
    assert.ok(pulled <= 4 * 1024 * 1024 + 4 * chunk.length, `stopped near the cap (read ${pulled} bytes)`);
  } finally {
    globalThis.fetch = real;
  }
});
