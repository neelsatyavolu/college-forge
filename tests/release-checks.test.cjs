const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const Module = require('node:module');
const ts = require('typescript');
require.extensions['.ts'] = (mod, file) => mod._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021, esModuleInterop: true, resolveJsonModule: true } }).outputText, file);
const resolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...args) {
  return resolve.call(this, request.startsWith('@/') ? path.join(__dirname, '..', request.slice(2)) + '.ts' : request, ...args);
};

const tracker = require('../lib/tracker.ts');
const rc = require('../lib/release-checks.ts');
const store = require('../lib/store.ts');
const route = require('../app/api/cron/release-checks/route.ts');

async function isolated(run) {
  const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'forge-release-'));
  const prev = process.env.CF_DATA_DIR, blob = process.env.BLOB_READ_WRITE_TOKEN, secret = process.env.CRON_SECRET;
  process.env.CF_DATA_DIR = dir;
  process.env.CRON_SECRET = 'test-cron-secret';
  delete process.env.BLOB_READ_WRITE_TOKEN;
  try { await run(dir); } finally {
    if (prev === undefined) delete process.env.CF_DATA_DIR; else process.env.CF_DATA_DIR = prev;
    if (secret === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = secret;
    if (blob !== undefined) process.env.BLOB_READ_WRITE_TOKEN = blob;
    await fs.promises.rm(dir, { recursive: true, force: true });
  }
}

// 7:00 pm ET on 2027-03-26 (EDT, UTC-4) is 23:00 UTC.
const RELEASE = Date.parse('2027-03-26T23:00:00Z');
const timed = (over = {}) => ({
  ...tracker.withDecisionRelease(tracker.newApp({ name: 'Brown University' }, 1000), { date: '2027-03-26', time: '19:00', tz: 'America/New_York' }, 1000),
  status: 'submitted',
  ...over,
});

test('a timed release is checked one minute after it, in UTC', () => {
  const app = timed();
  assert.equal(rc.releaseInstant(app), RELEASE);
  const [entry] = rc.wantedChecks('w1', { autocheck: true, apps: [app] }, RELEASE - 3600_000);
  assert.deepEqual(entry, { w: 'w1', a: app.id, at: RELEASE + 60_000 });
});

test('no check without automatic checks, a time, an open application, or once it has passed', () => {
  const before = RELEASE - 1000;
  assert.deepEqual(rc.wantedChecks('w', { autocheck: false, apps: [timed()] }, before), []);
  assert.deepEqual(rc.wantedChecks('w', { autocheck: true, apps: [timed({ status: 'admitted' })] }, before), []);
  assert.deepEqual(rc.wantedChecks('w', { autocheck: true, apps: [timed({ decisionRelease: undefined })] }, before), []);
  // A time saved for another day no longer applies once the decision date moves.
  assert.deepEqual(rc.wantedChecks('w', { autocheck: true, apps: [timed({ decisionDate: '2027-03-27' })] }, before), []);
  assert.deepEqual(rc.wantedChecks('w', { autocheck: true, apps: [timed()] }, RELEASE + 60_000), []);
});

test('due entries: past their minute and inside the grace period', () => {
  const index = { entries: [{ w: 'a', a: '1', at: 100 }, { w: 'b', a: '2', at: 200 }, { w: 'c', a: '3', at: 100 - rc.RELEASE_GRACE_MS }] };
  assert.deepEqual(rc.dueEntries(index, 150).map((e) => e.w), ['a']);
  const next = rc.withWorkspace(index, 'a', [{ w: 'a', a: '9', at: 300 }], 150);
  assert.deepEqual(next.entries.map((e) => e.a), ['2', '9']);
});

test('saving a release time lists it; changing the date takes it off', async () => {
  await isolated(async (dir) => {
    const app = timed();
    await store.updateWorkspace('ws-release', (ws) => ({ ...ws, tracker: { ...ws.tracker, autocheck: true, apps: [app] } }));
    const read = () => JSON.parse(fs.readFileSync(path.join(dir, 'release-checks', 'index.json'), 'utf8')).entries;
    assert.deepEqual(read(), [{ w: 'ws-release', a: app.id, at: RELEASE + 60_000 }]);
    await store.updateWorkspace('ws-release', (ws) => ({ ...ws, tracker: { ...ws.tracker, apps: ws.tracker.apps.map((a) => tracker.editApp(a, { decisionDate: '2027-03-28' })) } }));
    assert.deepEqual(read(), []);
  });
});

test('the minute endpoint needs the cron secret and claims what is due', async () => {
  await isolated(async (dir) => {
    const req = (auth) => new Request('https://forge.test/api/cron/release-checks', { method: 'POST', headers: auth ? { authorization: `Bearer ${auth}` } : {} });
    assert.equal((await route.POST(req('wrong'))).status, 401);
    assert.deepEqual(await (await route.POST(req('test-cron-secret'))).json(), { checked: 0 });
    // A due entry whose workspace no longer has that release is claimed and dropped without a check.
    fs.mkdirSync(path.join(dir, 'release-checks'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'release-checks', 'index.json'), JSON.stringify({ entries: [{ w: 'gone', a: 'x', at: Date.now() - 1000 }, { w: 'later', a: 'y', at: Date.now() + 3600_000 }] }));
    const body = await (await route.POST(req('test-cron-secret'))).json();
    assert.equal(body.checked, 0);
    const left = JSON.parse(fs.readFileSync(path.join(dir, 'release-checks', 'index.json'), 'utf8')).entries;
    assert.deepEqual(left.map((e) => e.w), ['later']);
  });
});

test('a portal read on screen at the release is not checked again a minute later', () => {
  const entry = { w: 'ws', a: 'x', at: RELEASE + rc.RELEASE_DELAY_MS };
  const read = (checkedAt, ok = true) => timed({ portal: { checkedAt, ok, error: '', statusText: '', checklist: [], update: '' } });
  assert.equal(rc.checkedSinceRelease(timed(), entry), false);
  assert.equal(rc.checkedSinceRelease(read(RELEASE - 1), entry), false);
  assert.equal(rc.checkedSinceRelease(read(RELEASE + 2000), entry), true);
  // A check that failed at release (portals are slow then) still gets the server's.
  assert.equal(rc.checkedSinceRelease(read(RELEASE + 2000, false), entry), false);
});
