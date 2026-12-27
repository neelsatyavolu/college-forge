const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
const root = path.join(__dirname, '..');
require.extensions['.ts'] = (mod, file) => mod._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021, esModuleInterop: true, resolveJsonModule: true } }).outputText, file);
const resolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) { return resolve.call(this, request.startsWith('@/') ? path.join(root, request.slice(2)) : request, ...rest); };

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'forge-shared-list-'));
process.env.CF_DATA_DIR = dir;
delete process.env.BLOB_READ_WRITE_TOKEN;
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

const { updateWorkspace } = require('../lib/store.ts');
const { newApp } = require('../lib/tracker.ts');
const { createShareLink, revokeShareLink, shareUrl } = require('../lib/sharing.ts');
const { loadSharedList } = require('../lib/shared-list.ts');
const route = require('../app/api/share/[token]/route.ts');

const seed = (id) => updateWorkspace(id, (w) => ({
  ...w, applicant: { ...w.applicant, name: 'Sample Student' }, careerSettings: { targets: ['econ', 'cs'], schoolMajors: { 190415: ['econ'] } },
  tracker: { ...w.tracker, apps: [
    { ...newApp({ name: 'Cornell University' }, 1), id: 'secret-id-1', status: 'admitted', round: 'ED', notes: 'private note', decisionNote: 'Award: $9,000 a year.' },
    { ...newApp({ name: 'Purdue University' }, 1), id: 'secret-id-2', status: 'denied', round: 'EA' },
  ] },
}));
const get = async (token) => { const r = await route.GET({}, { params: Promise.resolve({ token }) }); return { status: r.status, body: await r.json() }; };

test('a list link shows first name, schools, ranks and majors, and no outcome, round, note or id', async () => {
  await seed('list-ws');
  const { token } = await createShareLink('list-ws', 'list', '');
  const shared = await loadSharedList(token);
  assert.equal(shared.name, 'Sample');
  assert.deepEqual(shared.view.mine.map((m) => m.name), ['Cornell University', 'Purdue University']);
  assert.deepEqual(shared.view.mine.map((m) => Object.keys(m).sort()), [['appId', 'name', 'school'], ['appId', 'name', 'school']]);
  assert.equal(shared.view.rows.length, 2, 'only their own schools');
  assert.deepEqual(shared.view.picks.majors, ['econ', 'cs']);
  assert.doesNotMatch(JSON.stringify(shared), /admitted|denied|secret-id|private note|9,000|outcome|"round"|Student|majorsPrompt/);
  assert.equal(shareUrl('https://x.example', token, 'list'), `https://x.example/rankings/shared/${token}`);
});

test('the share API never opens the hub to a list link, and it cannot leave notes', async () => {
  await seed('list-api');
  const { token } = await createShareLink('list-api', 'list', 'Friends');
  assert.deepEqual((await get(token)).body, { success: true, data: { scope: 'list' } });
  const post = await route.POST({ json: async () => ({ body: 'hi' }) }, { params: Promise.resolve({ token }) });
  assert.equal(post.status, 403);
});

test('other links do not open the list page, and a turned-off list link stops working', async () => {
  await seed('list-off');
  for (const scope of ['progress', 'full']) assert.equal(await loadSharedList((await createShareLink('list-off', scope, '')).token), null);
  const { token } = await createShareLink('list-off', 'list', '');
  assert.ok(await loadSharedList(token));
  await revokeShareLink('list-off', token);
  assert.equal(await loadSharedList(token), null);
  assert.equal((await get(token)).status, 404);
  assert.equal(await loadSharedList('../../etc/passwd'), null);
});
