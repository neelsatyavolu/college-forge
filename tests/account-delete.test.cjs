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

delete process.env.BLOB_READ_WRITE_TOKEN;
process.env.SESSION_SECRET = 'synthetic-session-secret-for-account-delete-0123';
process.env.PORTAL_LOGINS_KEY = Buffer.alloc(32, 7).toString('base64');
process.env.FORGE_ORIGIN = 'https://forge.test';

const { NextRequest } = require('next/server');
const { proxy } = require('../proxy.ts');
const session = require('../lib/session.ts');
const store = require('../lib/store.ts');
const docs = require('../lib/doc-store.ts');
const shares = require('../lib/share-store.ts');
const parents = require('../lib/parents.ts');
const feed = require('../lib/calendar-feed.ts');
const devices = require('../lib/notify/devices.ts');
const inbox = require('../lib/inbox.ts');
const oauth = require('../lib/oauth.ts');
const logins = require('../lib/portal-logins.ts');
const { RELEASE_INDEX_KEY } = require('../lib/release-checks.ts');
const { viewAccess } = require('../lib/view-as.ts');
const me = require('../app/api/me/route.ts');

// Synthetic people only.
const STUDENT = { sub: 'test-delete-student', email: 'student@forge.invalid', name: 'Sam Student' };
const PARENT = { sub: 'test-delete-parent', email: 'parent@forge.invalid', name: 'Pat Parent' };
const OTHER = { sub: 'test-delete-other', email: 'other@forge.invalid', name: 'Olive Other' };
const REDIRECT = 'collegeforge://oauth/callback';

async function isolated(run) {
  const prev = process.env.CF_DATA_DIR;
  process.env.CF_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'forge-account-delete-'));
  try { await run(process.env.CF_DATA_DIR); } finally {
    if (prev === undefined) delete process.env.CF_DATA_DIR; else process.env.CF_DATA_DIR = prev;
  }
}

const cookieOf = (a) => `${session.SESSION_COOKIE}=${session.signSession({ sub: a.sub, workspaceId: a.workspaceId, email: a.email, name: a.name })}`;
/** What the hub page shows for a session: its email and the workspace's draftStorageKey. */
async function shown(cookie) {
  const value = (cookie || '').match(/forge_session=([^;]+)/)?.[1];
  const s = value && session.readSession(value);
  if (!s) return { email: '', draftStorageKey: '' };
  const ws = await store.peekWorkspace(s.workspaceId);
  return { email: s.email, draftStorageKey: ws ? ws.draftStorageKey : '' };
}
const confirmBody = async (cookie, extra = {}) => ({ confirm: 'DELETE', expect: await shown(cookie), ...extra });
const del = async (cookie, body, headers = {}) =>
  me.DELETE(new NextRequest('https://forge.test/api/me', { method: 'DELETE', headers: { ...(cookie ? { cookie } : {}), 'content-type': 'application/json', ...headers }, body: JSON.stringify(body ?? await confirmBody(cookie)) }));

/** Every stored file, relative to the data folder, with its text. */
function files(dir) {
  const out = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) walk(full);
      else out.push({ key: path.relative(dir, full).split(path.sep).join('/'), text: fs.readFileSync(full, 'utf8') });
    }
  };
  walk(dir);
  return out;
}

async function appToken(acct) {
  const client = await oauth.registerClient({ client_name: 'Forge for iPhone', redirect_uris: [REDIRECT] });
  const verifier = crypto.randomBytes(32).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  const code = await oauth.issueCode(client, REDIRECT, challenge, acct.sub, acct.workspaceId);
  const t = await oauth.exchange(new URLSearchParams({ grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: REDIRECT }));
  return t.access_token;
}

/** Fills every store Forge keeps for an account, as each feature writes it. */
async function seedEverything(acct, follows) {
  const ws = acct.workspaceId;
  await store.updateWorkspace(ws, (w) => ({ ...w, applicant: { ...w.applicant, name: acct.name }, essayDrafts: { personal: `Draft by ${acct.name}` } }));
  await store.saveUpload(ws, 'resume.txt', 'Synthetic resume');
  await store.writeScattergramText(ws, '{"colleges":{}}');
  await store.updateCopilotChats(ws, () => ({ chats: [{ id: 'c1', title: 'Hi' }] }));
  await store.saveCareerAiText(ws, '{"schools":[]}');
  await store.writeAiVaultText(ws, '{"sealed":"x"}');
  await store.writeScatterConnectionText(ws, '{"sealed":"x"}');
  // Share link and recovery code, as the hub's create-share and recovery actions save them.
  const token = shares.newShareToken();
  const code = shares.newRecoveryCode();
  await shares.putShare({ token, workspaceId: ws, label: 'Counselor', createdAt: 1 });
  await shares.putRecovery(code, ws);
  await store.updateWorkspace(ws, (w) => ({ ...w, recoveryCode: code, shares: [{ token, label: 'Counselor', createdAt: 1 }] }));
  await feed.createFeed(ws);
  // A parent follows this student; this student follows someone else.
  const invite = await parents.inviteParent(ws, { email: PARENT.email, level: 'basic' });
  await parents.acceptInvite(invite.token, PARENT, acct.sub);
  const pending = await parents.inviteParent(ws, { email: 'pending@forge.invalid', level: 'basic', role: 'counselor' });
  const followInvite = await parents.inviteParent(follows.workspaceId, { email: acct.email, level: 'basic' });
  await parents.acceptInvite(followInvite.token, acct, follows.sub);
  // Portal logins and their helpers, AI detectors, letters, forwarding, push, sweeps.
  await logins.saveLogins(ws, { app1: { username: 'user', password: 'pw' } });
  await logins.saveMaster(ws, { username: 'master', password: 'pw' });
  for (const key of [`duo-trust/${ws}.json`, `setup/${ws}/app1.json`, `gptzero/${ws}.json`, `pangram/${ws}.json`, `letters/${ws}/app1.${'a'.repeat(32)}.json`, `autocheck/${ws}.json`, `notify-state/${ws}.json`, `inbox-arrival/arrival-${ws.slice(0, 8)}.json`]) {
    await docs.writeDoc(key, { workspaceId: ws });
  }
  await docs.writeDoc(RELEASE_INDEX_KEY, { entries: [{ w: ws, a: 'app1', at: Date.now() + 3600_000 }, { w: follows.workspaceId, a: 'x', at: Date.now() + 3600_000 }] });
  await inbox.setInbox(ws, { on: true });
  const appAccess = await appToken(acct);
  const auth = await oauth.verifyAccess(`Bearer ${appAccess}`);
  await devices.registerDevice(ws, 'd'.repeat(64), 'sandbox', { sub: auth.sub, grantId: auth.grantId });
  return { token, code, pendingToken: pending.token, appAccess };
}

test('deleting removes every store for the session account and nothing of anyone else', () => isolated(async (dir) => {
  // The student used Forge before signing in: that workspace moved into the account, leaving a claim record.
  const anon = 'anon-before-signin-01';
  await store.updateWorkspace(anon, (w) => ({ ...w, essayDrafts: { personal: 'Written before signing in' } }));
  const student = await session.signInAccount(STUDENT, anon);
  assert.equal(await session.ownerOf(anon), STUDENT.sub, 'claim record names the account');
  const other = await session.signInAccount(OTHER, null);
  await session.signInAccount(PARENT, null);
  await store.updateWorkspace(other.workspaceId, (w) => ({ ...w, essayDrafts: { personal: 'Other draft' } }));
  const seeded = await seedEverything(student, other);
  const otherBefore = files(dir).filter((f) => f.key.includes(other.workspaceId)).map((f) => f.key).sort();

  const res = await del(cookieOf(student));
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { success: true, error: null });
  const cookies = res.headers.getSetCookie();
  assert.ok(cookies.some((c) => c.startsWith('forge_session=;') && c.includes('Max-Age=0')), 'session cookie cleared');
  assert.ok(cookies.some((c) => c.startsWith('cf_workspace=;')), 'anonymous workspace cookie cleared');

  // Nothing left names the account or its workspace, in a key or in a stored value. The exceptions: OAuth token
  // and code records (unindexed, and dead once the grant is gone, checked below), and the tombstones that keep
  // the workspace ids from ever opening again, which hold nothing but the time.
  const tombstones = files(dir).filter((f) => f.key.startsWith('workspace-owner/') && (f.key.includes(student.workspaceId) || f.key.includes(anon)));
  assert.equal(tombstones.length, 2, 'the workspace and the anonymous one it came from');
  for (const t of tombstones) assert.deepEqual(Object.keys(JSON.parse(t.text)), ['deletedAt']);
  const left = files(dir).filter((f) => !/^(oauth-tokens|oauth-codes)\//.test(f.key) && !tombstones.some((t) => t.key === f.key));
  const mentions = left.filter((f) => [student.workspaceId, student.sub, STUDENT.email].some((s) => f.key.includes(s) || f.text.includes(s)));
  assert.deepEqual(mentions.map((f) => f.key + ' ' + f.text), []);
  assert.equal(await session.getAccount(STUDENT.sub), null);
  assert.equal(await session.ownerOf(student.workspaceId), null);
  assert.equal(await session.ownerOf(anon), null, 'the anonymous claim is gone too');
  assert.equal(await store.peekWorkspace(student.workspaceId), null);
  assert.equal(await shares.getShare(seeded.token), null, 'share link gone');
  assert.equal(await shares.getRecovery(seeded.code), null, 'recovery code gone');
  assert.equal(await parents.readInvite(seeded.pendingToken), null, 'pending invite gone');
  assert.deepEqual(await parents.studentsOf(PARENT.sub), [], 'the parent no longer follows the student');
  assert.equal(await oauth.verifyAccess(`Bearer ${seeded.appAccess}`), null, 'app token dead');
  assert.deepEqual(await oauth.listGrants(STUDENT.sub), []);
  const index = await docs.readDoc(RELEASE_INDEX_KEY);
  assert.deepEqual(index.entries.map((e) => e.w), [other.workspaceId], 'only the other workspace stays on the release index');

  // The other account is untouched, apart from losing this account as a follower.
  const otherAfter = files(dir).filter((f) => f.key.includes(other.workspaceId)).map((f) => f.key).sort();
  assert.deepEqual(otherAfter, otherBefore);
  assert.equal((await store.getWorkspace(other.workspaceId)).essayDrafts.personal, 'Other draft');
  assert.deepEqual(await parents.listParents(other.workspaceId), [], 'its link to the deleted account is gone');
  assert.ok(await session.getAccount(OTHER.sub));
  assert.ok(await session.getAccount(PARENT.sub));

  // Signing in again starts a new, empty account.
  const again = await session.signInAccount(STUDENT, null);
  assert.notEqual(again.workspaceId, student.workspaceId);
  assert.equal((await store.getWorkspace(again.workspaceId)).essayDrafts.personal, undefined);
}));

test('refuses without a session, without the typed confirmation, and from another site', () => isolated(async () => {
  const student = await session.signInAccount(STUDENT, null);
  await store.updateWorkspace(student.workspaceId, (w) => ({ ...w, essayDrafts: { personal: 'Keep me' } }));

  assert.equal((await del(null)).status, 401);
  assert.equal((await del('forge_session=forged.value')).status, 401);
  assert.equal((await del(cookieOf(student), {})).status, 400);
  assert.equal((await del(cookieOf(student), { confirm: 'delete', expect: await shown(cookieOf(student)) })).status, 400);
  assert.equal((await del(cookieOf(student), { confirm: 'DELETE' })).status, 400, 'what the page shows is required');
  assert.equal((await del(cookieOf(student), await confirmBody(cookieOf(student)), { origin: 'https://evil.xanom.co' })).status, 403);
  assert.equal((await del(cookieOf(student), await confirmBody(cookieOf(student)), { 'content-type': 'text/plain' })).status, 403);
  assert.equal((await store.getWorkspace(student.workspaceId)).essayDrafts.personal, 'Keep me');
  assert.ok(await session.getAccount(STUDENT.sub));
  // A viewer looking at a student can never send it (proxy.ts refuses every non-GET it doesn't list).
  assert.equal(viewAccess('DELETE', '/api/me'), 'refused');
}));

test('the target comes from the session only: a body naming another workspace or account is ignored', () => isolated(async () => {
  const student = await session.signInAccount(STUDENT, null);
  const other = await session.signInAccount(OTHER, null);
  await store.updateWorkspace(other.workspaceId, (w) => ({ ...w, essayDrafts: { personal: 'Other draft' } }));

  const res = await del(cookieOf(student), await confirmBody(cookieOf(student), { workspaceId: other.workspaceId, sub: OTHER.sub }));
  assert.equal(res.status, 200);
  assert.equal(await session.getAccount(STUDENT.sub), null);
  assert.ok(await session.getAccount(OTHER.sub));
  assert.equal((await store.getWorkspace(other.workspaceId)).essayDrafts.personal, 'Other draft');
}));

test('a session whose workspace belongs to another account is refused', () => isolated(async () => {
  const student = await session.signInAccount(STUDENT, null);
  const other = await session.signInAccount(OTHER, null);
  await store.updateWorkspace(other.workspaceId, (w) => ({ ...w, essayDrafts: { personal: 'Other draft' } }));
  // A validly signed session pairing this account with someone else's workspace (never issued by Forge).
  const mixed = `${session.SESSION_COOKIE}=${session.signSession({ sub: student.sub, workspaceId: other.workspaceId, email: student.email, name: student.name })}`;

  const res = await del(mixed);
  assert.equal(res.status, 409);
  assert.equal((await store.getWorkspace(other.workspaceId)).essayDrafts.personal, 'Other draft');
  assert.ok(await session.getAccount(OTHER.sub));
  assert.ok(await session.getAccount(STUDENT.sub));
}));

test('the iPhone app can delete through its token, which then stops working', () => isolated(async () => {
  const student = await session.signInAccount(STUDENT, null);
  const token = await appToken(student);
  const viaProxy = await proxy(new NextRequest('https://forge.xanom.co/api/me', { method: 'DELETE', headers: { 'x-forge-app': 'ios', authorization: `Bearer ${token}` } }));
  const cookie = viaProxy.headers.get('x-middleware-request-cookie');
  assert.ok(cookie && cookie.includes('forge_session='), 'proxy forwards a session');

  assert.equal((await del(cookie)).status, 200);
  const after = await proxy(new NextRequest('https://forge.xanom.co/api/workspace', { headers: { 'x-forge-app': 'ios', authorization: `Bearer ${token}` } }));
  assert.equal(after.status, 401);
}));

test('a retry after deletion succeeds and a burst is rate limited', () => isolated(async () => {
  const student = await session.signInAccount(STUDENT, null);
  const cookie = cookieOf(student);
  assert.equal((await del(cookie)).status, 200);
  // The browser may still hold the old cookie; deleting again is harmless.
  for (let i = 0; i < 4; i++) assert.equal((await del(cookie)).status, 200);
  assert.equal((await del(cookie)).status, 429);
}));

// ── Review fixes ───────────────────────────────────────────────────────────

test('a tab still showing another account is refused, and nothing is deleted', () => isolated(async () => {
  const a = await session.signInAccount(STUDENT, null);
  const b = await session.signInAccount(OTHER, null);
  await store.updateWorkspace(b.workspaceId, (w) => ({ ...w, essayDrafts: { personal: 'B draft' } }));
  const pageOfA = await shown(cookieOf(a));
  // The browser now holds B's session, but the open Settings tab still shows A.
  const res = await del(cookieOf(b), { confirm: 'DELETE', expect: pageOfA });
  assert.equal(res.status, 409);
  assert.match((await res.json()).error, /different account/);
  // Same email but another workspace's key (a stale page after an account switch) is refused too.
  const wrongKey = await del(cookieOf(b), { confirm: 'DELETE', expect: { email: OTHER.email, draftStorageKey: pageOfA.draftStorageKey } });
  assert.equal(wrongKey.status, 409);
  assert.ok(await session.getAccount(OTHER.sub));
  assert.ok(await session.getAccount(STUDENT.sub));
  assert.equal((await store.getWorkspace(b.workspaceId)).essayDrafts.personal, 'B draft');
  assert.equal(await session.ownerOf(b.workspaceId), OTHER.sub, 'not even marked deleted');
}));

test('other browsers holding the old session are signed out and cannot bring the workspace back', () => isolated(async () => {
  const { WorkspaceDeletedError } = require('../lib/workspace-tombstone.ts');
  const { getWorkspaceId } = require('../lib/workspace-cookie.ts');
  const student = await session.signInAccount(STUDENT, null);
  const otherBrowser = cookieOf(student);
  const viaProxy = (cookie, url = 'https://forge.xanom.co/api/workspace') => proxy(new NextRequest(url, { headers: { cookie } }));
  // Alive before (and now cached as alive in this process).
  assert.equal((await viaProxy(otherBrowser)).headers.get('x-middleware-request-cookie'), null, 'a live session passes untouched');

  assert.equal((await del(cookieOf(student))).status, 200);

  for (const url of ['https://forge.xanom.co/api/workspace', 'https://forge.xanom.co/api/parent', 'https://forge.xanom.co/oauth/authorize?x=1', 'https://forge.xanom.co/mcp']) {
    const res = await viaProxy(`${otherBrowser}; theme=dark`, url);
    const forwarded = res.headers.get('x-middleware-request-cookie');
    assert.equal(forwarded, 'theme=dark', `${url}: the dead session is not forwarded`);
    assert.ok(res.headers.getSetCookie().some((c) => c.startsWith('forge_session=;')), `${url}: the browser forgets it`);
  }
  // Whatever still runs with the id can't recreate the workspace or its files.
  await assert.rejects(store.getWorkspace(student.workspaceId), WorkspaceDeletedError);
  await assert.rejects(store.updateWorkspace(student.workspaceId, (w) => w), WorkspaceDeletedError);
  await assert.rejects(store.updateCopilotChats(student.workspaceId, () => ({ chats: [] })), WorkspaceDeletedError);
  assert.equal(await store.peekWorkspace(student.workspaceId), null);
  // An anonymous cookie with the deleted id gets a new workspace instead.
  const anon = await getWorkspaceId(new NextRequest('https://forge.test/api/workspace', { headers: { cookie: `cf_workspace=${student.workspaceId}` } }));
  assert.notEqual(anon.id, student.workspaceId);
  assert.ok(anon.setCookie);
  // Signing in again makes a new account; the old cookie (same person, old workspace) stays dead.
  const again = await session.signInAccount(STUDENT, null);
  assert.notEqual(again.workspaceId, student.workspaceId);
  const stale = await viaProxy(`${otherBrowser}; theme=dark`);
  assert.equal(stale.headers.get('x-middleware-request-cookie'), 'theme=dark', 'still signed out');
  const fresh = await viaProxy(`${cookieOf(again)}; theme=dark`);
  assert.equal(fresh.headers.get('x-middleware-request-cookie'), null, 'the new session passes untouched');
  assert.deepEqual(fresh.headers.getSetCookie(), []);
}));

test('background work that finishes after deletion saves nothing', () => isolated(async (dir) => {
  const { WorkspaceDeletedError } = require('../lib/workspace-tombstone.ts');
  const duo = require('../lib/duo-trust.ts');
  const vault = require('../lib/token-vault.ts');
  const letters = require('../lib/decision-letters.ts');
  const setup = require('../lib/portal-setup.ts');
  const student = await session.signInAccount(STUDENT, null);
  const ws = student.workspaceId;
  assert.equal((await del(cookieOf(student))).status, 200);

  // A portal check that started before: its Duo trust (lib/portal-check.ts), letters and logins.
  await assert.rejects(duo.saveDuoTrust(ws, { app1: { username: 'u', cookies: [{ name: 'c', value: 'v', domain: 'duo.test', path: '/', expires: Date.now() + 1e9 }], at: Date.now() } }), WorkspaceDeletedError);
  await assert.rejects(letters.saveLetter(ws, 'app1', 'a'.repeat(32), { kind: 'text', text: 'x', capturedAt: 1 }), WorkspaceDeletedError);
  await assert.rejects(logins.saveLogins(ws, { app1: { username: 'u', password: 'p' } }), WorkspaceDeletedError);
  await assert.rejects(logins.saveMaster(ws, { username: 'u', password: 'p' }), WorkspaceDeletedError);
  await assert.rejects(setup.saveSetup(ws, 'app1', { url: 'https://x.test' }), WorkspaceDeletedError);
  // Research refreshing its AI token (lib/research-runner.ts saves the vault).
  process.env.FORGE_TOKEN_KEY = Buffer.alloc(32, 3).toString('base64');
  try {
    await assert.rejects(vault.saveVault(ws, { provider: 'codex', tokens: { accessToken: 'a', refreshToken: 'r', expiresAt: 1 }, savedAt: 1 }), WorkspaceDeletedError);
  } finally {
    delete process.env.FORGE_TOKEN_KEY;
  }
  await assert.rejects(store.writeScatterConnectionText(ws, '{}'), WorkspaceDeletedError);
  await assert.rejects(store.writeScattergramText(ws, '{}'), WorkspaceDeletedError);
  await assert.rejects(store.saveUpload(ws, 'a.txt', 'x'), WorkspaceDeletedError);
  // AI-detector sign-ins saved by a connect that was still running (app/api/gptzero, app/api/pangram).
  await assert.rejects(require('../lib/gptzero-login.ts').saveGptzero(ws, { email: 'a@forge.invalid', password: 'p' }), WorkspaceDeletedError);
  await assert.rejects(require('../lib/pangram-login.ts').savePangram(ws, { email: 'a@forge.invalid', password: 'p' }), WorkspaceDeletedError);
  const mentions = files(dir).filter((f) => f.key.includes(ws) && !f.key.startsWith('workspace-owner/'));
  assert.deepEqual(mentions.map((f) => f.key), []);
}));

test('a scan that fails to read stops the deletion before anything changes, and a retry finishes it', () => isolated(async (dir) => {
  const student = await session.signInAccount(STUDENT, null);
  await store.updateWorkspace(student.workspaceId, (w) => ({ ...w, essayDrafts: { personal: 'Keep me' } }));
  const cookie = cookieOf(student);
  const expect = await shown(cookie);
  for (const broken of ['inbox-arrival/broken-record.json', 'workspace-owner/broken-owner.json']) {
    const file = path.join(dir, broken);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, '{not json');
    const res = await del(cookie, { confirm: 'DELETE', expect });
    assert.equal(res.status, 500, `${broken}: reported as a failure`);
    assert.match((await res.json()).error, /Try again/);
    assert.ok(await session.getAccount(STUDENT.sub), `${broken}: the account is still there to retry`);
    assert.equal(await session.ownerOf(student.workspaceId), STUDENT.sub, `${broken}: not even marked deleted`);
    assert.equal((await store.getWorkspace(student.workspaceId)).essayDrafts.personal, 'Keep me', `${broken}: nothing deleted`);
    fs.unlinkSync(file);
  }
  assert.equal((await del(cookie, { confirm: 'DELETE', expect })).status, 200);
  assert.equal(await session.getAccount(STUDENT.sub), null);
}));

test('a deletion that stopped part way is offered and finished without loading the workspace', () => isolated(async (dir) => {
  const student = await session.signInAccount(STUDENT, null);
  const cookie = cookieOf(student);
  await store.saveUpload(student.workspaceId, 'resume.txt', 'Synthetic resume');
  const expect = await shown(cookie);
  // A destructive step fails after the workspace was marked deleted: its follower index can't be read.
  const broken = path.join(dir, `parent-of/${STUDENT.sub}.json`);
  fs.mkdirSync(path.dirname(broken), { recursive: true });
  fs.writeFileSync(broken, '{not json');
  assert.equal((await del(cookie, { confirm: 'DELETE', expect })).status, 500);
  fs.unlinkSync(broken);

  // The hub can't load the workspace; /api/me says so instead of failing.
  const meRes = await me.GET(new NextRequest('https://forge.test/api/me', { headers: { cookie } }));
  const body = await meRes.json();
  assert.equal(body.signedIn, true);
  assert.equal(body.deleting, true);
  // "Finish deleting" doesn't know the workspace key; the email must still match.
  assert.equal((await del(cookie, { confirm: 'DELETE', expect: { email: 'someone@forge.invalid', draftStorageKey: '' } })).status, 409);
  assert.equal((await del(cookie, { confirm: 'DELETE', expect: { email: STUDENT.email, draftStorageKey: '' } })).status, 200);
  assert.equal(await session.getAccount(STUDENT.sub), null);
  assert.deepEqual(files(dir).filter((f) => f.key.includes(student.workspaceId) && !f.key.startsWith('workspace-owner/')).map((f) => f.key), []);
}));

test('a dead session can still sign out, and its writes are refused instead of going anonymous', () => isolated(async (dir) => {
  const student = await session.signInAccount(STUDENT, null);
  const cookie = cookieOf(student);
  assert.equal((await del(cookie)).status, 200);
  const send = (method, url) => proxy(new NextRequest(url, { method, headers: { cookie: `${cookie}; cf_workspace=anon-browser-0001`, 'content-type': 'application/json' }, ...(method === 'GET' ? {} : { body: '{}' }) }));
  for (const method of ['POST', 'PATCH', 'PUT', 'DELETE']) {
    const res = await send(method, 'https://forge.xanom.co/api/workspace');
    assert.equal(res.status, 401, `${method} refused`);
    assert.ok(res.headers.getSetCookie().some((c) => c.startsWith('forge_session=;')), `${method}: the browser forgets the session`);
  }
  const read = await send('GET', 'https://forge.xanom.co/api/workspace');
  assert.equal(read.headers.get('x-middleware-request-cookie'), 'cf_workspace=anon-browser-0001', 'a read goes on anonymously');

  // Sign-out never waits on the account lookup, even when that lookup fails.
  const other = await session.signInAccount(OTHER, null);
  fs.writeFileSync(path.join(dir, `accounts/${OTHER.sub}.json`), '{not json');
  const otherCookie = cookieOf(other);
  const blocked = await proxy(new NextRequest('https://forge.xanom.co/api/workspace', { method: 'POST', headers: { cookie: otherCookie } }));
  assert.equal(blocked.status, 503);
  const logout = await proxy(new NextRequest('https://forge.xanom.co/api/xanom/logout', { method: 'POST', headers: { cookie: otherCookie } }));
  assert.notEqual(logout.status, 503);
  assert.equal(logout.headers.get('x-middleware-next'), '1', 'passed on to the logout route');
}));

test('a recovery code for a deleted workspace reads as unknown', () => isolated(async () => {
  const { markWorkspaceDeleted } = require('../lib/workspace-tombstone.ts');
  const workspaceRoute = require('../app/api/workspace/route.ts');
  const id = 'anon-deleted-workspace-01';
  const code = shares.newRecoveryCode();
  await shares.putRecovery(code, id);
  await markWorkspaceDeleted(id);
  const res = await workspaceRoute.POST(new NextRequest('https://forge.test/api/workspace', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'claim-recovery', code }) }));
  assert.equal(res.status, 404);
  assert.match((await res.json()).error, /Unknown or expired recovery code/);
}));
