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

const { NextRequest } = require('next/server');
const tracker = require('../lib/tracker.ts');
const catalog = require('../lib/catalog/index.ts');
const session = require('../lib/session.ts');
const service = require('../lib/tracker-service.ts');
const oauth = require('../lib/oauth.ts');
const store = require('../lib/store.ts');
const mcpRoute = require('../app/mcp/route.ts');
const appsRoute = require('../app/api/applications/route.ts');

async function isolated(run) {
  const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'forge-apps-'));
  const prev = process.env.CF_DATA_DIR, blob = process.env.BLOB_READ_WRITE_TOKEN;
  process.env.CF_DATA_DIR = dir;
  delete process.env.BLOB_READ_WRITE_TOKEN;
  try { await run(dir); } finally {
    if (prev === undefined) delete process.env.CF_DATA_DIR; else process.env.CF_DATA_DIR = prev;
    if (blob !== undefined) process.env.BLOB_READ_WRITE_TOKEN = blob;
    await fs.promises.rm(dir, { recursive: true, force: true });
  }
}

const app = (over = {}) => ({ ...tracker.newApp({ name: 'Purdue University' }, 1000), ...over });
const result = (over = {}) => ({ checkedAt: 2000, ok: true, error: '', statusText: '', checklist: [], update: '', ...over });

// ── Tracker rules ──────────────────────────────────────────────────────────

test('catalog matching finds schools by name, alias and id', () => {
  assert.equal(tracker.matchCatalog('Purdue University')?.id, 'purdue');
  assert.equal(tracker.matchCatalog('purdue')?.id, 'purdue');
  assert.equal(tracker.matchCatalog('Not A Real College Anywhere'), undefined);
  const a = tracker.newApp({ name: 'Purdue University' });
  assert.equal(a.collegeId, 'purdue');
  assert.match(a.portalUrl, /^https:\/\//);
});

test('portal checks move status forward but never set a decision', () => {
  const missing = result({ checklist: [{ item: 'Transcript', status: 'Awaiting', date: '', done: false, optional: false }] });
  assert.equal(tracker.suggestedStatus(app({ status: 'planning' }), missing), 'submitted');
  const allIn = result({ checklist: [{ item: 'Transcript', status: 'Received', date: '', done: true, optional: false }] });
  assert.equal(tracker.suggestedStatus(app({ status: 'submitted' }), allIn), 'complete');
  assert.equal(tracker.suggestedStatus(app({ status: 'admitted' }), allIn), 'admitted');
  assert.equal(tracker.suggestedStatus(app({ status: 'submitted' }), result({ ok: false, error: 'x' })), 'submitted');
});

test('mid-year reports are not missing until Jan 5', () => {
  const item = (name) => ({ item: name, status: 'Awaiting', date: '', done: false, optional: false });
  const portal = result({ checklist: [item('School Report'), item('Mid-Year Report (Due Feb. 8)'), item('Mid-Year/1st Trimester Grades'), item('Midyear Transcript')] });
  assert.deepEqual(tracker.missingItems(app({ portal }), '2026-11-25'), ['School Report']);
  assert.deepEqual(tracker.missingItems(app({ portal }), '2027-01-04'), ['School Report']);
  assert.deepEqual(tracker.missingItems(app({ portal }), '2027-01-05'), ['School Report', 'Mid-Year Report (Due Feb. 8)', 'Mid-Year/1st Trimester Grades', 'Midyear Transcript']);
  assert.deepEqual(service.viewApp(app({ portal }), '2026-12-01').missing, ['School Report']);
  const other = result({ checklist: [item('Senior Grades'), item('First Semester Grades'), item('Midterm Grades'), item('Final Transcript')] });
  assert.deepEqual(tracker.missingItems(app({ portal: other }), '2026-11-30'), ['Final Transcript']);
  assert.equal(tracker.missingItems(app({ portal: other }), '2027-01-05').length, 4);
});

test('submitted_npy is a waiting status a portal check can move on', () => {
  assert.equal(tracker.isStatus('submitted_npy'), true);
  assert.equal(tracker.statusInfo('submitted_npy').stage, 'waiting');
  const allIn = result({ checklist: [{ item: 'Transcript', status: 'Received', date: '', done: true, optional: false }] });
  assert.equal(tracker.suggestedStatus(app({ status: 'submitted_npy' }), allIn), 'complete');
});

test('a school can ignore financial aid items', () => {
  const item = (name, done = false) => ({ item: name, status: done ? 'Received' : 'Awaiting', date: '', done, optional: false });
  const portal = result({ checklist: [item('Official High School Transcript', true), item('CSS Profile'), item('Free Application for Federal Student Aid (FAFSA)'), item('2025 Parent Federal Tax Return'), item('Mid-Year Grade Report')] });
  assert.deepEqual(tracker.missingItems(app({ portal }), '2027-01-10'), ['CSS Profile', 'Free Application for Federal Student Aid (FAFSA)', '2025 Parent Federal Tax Return', 'Mid-Year Grade Report']);
  const noAid = tracker.editApp(app({ portal }), { ignoreAid: true });
  assert.deepEqual(tracker.missingItems(noAid, '2027-01-10'), ['Mid-Year Grade Report']);
  assert.equal(service.viewApp(noAid, '2026-11-24').portal.checklist.length, 2);
  const onlyAid = result({ checklist: [item('Transcript', true), item('IDOC financial aid documents')] });
  assert.equal(tracker.suggestedStatus(app({ status: 'submitted', ignoreAid: true }), onlyAid), 'complete');
  assert.equal(tracker.suggestedStatus(app({ status: 'submitted' }), onlyAid), 'submitted');
  assert.throws(() => tracker.editApp(app(), { ignoreAid: 'yes' }), /true or false/);
});

test('a failed check keeps the last decision date and round', () => {
  const first = tracker.withResult(app(), result({ decisionDate: '2027-03-15', round: 'RD' }));
  const failed = tracker.withResult(first, result({ checkedAt: 3000, ok: false, error: 'down' }));
  assert.equal(failed.portal.decisionDate, '2027-03-15');
  assert.equal(failed.portal.round, 'RD');
  assert.equal(failed.lastChecked, 2000);
});

test('a saved decision date survives checks until the portal posts a new date', () => {
  // W&L's portal lists April 1 (the notify-by deadline); research saved the projected March 19 release.
  const checked = tracker.withResult(app(), result({ decisionDate: '2027-04-01' }));
  const saved = tracker.withDecisionRelease(checked, { date: '2027-03-19', time: '17:00', tz: 'America/Los_Angeles', projected: true });
  const again = tracker.withResult(saved, result({ checkedAt: 3000, decisionDate: '2027-04-01' }));
  assert.equal(again.decisionDate, '2027-03-19');
  assert.equal(tracker.decisionDateOf(again, '2026-12-16').date, '2027-03-19');
  const moved = tracker.withResult(again, result({ checkedAt: 4000, decisionDate: '2027-03-26' }));
  assert.equal(moved.decisionDate, '', 'a date the portal newly posts wins');
  assert.equal(tracker.decisionDateOf(moved, '2026-12-16').date, '2027-03-26');
});

test('a posted decision stays hidden until revealed', () => {
  const posted = tracker.withResult(app({ status: 'complete' }), result({ statusText: 'Admitted', update: 'View your decision' }));
  assert.equal(tracker.decisionOf(posted).state, 'hidden');
  assert.equal(tracker.shownPortal(posted).statusText, '');
  assert.equal(tracker.shownPortal(posted).update, tracker.DECISION_RECEIVED);
  const seen = tracker.revealDecision(posted);
  assert.deepEqual(tracker.decisionOf(seen), { state: 'revealed', portalText: 'Admitted' });
  assert.equal(tracker.shownPortal(seen).statusText, 'Admitted');
  assert.equal(tracker.decisionOf(app({ status: 'denied' })).state, 'recorded');
});

test('a withdrawn application has no posted decision, even when its portal says Decided', () => {
  // Stony Brook's Slate status reads "Decided" after a withdrawal.
  const withdrawn = tracker.withResult(app({ status: 'withdrawn' }), result({ statusText: 'Decided' }));
  assert.deepEqual(tracker.decisionOf(withdrawn), { state: 'none', portalText: '' });
  assert.equal(tracker.shownPortal(withdrawn).statusText, 'Decided');
  assert.equal(tracker.revealDecision(withdrawn).decisionSeen, undefined);
});

test('the letter’s outcome shows only after the decision is revealed', () => {
  // Binghamton-style: the status page only says an update was posted; the outcome came from the letter.
  const posted = tracker.withResult(app({ status: 'complete' }), result({ statusText: 'Decision Released', update: 'View Update', outcome: 'Admitted' }));
  assert.deepEqual(tracker.decisionOf(posted), { state: 'hidden', portalText: '' });
  assert.equal(tracker.shownPortal(posted).outcome, undefined);
  const seen = tracker.revealDecision(posted);
  assert.deepEqual(tracker.decisionOf(seen), { state: 'revealed', portalText: 'Admitted' });
  // A status that names the outcome itself still wins.
  const named = tracker.revealDecision(tracker.withResult(app(), result({ statusText: 'Waitlisted', update: 'View Update', outcome: 'Admitted' })));
  assert.equal(tracker.decisionOf(named).portalText, 'Waitlisted');
});

test('a round the student picked survives later checks', () => {
  const checked = tracker.withResult(app({ round: '' }), result({ round: 'RD' }));
  const picked = tracker.editApp(checked, { round: 'ED2' }, 2500);
  const again = tracker.withResult(picked, result({ checkedAt: 3000, round: 'RD' }));
  assert.equal(again.round, 'ED2');
  assert.equal(tracker.effectiveRound(again), 'ED2');
  // Picking the round the portal already shows lets a later portal change through.
  const same = tracker.editApp(checked, { round: 'RD' }, 2500);
  assert.equal(tracker.withResult(same, result({ checkedAt: 3000, round: 'EA' })).round, '');
});

test('an opened decision stays open when only the update line changes', () => {
  const posted = tracker.withResult(app({ status: 'complete' }), result({ statusText: 'Decided', update: 'View Update' }));
  const seen = tracker.revealDecision(posted);
  const later = tracker.withResult(seen, result({ checkedAt: 3000, statusText: 'Decided', update: 'Admitted Student Programs' }));
  assert.equal(tracker.decisionOf(later).state, 'revealed');
  // A new status is a new decision, and stays hidden.
  const changed = tracker.withResult(seen, result({ checkedAt: 3000, statusText: 'Admitted', update: 'View Update' }));
  assert.equal(tracker.decisionOf(changed).state, 'hidden');
  // A status that isn't a decision by itself ("Complete" + a posted update) still hides a new update.
  const plain = tracker.revealDecision(tracker.withResult(app({ status: 'complete' }), result({ statusText: 'Complete', update: 'View Update' })));
  const next = tracker.withResult(plain, result({ checkedAt: 3000, statusText: 'Complete', update: 'View your decision' }));
  assert.equal(tracker.decisionOf(next).state, 'hidden');
});

test('edits are validated', () => {
  assert.throws(() => tracker.editApp(app(), { status: 'accepted' }), /Unknown status/);
  assert.throws(() => tracker.editApp(app(), { deadline: 'Jan 1' }), /yyyy-mm-dd/);
  assert.throws(() => tracker.editApp(app(), { portalUrl: 'javascript:alert(1)' }), /https/);
  const e = tracker.editApp(app(), { status: 'submitted', round: 'EA', deadline: '2026-11-01' }, 5000);
  assert.equal(e.status, 'submitted');
  assert.equal(e.round, 'EA');
  assert.equal(e.updatedAt, 5000);
});

test('next date prefers the deadline while working, then the decision date (estimated when unknown)', () => {
  const working = app({ deadline: '2026-11-15', round: 'EA' });
  assert.deepEqual(tracker.nextDate(working, '2026-11-01'), { date: '2026-11-15', kind: 'Deadline', estimated: false });
  const waiting = app({ status: 'submitted', round: 'EA' });
  const next = tracker.nextDate(waiting, '2026-11-20');
  assert.equal(next?.kind, 'Decision');
  assert.equal(tracker.nextDate(app({ status: 'admitted' }), '2026-11-20'), null);
});

test('old shortlist statuses migrate into the tracker once', () => {
  const t = tracker.migrateOldStatuses(tracker.emptyTracker(), [{ slug: 'purdue', name: 'Purdue University' }, { slug: 'x', name: 'X College' }], { purdue: { status: 'accepted' }, x: { status: 'researching' } });
  assert.equal(t.apps.length, 1);
  assert.equal(t.apps[0].status, 'admitted');
  assert.equal(t.apps[0].slug, 'purdue');
});

// ── Sessions ──────────────────────────────────────────────────────────────

test('session cookies are signed and expire', () => {
  const v = session.signSession({ sub: 'xa_TEST', workspaceId: 'ws-12345678', email: 'a@b.co', name: 'A' });
  assert.equal(session.readSession(v)?.workspaceId, 'ws-12345678');
  const [body, sig] = v.split('.');
  const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body, 'base64url')), workspaceId: 'someone-else' })).toString('base64url');
  assert.equal(session.readSession(`${forged}.${sig}`), null);
  assert.equal(session.readSession(v, Date.now() + 200 * 86400_000), null);
});

test('first sign-in moves the anonymous workspace to a new id that only the account can open', () => isolated(async () => {
  await store.updateWorkspace('anon-workspace-1', (w) => ({ ...w, applicant: { ...w.applicant, name: 'Kept' } }));
  const a = await session.signInAccount({ sub: 'xa_ONE', email: 'one@x.co', name: 'One' }, 'anon-workspace-1');
  assert.notEqual(a.workspaceId, 'anon-workspace-1');
  assert.equal((await store.getWorkspace(a.workspaceId)).applicant.name, 'Kept');
  assert.equal((await store.getWorkspace('anon-workspace-1')).applicant.name, '', 'old id now opens an empty workspace');
  const again = await session.signInAccount({ sub: 'xa_ONE', email: 'one@x.co', name: 'One' }, 'other-anon-ws');
  assert.equal(again.workspaceId, a.workspaceId);
  const { getWorkspaceId } = require('../lib/workspace-cookie.ts');
  const anonReq = new NextRequest('http://localhost/api/workspace', { headers: { cookie: `cf_workspace=${a.workspaceId}` } });
  assert.notEqual((await getWorkspaceId(anonReq)).id, a.workspaceId, 'an account workspace never opens from the anonymous cookie');
}));

// ── Tracker service and logins ────────────────────────────────────────────

test('logins are encrypted at rest and never come back in views', () => isolated(async (dir) => {
  const ws = 'svc-workspace-1';
  const added = await service.addApp(ws, { name: 'Purdue University', status: 'submitted' });
  await service.setLogin(ws, added.id, { username: 'student@example.com', password: 'hunter2-secret' });
  const raw = fs.readFileSync(path.join(dir, 'logins', `${ws}.json`), 'utf8');
  assert.doesNotMatch(raw, /hunter2|student@example/);
  const listed = await service.listApps(ws);
  assert.doesNotMatch(JSON.stringify(listed), /hunter2/);
  assert.deepEqual(listed.apps[0].login, { username: 'student@example.com', hasPassword: true });
  assert.ok(fs.existsSync(path.join(dir, 'autocheck', `${ws}.json`)));
  const logins = await require('../lib/portal-logins.ts').readLogins(ws);
  assert.equal(logins[added.id].password, 'hunter2-secret');
  await service.setAutocheck(ws, false);
  assert.ok(!fs.existsSync(path.join(dir, 'autocheck', `${ws}.json`)));
  await service.removeApp(ws, 'Purdue');
  assert.deepEqual(await require('../lib/portal-logins.ts').readLogins(ws), {});
}));

test('adding the same school twice links instead of duplicating', () => isolated(async () => {
  const ws = 'svc-workspace-2';
  await service.addApp(ws, { name: 'Purdue University' });
  await service.addApp(ws, { name: 'purdue university', slug: 'purdue-u' });
  const t = await service.listApps(ws);
  assert.equal(t.apps.length, 1);
  // The first add already put Purdue on the college list, so the application stays linked to that row.
  const colleges = (await store.getWorkspace(ws)).colleges;
  assert.equal(colleges.length, 1);
  assert.equal(t.apps[0].slug, colleges[0].slug);
  await assert.rejects(service.updateApp(ws, 'Nowhere State', { status: 'admitted' }), /No application matches/);
}));

test('share view hides unrevealed decisions and logins', () => isolated(async () => {
  const ws = 'svc-workspace-3';
  const added = await service.addApp(ws, { name: 'Purdue University' });
  await service.setLogin(ws, added.id, { username: 'u', password: 'p' });
  await store.updateWorkspace(ws, (w) => ({ ...w, tracker: tracker.replaceApp(w.tracker, tracker.withResult(w.tracker.apps[0], result({ statusText: 'Admitted', update: 'Decision posted' }))) }));
  const shared = store.publicShareView(await store.getWorkspace(ws));
  const text = JSON.stringify(shared.tracker);
  assert.doesNotMatch(text, /Admitted|"login"|decisionSeen/);
}));

// ── College Apps import ─────────────────────────────────────────────────────

test('imports a College Apps vault: derives the same keys, decrypts, maps schools and logins', () => isolated(async (dir) => {
  const email = 'student@example.com', password = 'correct horse';
  const salt = crypto.createHash('sha256').update('collegeapps.n3el.dev/v1/' + email).digest();
  const master = crypto.pbkdf2Sync(password, salt, 600000, 32, 'sha256');
  const authKey = Buffer.from(crypto.hkdfSync('sha256', master, Buffer.alloc(0), 'collegeapps auth', 32)).toString('hex');
  const encKey = Buffer.from(crypto.hkdfSync('sha256', master, Buffer.alloc(0), 'collegeapps vault', 32));
  const vault = { version: 1, apps: [
    { id: 'a1', collegeId: 'purdue', name: 'Purdue University', portalName: 'Slate', portalUrl: 'https://admissions.purdue.edu/apply/status', platform: 'slate', status: 'complete', round: 'EA', deadline: '2026-11-01', decisionDate: '', notes: 'n', checklist: [{ id: 'c', text: 'Send scores', done: false }], lastChecked: null, logins: [{ id: 'l', label: 'x', url: 'https://admissions.purdue.edu', username: 'stu', password: 'pw' }], createdAt: 1, updatedAt: 1 },
    { id: 'a2', collegeId: null, name: 'Gone College', deleted: true, logins: [], checklist: [] },
  ] };
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', encKey, iv);
  const ct = Buffer.concat([c.update(JSON.stringify(vault)), c.final(), c.getAuthTag()]);
  const ciphertext = `v1.${iv.toString('base64')}.${ct.toString('base64')}`;
  const calls = [];
  const realFetch = global.fetch;
  global.fetch = async (url, init = {}) => {
    calls.push(String(url));
    if (String(url).endsWith('/api/auth/login')) {
      const body = JSON.parse(init.body);
      if (body.authKey !== authKey) return new Response('{}', { status: 401 });
      return new Response('{"user":{}}', { status: 200, headers: { 'set-cookie': 'ca_session=tok123; Path=/; HttpOnly' } });
    }
    if (String(url).endsWith('/api/vault')) {
      assert.equal(init.headers.cookie, 'ca_session=tok123');
      return Response.json({ ciphertext, version: 3 });
    }
    return new Response('{}', { status: 200 });
  };
  try {
    await assert.rejects(service.importFromCollegeApps('imp-ws', email, 'wrong password'), /don't match/);
    const r = await service.importFromCollegeApps('imp-ws', email, password);
    assert.equal(r.added, 1);
    const a = r.tracker.apps[0];
    assert.equal(a.status, 'complete');
    assert.equal(a.round, 'EA');
    assert.match(a.notes, /\[ \] Send scores/);
    assert.deepEqual(a.login, { username: 'stu', hasPassword: true });
    assert.ok(calls.some((u) => u.endsWith('/api/auth/logout')));
    const again = await service.importFromCollegeApps('imp-ws', email, password);
    assert.equal(again.added, 0);
    // The move is remembered by a hash of the email, never the email itself.
    const hash = crypto.createHash('sha256').update(email).digest('hex');
    const moved = fs.readFileSync(path.join(dir, 'collegeapps-moved', `${hash}.json`), 'utf8');
    assert.doesNotMatch(moved, /student@example\.com/);
  } finally {
    global.fetch = realFetch;
  }
}));

// ── OAuth and MCP ───────────────────────────────────────────────────────────

const pkce = () => {
  const verifier = crypto.randomBytes(40).toString('base64url');
  return { verifier, challenge: crypto.createHash('sha256').update(verifier).digest('base64url') };
};

async function connect(ws, sub = 'xa_MCP') {
  const client = await oauth.registerClient({ client_name: 'Grok', redirect_uris: ['https://grok.com/oauth/callback'] });
  const { verifier, challenge } = pkce();
  const q = new URLSearchParams({ client_id: client.client_id, redirect_uri: 'https://grok.com/oauth/callback', response_type: 'code', code_challenge: challenge, code_challenge_method: 'S256', state: 's1' });
  const ar = await oauth.checkAuthorize(q);
  const code = await oauth.issueCode(ar.client, ar.redirect_uri, ar.code_challenge, sub, ws);
  const tokens = await oauth.exchange(new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: ar.redirect_uri, code_verifier: verifier, client_id: client.client_id }));
  return { client, tokens, sub };
}

test('registration rejects unsafe redirect URIs', async () => {
  await assert.rejects(oauth.registerClient({ redirect_uris: ['javascript:alert(1)'] }), /redirect_uris/);
  await assert.rejects(oauth.registerClient({ redirect_uris: ['http://evil.example/cb'] }), /redirect_uris/);
  assert.ok(oauth.validRedirectUri('http://127.0.0.1:3333/cb'));
  assert.ok(oauth.validRedirectUri('cursor://anysphere.cursor-mcp/oauth/callback'));
});

test('OAuth: PKCE, single-use codes, refresh rotation and disconnect', () => isolated(async () => {
  const client = await oauth.registerClient({ client_name: 'Grok', redirect_uris: ['https://grok.com/cb'] });
  const { verifier, challenge } = pkce();
  const code = await oauth.issueCode(client, 'https://grok.com/cb', challenge, 'xa_OA', 'ws-oauth-1');
  await assert.rejects(oauth.exchange(new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: 'https://grok.com/cb', code_verifier: 'x'.repeat(43) })), /PKCE|invalid/);
  const code2 = await oauth.issueCode(client, 'https://grok.com/cb', challenge, 'xa_OA', 'ws-oauth-1');
  const tokens = await oauth.exchange(new URLSearchParams({ grant_type: 'authorization_code', code: code2, redirect_uri: 'https://grok.com/cb', code_verifier: verifier }));
  assert.equal((await oauth.verifyAccess(`Bearer ${tokens.access_token}`)).workspaceId, 'ws-oauth-1');
  const refreshed = await oauth.exchange(new URLSearchParams({ grant_type: 'refresh_token', refresh_token: tokens.refresh_token }));
  assert.equal((await oauth.verifyAccess(`Bearer ${refreshed.access_token}`)).workspaceId, 'ws-oauth-1');
  // Disconnect ends both the access token and the rotated refresh token.
  const grants = await oauth.listGrants('xa_OA');
  assert.equal(grants.length, 2);
  for (const g of grants) await oauth.revokeGrant('xa_OA', g.grantId);
  assert.equal(await oauth.verifyAccess(`Bearer ${refreshed.access_token}`), null);
  await assert.rejects(oauth.exchange(new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refreshed.refresh_token })), /removed|invalid/);
  // Replaying an old refresh token is treated as theft.
  const code3 = await oauth.issueCode(client, 'https://grok.com/cb', challenge, 'xa_OA', 'ws-oauth-1');
  const t3 = await oauth.exchange(new URLSearchParams({ grant_type: 'authorization_code', code: code3, redirect_uri: 'https://grok.com/cb', code_verifier: verifier }));
  const r3 = await oauth.exchange(new URLSearchParams({ grant_type: 'refresh_token', refresh_token: t3.refresh_token }));
  await assert.rejects(oauth.exchange(new URLSearchParams({ grant_type: 'refresh_token', refresh_token: t3.refresh_token })), /invalid or expired/);
  assert.equal(await oauth.verifyAccess(`Bearer ${r3.access_token}`), null);
}));

const rpc = (token, body) => new Request('http://localhost/mcp', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });

test('MCP: unauthenticated requests point to the OAuth metadata', async () => {
  const res = await mcpRoute.POST(rpc(null, { jsonrpc: '2.0', id: 1, method: 'tools/list' }));
  assert.equal(res.status, 401);
  assert.match(res.headers.get('www-authenticate'), /resource_metadata="http:\/\/localhost\/\.well-known\/oauth-protected-resource\/mcp"/);
});

test('MCP: initialize, list tools, add and update an application, record a decision', () => isolated(async () => {
  const { tokens } = await connect('mcp-ws-1');
  const t = tokens.access_token;
  const init = await (await mcpRoute.POST(rpc(t, { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'grok', version: '1' } } }))).json();
  assert.equal(init.result.protocolVersion, '2025-06-18');
  assert.equal((await mcpRoute.POST(rpc(t, { jsonrpc: '2.0', method: 'notifications/initialized' }))).status, 202);
  const list = await (await mcpRoute.POST(rpc(t, { jsonrpc: '2.0', id: 2, method: 'tools/list' }))).json();
  const names = list.result.tools.map((x) => x.name);
  for (const n of ['list_applications', 'add_application', 'update_application', 'record_decision', 'reveal_decision', 'upcoming_dates', 'check_portals']) assert.ok(names.includes(n), n);
  assert.equal(list.result.tools.find((x) => x.name === 'update_application').inputSchema.type, 'object');
  const call = async (name, args) => (await (await mcpRoute.POST(rpc(t, { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name, arguments: args } }))).json()).result;
  const added = await call('add_application', { school: 'Purdue University', round: 'EA', deadline: '2026-11-01' });
  assert.equal(added.isError, undefined);
  assert.equal(added.structuredContent.round, 'EA');
  const bad = await call('update_application', { school: 'Purdue', status: 'accepted' });
  assert.equal(bad.isError, true);
  const decided = await call('record_decision', { school: 'Purdue', decision: 'admitted', note: 'Honors college too' });
  assert.equal(decided.structuredContent.status, 'admitted');
  assert.equal(decided.structuredContent.decision_note, 'Honors college too');
  const renoted = await call('update_application', { school: 'Purdue', decision_note: 'Scholarship letter coming' });
  assert.equal(renoted.structuredContent.decision_note, 'Scholarship letter coming');
  const listed = await call('list_applications', {});
  assert.equal(listed.structuredContent.count, 1);
  const missing = await call('get_application', { school: 'Nowhere' });
  assert.equal(missing.isError, true);
}));

// ── Applications API ─────────────────────────────────────────────────────────

test('applications API requires a session and never returns passwords', () => isolated(async () => {
  const signedOut = await appsRoute.GET(new NextRequest('http://localhost/api/applications'));
  assert.equal(signedOut.status, 401);
  const cookie = `forge_session=${session.signSession({ sub: 'xa_API', workspaceId: 'api-ws-1', email: 'a@b.co', name: 'A' })}`;
  const post = (body, origin) => appsRoute.POST(new NextRequest('http://localhost/api/applications', { method: 'POST', headers: { cookie, 'content-type': 'application/json', ...(origin ? { origin } : {}) }, body: JSON.stringify(body) }));
  assert.equal((await post({ action: 'add', name: 'Purdue University' }, 'https://evil.example')).status, 403);
  const added = await (await post({ action: 'add', name: 'Purdue University', status: 'submitted' })).json();
  assert.equal(added.success, true);
  assert.equal((await post({ action: 'add', name: 'Tiny College', portalUrl: 'javascript:alert(1)' })).status, 400);
  const withLogin = await (await post({ action: 'login', id: added.app.id, username: 'stu', password: 'topsecret' })).json();
  assert.doesNotMatch(JSON.stringify(withLogin), /topsecret/);
  const invalid = await post({ action: 'update', id: added.app.id, edit: { status: 'accepted' } });
  assert.equal(invalid.status, 400);
}));

// ── Review fixes ─────────────────────────────────────────────────────────────

test('a failed check keeps the last good result, and an older result never replaces a newer one', () => {
  const posted = tracker.withResult(app({ status: 'complete' }), result({ checkedAt: 5000, statusText: 'Admitted', update: 'View decision' }));
  const failed = tracker.withResult(posted, result({ checkedAt: 6000, ok: false, error: 'Duo push needed' }));
  assert.equal(tracker.decisionOf(failed).state, 'hidden');
  assert.equal(failed.lastFailure.error, 'Duo push needed');
  const stale = tracker.withResult(posted, result({ checkedAt: 4000, statusText: 'Awaiting materials' }));
  assert.equal(stale.portal.statusText, 'Admitted');
});

test('moving a portal to another host forgets its login; checks only go to the saved host', () => isolated(async () => {
  const ws = 'svc-bind-1';
  const custom = await service.addApp(ws, { name: 'Tiny Slate College', portalUrl: 'https://apply.tiny.edu/apply/status' });
  await service.setLogin(ws, custom.id, { username: 'u', password: 'p' });
  const { planCheck } = require('../lib/portal-check.ts');
  const logins = require('../lib/portal-logins.ts');
  let saved = (await logins.readLogins(ws))[custom.id];
  assert.equal(saved.host, 'apply.tiny.edu');
  let current = (await store.getWorkspace(ws)).tracker.apps[0];
  assert.equal(planCheck(current, saved).ok, true);
  assert.equal(planCheck({ ...current, portalUrl: 'https://evil.example/apply/status' }, saved).ok, false);
  const moved = await service.updateApp(ws, custom.id, { portalUrl: 'https://evil.example/apply/status' });
  assert.equal(moved.login, null);
  assert.equal((await logins.readLogins(ws))[custom.id], undefined);
  const purdue = await service.addApp(ws, { name: 'Purdue University' });
  await service.setLogin(ws, purdue.id, { username: 'u', password: 'p' });
  saved = (await logins.readLogins(ws))[purdue.id];
  current = (await store.getWorkspace(ws)).tracker.apps.find((a) => a.id === purdue.id);
  const plan = planCheck({ ...current, portalUrl: 'https://evil.example/x' }, saved);
  assert.match(plan.url, /purdue\.edu/, 'a catalog school falls back to its own portal, never the edited link');
}));

test('automatic checks respect the off switch', () => isolated(async () => {
  const ws = 'svc-auto-1';
  const a = await service.addApp(ws, { name: 'Purdue University' });
  await service.setLogin(ws, a.id, { username: 'u', password: 'p' });
  await service.setAutocheck(ws, false);
  const { runChecks } = require('../lib/portal-check.ts');
  assert.deepEqual(await runChecks(ws, { onlyDue: true }), []);
}));

test('a replayed authorization code ends the grant', () => isolated(async () => {
  const client = await oauth.registerClient({ client_name: 'Grok', redirect_uris: ['https://grok.com/cb'] });
  const { verifier, challenge } = pkce();
  const code = await oauth.issueCode(client, 'https://grok.com/cb', challenge, 'xa_RP', 'ws-rp');
  const form = () => new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: 'https://grok.com/cb', code_verifier: verifier });
  const tokens = await oauth.exchange(form());
  await assert.rejects(oauth.exchange(form()), /invalid or expired/);
  assert.equal(await oauth.verifyAccess(`Bearer ${tokens.access_token}`), null);
}));

test('workspace responses never carry an unopened decision', () => {
  const posted = tracker.withResult(app({ status: 'complete' }), result({ statusText: 'Admitted', update: 'Decision posted' }));
  const body = store.redactWorkspaceBody({ success: true, data: { tracker: { autocheck: true, apps: [posted] } } });
  assert.doesNotMatch(JSON.stringify(body), /Admitted/);
  const seen = tracker.revealDecision(posted);
  const open = store.redactWorkspaceBody({ tracker: { autocheck: true, apps: [seen] } });
  assert.match(JSON.stringify(open), /Admitted/);
  assert.doesNotMatch(JSON.stringify(open), /decisionSeen/);
});

test('an agent can set an expected decision date over MCP, replacing the estimate, and clear it again', () => isolated(async () => {
  const ws = 'mcp-decision-date-1';
  await service.addApp(ws, { name: 'Purdue University', status: 'submitted', round: 'EA' });
  const { callTool } = require('../lib/mcp-tools.ts');
  const before = (await callTool(ws, 'get_application', { school: 'Purdue' })).structuredContent;
  assert.match(before.decision_date, /estimated from last year/);
  const set = await callTool(ws, 'update_application', { school: 'Purdue', decision_date: '2027-01-10' });
  assert.equal(set.isError, undefined, JSON.stringify(set));
  assert.equal(set.structuredContent.decision_date, '2027-01-10');
  const upcoming = JSON.stringify((await callTool(ws, 'upcoming_dates', { days: 400 })).structuredContent);
  assert.match(upcoming, /2027-01-10/);
  const bad = await callTool(ws, 'update_application', { school: 'Purdue', decision_date: 'Jan 10' });
  assert.equal(bad.isError, true);
  const cleared = await callTool(ws, 'update_application', { school: 'Purdue', decision_date: '' });
  assert.match(cleared.structuredContent.decision_date, /estimated from last year/);
}));

test('MCP and the copilot can set, change and clear a decision release time', () => isolated(async () => {
  const ws = 'mcp-decision-time-1';
  await service.addApp(ws, { name: 'Purdue University', status: 'submitted', round: 'EA' });
  const { callTool } = require('../lib/mcp-tools.ts');
  const noDate = await callTool(ws, 'update_application', { school: 'Purdue', decision_time: '19:00', decision_timezone: 'America/New_York' });
  assert.equal(noDate.isError, true);
  assert.match(noDate.content[0].text, /decision date first/);
  const timed = await callTool(ws, 'update_application', { school: 'Purdue', decision_date: '2027-01-10', decision_time: '19:00', decision_timezone: 'America/New_York' });
  assert.equal(timed.isError, undefined, JSON.stringify(timed));
  assert.equal(timed.structuredContent.decision_time, '19:00 America/New_York');
  const noZone = await callTool(ws, 'update_application', { school: 'Purdue', decision_time: '18:00', decision_timezone: '' });
  assert.equal(noZone.isError, true);
  const researched = await callTool(ws, 'set_decision_release', { school: 'Purdue', date: '2027-01-12', time: '17:00', timezone: 'America/Indiana/Indianapolis', projected: true, source_url: 'https://admissions.purdue.edu/dates' });
  assert.equal(researched.isError, undefined, JSON.stringify(researched));
  // Changing only the time keeps the projected label.
  const retimed = await callTool(ws, 'update_application', { school: 'Purdue', decision_time: '18:30' });
  assert.match(retimed.structuredContent.decision_time, /^18:30 America\/(Indiana\/)?Indianapolis$/);
  assert.match(retimed.structuredContent.decision_date, /2027-01-12 \(projected\)/);
  const listed = (await callTool(ws, 'get_decision_dates', {})).structuredContent.schools[0];
  assert.equal(listed.source, 'https://admissions.purdue.edu/dates');
  const cleared = await callTool(ws, 'update_application', { school: 'Purdue', decision_time: '' });
  assert.equal(cleared.structuredContent.decision_time, null);
  const { bridgeToolSpecs } = require('../lib/copilot-bridge-tools.ts');
  const bridged = bridgeToolSpecs(new Set()).filter((t) => ['update_application', 'set_decision_release', 'get_decision_dates', 'set_calendar_options'].includes(t.name));
  assert.equal(bridged.length, 4);
  assert.ok(bridged.find((t) => t.name === 'update_application').parameters.properties.decision_time);
}));

test('record_decision resolves the school like every other tool and sets its own decision note', () => isolated(async () => {
  const ws = 'mcp-resolve-1';
  await service.addApp(ws, { name: 'Michigan State University', notes: 'MSU notes' });
  await service.addApp(ws, { name: 'University of Michigan', notes: 'UM notes' });
  const { callTool } = require('../lib/mcp-tools.ts');
  const r = await callTool(ws, 'record_decision', { school: 'umich', decision: 'admitted', note: 'Honors' });
  assert.equal(r.isError, undefined, JSON.stringify(r));
  assert.equal(r.structuredContent.school, 'University of Michigan');
  assert.equal(r.structuredContent.notes, 'UM notes');
  assert.equal(r.structuredContent.decision_note, 'Honors');
  const msu = (await callTool(ws, 'get_application', { school: 'Michigan State' })).structuredContent;
  assert.equal(msu.decision_note, null);
}));

test('a workspace another account owns is never adopted', () => isolated(async () => {
  await store.updateWorkspace('anon-owned-01', (w) => ({ ...w, applicant: { ...w.applicant, name: 'Victim' } }));
  const victim = await session.signInAccount({ sub: 'xa_VICTIM', email: 'v@x.co', name: 'V' }, 'anon-owned-01');
  const attacker = await session.signInAccount({ sub: 'xa_ATTACK', email: 'a@x.co', name: 'A' }, victim.workspaceId);
  assert.notEqual(attacker.workspaceId, victim.workspaceId);
  assert.equal((await store.getWorkspace(attacker.workspaceId)).applicant.name, '');
  assert.equal((await store.getWorkspace(victim.workspaceId)).applicant.name, 'Victim');
}));

test('an older good check after a newer failure keeps the failure', () => {
  const good = tracker.withResult(app(), result({ checkedAt: 2000, statusText: 'Submitted' }));
  const failed = tracker.withResult(good, result({ checkedAt: 4000, ok: false, error: 'down' }));
  const slow = tracker.withResult(failed, result({ checkedAt: 3000, statusText: 'Complete' }));
  assert.equal(slow.portal.statusText, 'Complete');
  assert.equal(slow.lastFailure.at, 4000);
  const olderFail = tracker.withResult(failed, result({ checkedAt: 3500, ok: false, error: 'older' }));
  assert.equal(olderFail.lastFailure.error, 'down');
});

test('tracking a shortlist school keeps its calendar deadline until the application has one', () => {
  const { exportCalendar } = require('../lib/export.ts');
  const base = { applicant: {}, profile: { gradYear: 2027 }, criticalDates: [], scholarships: [], recommendations: [], colleges: [{ slug: 'p', name: 'Purdue University', deadline: '2026-11-01' }] };
  const tracked = { ...base, tracker: { autocheck: true, apps: [{ ...app({ slug: 'p' }) }] } };
  assert.match(exportCalendar(tracked).text, /Purdue/);
});

// ── Progress page: follow-ups, flags, submitted dates, sharing ───────────────

test('moving past working records a submitted date once', () => {
  const sent = tracker.editApp(app({ status: 'in_progress' }), { status: 'submitted' }, Date.parse('2026-10-22T18:00:00Z'));
  assert.equal(sent.submittedAt, '2026-10-22');
  const later = tracker.editApp(sent, { status: 'complete' }, Date.parse('2026-11-02T18:00:00Z'));
  assert.equal(later.submittedAt, '2026-10-22');
  assert.equal(tracker.editApp(app(), { status: 'submitted', submittedAt: '2026-10-01' }).submittedAt, '2026-10-01');
});

test('follow-ups and flags through the service and MCP', () => isolated(async () => {
  const ws = 'progress-ws-1';
  await service.addApp(ws, { name: 'Stony Brook University', round: 'EA', status: 'complete' });
  const { callTool } = require('../lib/mcp-tools.ts');
  const fu = await callTool(ws, 'add_follow_up', { school: 'Stony Brook', text: 'Counselor uploads SUNY counselor form', due: '2026-11-01' });
  assert.equal(fu.structuredContent.follow_ups.length, 1);
  const fl = await callTool(ws, 'add_flag', { text: "Ms. Williamson's evaluation shows Not Started", scope: 'All Common App schools' });
  assert.equal(fl.structuredContent.flags.length, 1);
  const list = (await callTool(ws, 'list_applications', {})).structuredContent;
  assert.equal(list.flags[0].scope, 'All Common App schools');
  const done = await callTool(ws, 'complete_follow_up', { school: 'Stony Brook', follow_up_id: list.applications[0].follow_ups[0].id });
  assert.equal(done.structuredContent.follow_ups.length, 0);
  const cleared = await callTool(ws, 'resolve_flag', { flag_id: list.flags[0].id });
  assert.equal(cleared.structuredContent.flags.length, 0);
  const bad = await callTool(ws, 'add_follow_up', { school: 'Stony Brook', text: 'x', due: 'Nov 1' });
  assert.equal(bad.isError, true);
}));

test('progress links show applications and decisions, never notes, logins, essays or unopened decisions', () => isolated(async () => {
  const ws = 'share-ws-1';
  const a = await service.addApp(ws, { name: 'Purdue University', status: 'complete', notes: 'private note about aid' });
  await service.setLogin(ws, a.id, { username: 'stu', password: 'secretpw' });
  await service.addApp(ws, { name: 'University of Michigan', status: 'admitted' });
  await store.updateWorkspace(ws, (w) => ({ ...w, applicant: { ...w.applicant, name: 'Mira Patel' }, essayDrafts: { ps: 'my essay text' },
    tracker: tracker.replaceApp(w.tracker, { ...tracker.withResult(w.tracker.apps[0], result({ checkedAt: Date.now(), statusText: 'Admitted', update: 'Decision posted' })), decisionNote: 'unopened decision note' }) }));
  await service.updateApp(ws, 'University of Michigan', { decisionNote: 'Honors college too' });
  const { callTool } = require('../lib/mcp-tools.ts');
  const created = (await callTool(ws, 'create_share_link', { label: 'Mom and Dad' })).structuredContent;
  assert.equal(created.scope, 'progress');
  const token = new URL(created.url).searchParams.get('t');
  const route = require('../app/api/share/[token]/route.ts');
  const res = await route.GET(new NextRequest('http://localhost/api/share/' + token), { params: Promise.resolve({ token }) });
  const body = await res.json();
  assert.equal(body.data.scope, 'progress');
  assert.equal(body.data.applicant.name, 'Mira');
  const text = JSON.stringify(body);
  for (const leak of ['secretpw', 'stu"', 'private note', 'my essay text', 'Patel', 'unopened decision note']) assert.ok(!text.includes(leak), leak);
  const purdue = body.data.progress.apps.find((x) => x.name === 'Purdue University');
  assert.equal(purdue.decision.state, 'hidden');
  assert.equal(purdue.portal.statusText, '');
  assert.equal(body.data.progress.apps.find((x) => x.name === 'University of Michigan').statusLabel, 'Admitted');
  assert.equal(body.data.progress.apps.find((x) => x.name === 'University of Michigan').decisionNote, 'Honors college too');
  const links = (await callTool(ws, 'list_share_links', {})).structuredContent.links;
  assert.equal(links.length, 1);
  await callTool(ws, 'revoke_share_link', { link: created.url });
  const gone = await route.GET(new NextRequest('http://localhost/api/share/' + token), { params: Promise.resolve({ token }) });
  assert.equal(gone.status, 404);
}));

test('MCP cannot reach essays through share links, and progress links only show progress-link notes', () => isolated(async () => {
  const ws = 'share-ws-2';
  await service.addApp(ws, { name: 'Purdue University' });
  const sharing = require('../lib/sharing.ts');
  const full = await sharing.createShareLink(ws, 'full', 'Advisor');
  const { callTool } = require('../lib/mcp-tools.ts');
  const links = (await callTool(ws, 'list_share_links', {})).structuredContent.links;
  assert.equal(links.find((l) => l.scope === 'full').url, null);
  assert.ok(!JSON.stringify(links).includes(full.token));
  const created = (await callTool(ws, 'create_share_link', { label: 'Mom', scope: 'full' })).structuredContent;
  assert.equal(created.scope, 'progress');
  const route = require('../app/api/share/[token]/route.ts');
  const post = (token, body) => route.POST(new NextRequest('http://localhost/api/share/' + token, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), { params: Promise.resolve({ token }) });
  await post(full.token, { body: 'Your essay line about grandma is great', author: 'Advisor', essayId: 'ps' });
  const progressToken = new URL(created.url).searchParams.get('t');
  await post(progressToken, { body: 'Proud of you', author: 'Mom' });
  const view = await (await route.GET(new NextRequest('http://localhost/api/share/' + progressToken), { params: Promise.resolve({ token: progressToken }) })).json();
  assert.deepEqual(view.data.advisorNotes.map((n) => n.body), ['Proud of you']);
}));

test('follow-ups never drop open items', () => {
  let a = app();
  for (let i = 0; i < 30; i++) a = tracker.addFollowUp(a, `task ${i}`);
  assert.throws(() => tracker.addFollowUp(a, 'one more'), /30 open/);
  a = tracker.setFollowUp(a, a.followUps[0].id, { done: true });
  a = tracker.addFollowUp(a, 'one more');
  assert.equal(a.followUps.filter((f) => !f.done).length, 30);
});

test('the consent form works with what browsers really send (Origin: null, Sec-Fetch-Site) and refuses cross-site posts', () => isolated(async () => {
  const authz = require('../app/oauth/authorize/route.ts');
  const client = await oauth.registerClient({ client_name: 'Grok', redirect_uris: ['https://grok.com/cb'] });
  const cookie = `forge_session=${session.signSession({ sub: 'xa_CONSENT', workspaceId: 'consent-ws', email: 'c@x.co', name: 'C' })}`;
  const q = new URLSearchParams({ response_type: 'code', client_id: client.client_id, redirect_uri: 'https://grok.com/cb', code_challenge: 'a'.repeat(43), code_challenge_method: 'S256', state: 's' });
  const page = await (await authz.GET(new NextRequest('http://localhost/oauth/authorize?' + q, { headers: { cookie } }))).text();
  const consent = page.match(/name="consent" value="([^"]+)"/)[1];
  const post = (headers) => authz.POST(new NextRequest('http://localhost/oauth/authorize', { method: 'POST', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded', ...headers }, body: new URLSearchParams({ consent, decision: 'allow' }) }));
  const ok = await post({ origin: 'null', 'sec-fetch-site': 'same-origin' });
  assert.equal(ok.status, 302);
  assert.match(ok.headers.get('location'), /^https:\/\/grok\.com\/cb\?code=/);
  const evil = await post({ origin: 'https://evil.example', 'sec-fetch-site': 'cross-site' });
  assert.equal(evil.status, 400);
}));

test('UC campuses match by their full names, and older saved schools relink to the catalog', () => {
  for (const [full, id] of [['University of California, Berkeley', 'berkeley'], ['University of California, Los Angeles', 'ucla'], ['University of California, San Diego', 'ucsd'], ['University of California, Santa Cruz', 'ucsc'], ['University of California, Merced', 'ucmerced']]) {
    assert.equal(tracker.matchCatalog(full)?.id, id, full);
  }
  const stale = { ...app(), collegeId: null, name: 'University of California, Davis', portalName: 'Applicant portal', portalUrl: '', platform: 'other' };
  const t = tracker.normalizeTracker({ apps: [stale], autocheck: true, flags: [] });
  assert.equal(t.apps[0].collegeId, 'ucdavis');
  assert.match(t.apps[0].portalUrl, /^https:/);
});

test('Cal States match however the name is written, and get their logo', () => {
  for (const [name, id] of [
    ['Cal State Northridge', 'csun'], ['CSU Northridge', 'csun'], ['California State University-Northridge', 'csun'],
    ['San Jose State University', 'sjsu'], ['San José State University', 'sjsu'],
    ['Cal State Long Beach', 'csulb'], ['CSU Long Beach', 'csulb'], ['California State University, Long Beach', 'csulb'],
    ['Cal Poly Pomona', 'cpp'],
  ]) {
    const a = tracker.newApp({ name });
    assert.equal(a.collegeId, id, name);
    assert.equal(catalog.logoUrl(a.collegeId), `/logos/${id}.png`, name);
  }
});

test('a school the name misses is found by its website', () => {
  assert.equal(catalog.collegeByWebsite('https://www.csun.edu/')?.id, 'csun');
  assert.equal(catalog.collegeByWebsite('www.cpp.edu/')?.id, 'cpp');
  assert.equal(catalog.collegeByWebsite('example.com'), undefined);
  assert.equal(tracker.newApp({ name: 'California State Polytechnic University-Pomona', website: 'www.cpp.edu/' }).collegeId, 'cpp');
  assert.equal(tracker.newApp({ name: 'California State University--Fresno', website: 'www.fresnostate.edu/' }).collegeId, 'fresno');
  const stale = { ...app(), collegeId: null, name: 'Tennessee Technological University', portalName: 'Applicant portal', portalUrl: '', platform: 'other' };
  assert.equal(tracker.relink(stale, 'https://www.tntech.edu/').collegeId, 'tntech');
});

test('applications action emails toggles tracker.emails', () => isolated(async () => {
  const cookie = `forge_session=${session.signSession({ sub: 'xa_EM', workspaceId: 'emails-ws-1', email: 'a@b.co', name: 'A' })}`;
  const post = (body) => appsRoute.POST(new NextRequest('http://localhost/api/applications', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify(body) }));
  await post({ action: 'add', name: 'Purdue University' });
  assert.equal((await store.getWorkspace('emails-ws-1')).tracker.emails, true);
  const off = await (await post({ action: 'emails', on: false })).json();
  assert.equal(off.success, true);
  assert.equal(off.data.emails, false);
  assert.equal((await store.getWorkspace('emails-ws-1')).tracker.emails, false);
}));

test('applications action inbox reads, turns on and off the forwarding address', () => isolated(async () => {
  const cookie = `forge_session=${session.signSession({ sub: 'xa_IN', workspaceId: 'inbox-ws-1', email: 'a@b.co', name: 'A' })}`;
  const post = (body) => appsRoute.POST(new NextRequest('http://localhost/api/applications', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify(body) }));
  assert.deepEqual((await (await post({ action: 'inbox' })).json()).inbox, { address: null, birthdate: false, useMasterForNew: false, recent: [], working: null });
  const on = (await (await post({ action: 'inbox', on: true, birthdate: '2008-01-02' })).json()).inbox;
  assert.match(on.address, /@collegeapps\.n3el\.dev$/);
  assert.equal(on.birthdate, true);
  assert.equal((await post({ action: 'inbox', on: true, birthdate: '01/02/2008' })).status, 400);
  assert.equal((await (await post({ action: 'inbox', on: false })).json()).inbox.address, null);
}));

test('moved endpoint needs the service key and returns hashes only', () => isolated(async () => {
  process.env.FORGE_SERVICE_KEY = 'svc-test-key';
  const movedRoute = require('../app/api/service/moved/route.ts');
  const docs = require('../lib/doc-store.ts');
  await docs.writeDoc(`collegeapps-moved/${'a'.repeat(64)}.json`, { at: 1 });
  await session.signInAccount({ sub: 'xa_MOVED', email: 'Forge.User@Example.com', name: 'F' }, null);
  const call = (key) => movedRoute.GET(new NextRequest('https://forge.test/api/service/moved', { headers: key ? { authorization: `Bearer ${key}` } : {} }));
  assert.equal((await call(null)).status, 401);
  assert.equal((await call('wrong')).status, 401);
  const res = await call('svc-test-key');
  assert.equal(res.status, 200);
  const text = await res.text();
  assert.doesNotMatch(text, /example\.com/i);
  const { hashes } = JSON.parse(text);
  assert.ok(hashes.includes('a'.repeat(64)));
  assert.ok(hashes.includes(crypto.createHash('sha256').update('forge.user@example.com').digest('hex')));
}));

test('adding an application puts the school on the list and in Essays; removing an untouched one clears both', () => isolated(async () => {
  const cookie = `forge_session=${session.signSession({ sub: 'xa_LS', workspaceId: 'list-sync-ws-1', email: 'a@b.co', name: 'A' })}`;
  const post = (body) => appsRoute.POST(new NextRequest('http://localhost/api/applications', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify(body) }));
  const added = (await (await post({ action: 'add', name: 'Rice University' })).json()).data.apps[0];
  let ws = await store.getWorkspace('list-sync-ws-1');
  assert.equal(ws.colleges.length, 1);
  assert.equal(added.slug, ws.colleges[0].slug);
  assert.ok(ws.essays.supplements[added.slug]?.length, 'Rice has an Essays group');
  assert.equal(added.untouched, true);
  await post({ action: 'remove', id: added.id });
  ws = await store.getWorkspace('list-sync-ws-1');
  assert.deepEqual([ws.colleges.length, ws.tracker.apps.length], [0, 0]);
  assert.ok(ws.essays.supplements[added.slug]?.length, 'essay prompts and drafts are kept');
}));

test('each tracked app carries the key its chance estimate is saved under', () => {
  const { viewTracker } = require('../lib/tracker-service.ts');
  const { emptyTracker } = require('../lib/tracker.ts');
  const app = (id, name, slug) => ({ id, name, slug, status: 'submitted', round: 'RD', deadline: '', notes: '', followUps: [], createdAt: 1, updatedAt: 1 });
  const tracker = { ...emptyTracker(), apps: [app('a1', 'University of Michigan', 'university-of-michigan'), app('a2', 'Ohio State University', ''), app('a3', 'Nowhere Test College', '')] };
  const colleges = [
    { name: 'University of Michigan--Ann Arbor', slug: 'university-of-michigan' },
    { name: 'The Ohio State University', slug: 'the-ohio-state-university' },
  ];
  const keys = Object.fromEntries(viewTracker(tracker, '2026-11-27', 0, undefined, colleges).apps.map((a) => [a.name, a.oddsKey]));
  assert.equal(keys['University of Michigan'], 'university-of-michigan');
  assert.equal(keys['Nowhere Test College'], 'app:a3', 'not on the shortlist: its own key');
});

test('a "no need-based aid" answer is every school\'s default; a school turned back on stays on', () => {
  const { viewTracker } = require('../lib/tracker-service.ts');
  const { emptyTracker } = require('../lib/tracker.ts');
  const app = (id, extra = {}) => ({ id, name: id, slug: '', status: 'in_progress', round: 'RD', deadline: '', notes: '', followUps: [], createdAt: 1, updatedAt: 1, ...extra });
  const tracker = { ...emptyTracker(), apps: [app('a1'), app('a2', { ignoreAid: false })] };
  const view = (needAid) => Object.fromEntries(viewTracker(tracker, '2026-11-27', 0, undefined, [], needAid).apps.map((a) => [a.name, a.ignoreAid]));
  assert.deepEqual(view(false), { a1: true, a2: false });
  assert.deepEqual(view(true), { a1: false, a2: false });
  assert.deepEqual(view(undefined), { a1: false, a2: false });
});

test('an app saved with a retired catalog portal link gets the current one', () => {
  const saved = { ...app(), collegeId: 'bu', name: 'Boston University', portalUrl: 'https://applicant.bu.edu/myBU/s/login/' };
  const t = tracker.normalizeTracker({ apps: [saved], autocheck: true, flags: [] });
  assert.equal(t.apps[0].portalUrl, 'https://applicant.bu.edu/myBU/s/');
  const other = { ...app(), portalUrl: 'https://example.edu/portal' };
  assert.equal(tracker.updatePortalUrl(other), other);
});

test('mid-year items before Jan 5 are listed as not due yet, not missing', () => {
  const item = (name, done = false) => ({ item: name, status: done ? 'Received' : 'Awaiting', date: '', done, optional: false });
  const portal = { ok: true, checkedAt: 1, statusText: '', update: '', checklist: [item('Senior Grades'), item('School Report', true)], decisionDate: '', round: '', outcome: '' };
  const a = { ...app(), portal };
  assert.deepEqual(tracker.notDueYetItems(a, '2026-11-30'), ['Senior Grades']);
  assert.deepEqual(tracker.missingItems(a, '2026-11-30'), []);
  assert.deepEqual(tracker.notDueYetItems(a, '2027-01-05'), []);
  assert.deepEqual(service.viewApp(a, '2026-12-01').notDueYet, ['Senior Grades']);
});

test('a failed check keeps its error code so the row can offer Update login', () => {
  const portal = { ok: false, checkedAt: 1, error: "The portal didn't accept the saved username and password.", code: 'signin', statusText: '', update: '', checklist: [], decisionDate: '', round: '', outcome: '' };
  assert.equal(service.viewApp({ ...app(), portal }, '2026-12-01').portal.code, 'signin');
});
