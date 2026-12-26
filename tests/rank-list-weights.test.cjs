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
process.env.SESSION_SECRET = 'test-'.repeat(8); // made up, only signs test cookies
const { NextRequest } = require('next/server');
const { signSession } = require('../lib/session.ts');
const store = require('../lib/store.ts');
const { newApp } = require('../lib/tracker.ts');
const { readListWeights } = require('../lib/career-settings.ts');
const { rankedList } = require('../lib/ranking-tools.ts');
const { decisionBoard } = require('../lib/decision-board.ts');
const { makeHubTools } = require('../lib/hub-tools.ts');
const { callTool } = require('../lib/mcp-tools.ts');
const me = require('../app/api/rankings/me/route.ts');
const pathRoute = require('../app/api/rankings/path/route.ts');
const listRoute = require('../app/api/rankings/list/route.ts');
const { rankList } = require('../public/hub/rank-list.js');
const careerData = require('../public/data/career-ranking.json');
const official = require('../public/data/official-rankings.json');

const WS = 'rank-weights-test-workspace';
const USN_ONLY = { usn: 100, forbes: 0, career: 0 };
const FORBES_ONLY = { usn: 0, forbes: 100, career: 0 };
const req = (url, method = 'GET', body) => new NextRequest('http://localhost' + url, {
  method, body: body && JSON.stringify(body),
  headers: { host: 'localhost', cookie: `forge_session=${signSession({ sub: 'test-sub', workspaceId: WS, email: 'test@example.com', name: 'Test' })}`, ...(body ? { 'content-type': 'application/json' } : {}) },
});
const save = (body) => me.PUT(req('/api/rankings/me', 'PUT', body));
const names = ['Cornell University', 'University of Michigan', 'Arizona State University'];
const rankOf = (name, key) => { const s = rankList([{ id: 'x', name }], careerData.schools)[0].ranks; return s[key]; };

async function isolated(run) {
  const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'forge-rank-weights-'));
  const prev = process.env.CF_DATA_DIR, blob = process.env.BLOB_READ_WRITE_TOKEN;
  process.env.CF_DATA_DIR = dir; delete process.env.BLOB_READ_WRITE_TOKEN;
  try {
    await store.updateWorkspace(WS, () => {
      const ws = store.emptyWorkspace();
      return { ...ws, tracker: { ...ws.tracker, apps: names.map((name, i) => ({ ...newApp({ name }, 1), id: `a${i}`, status: 'admitted' })) } };
    });
    await run();
  } finally {
    if (prev === undefined) delete process.env.CF_DATA_DIR; else process.env.CF_DATA_DIR = prev;
    if (blob !== undefined) process.env.BLOB_READ_WRITE_TOKEN = blob;
    await fs.promises.rm(dir, { recursive: true, force: true });
  }
}

test('without saved weights the three rankings count equally', () => {
  const w = readListWeights(undefined);
  assert.ok(w.usn === w.forbes && w.forbes === w.career);
  assert.deepEqual(readListWeights({ listWeights: USN_ONLY }), USN_ONLY);
});

test('saved weights set the average on the app list, the board and the tools', () => isolated(async () => {
  assert.equal((await save({ listWeights: USN_ONLY })).status, 200);
  assert.deepEqual((await (await pathRoute.GET(req('/api/rankings/path'))).json()).weights, USN_ONLY);
  const list = await (await listRoute.GET(req('/api/rankings/list'))).json();
  assert.deepEqual(list.weights, USN_ONLY);
  for (const r of list.rows) assert.equal(r.average, rankOf(r.name, 'usn'));
  const ws = await store.getWorkspace(WS);
  assert.deepEqual(rankedList(ws).rows, list.rows);
  for (const s of decisionBoard(ws, careerData, official).schools) assert.equal(s.average, rankOf(s.name, 'usn'));
}));

test('bad weights are refused, and saving keeps the other settings', () => isolated(async () => {
  for (const bad of [{ usn: 0, forbes: 0, career: 0 }, { usn: 101, forbes: 1, career: 1 }, { usn: -1, forbes: 1, career: 1 }, { usn: 1, forbes: 1 }]) {
    assert.equal((await save({ listWeights: bad })).status, 400);
  }
  await save({ flags: { col: false, va: true, stretch: false } });
  await save({ listWeights: FORBES_ONLY });
  const { careerSettings } = await store.getWorkspace(WS);
  assert.deepEqual(careerSettings, { flags: { col: false, va: true, stretch: false }, listWeights: FORBES_ONLY });
}));

test('the copilot and the MCP server can change the weights', () => isolated(async () => {
  const hub = makeHubTools(WS);
  await hub.executeTool('set_ranked_list_weights', JSON.stringify(FORBES_ONLY));
  const list = JSON.parse(await hub.executeTool('get_ranked_list', '{}'));
  assert.deepEqual(list.weights, FORBES_ONLY);
  for (const r of list.rows) assert.equal(r.average, rankOf(r.name, 'forbes'));
  // A weight left out keeps its value.
  await callTool(WS, 'set_ranked_list_weights', { career: 50 });
  assert.deepEqual(readListWeights((await store.getWorkspace(WS)).careerSettings), { ...FORBES_ONLY, career: 50 });
  assert.match(await hub.executeTool('set_ranked_list_weights', '{"forbes":0,"career":0}'), /above 0/);
  assert.match(JSON.stringify(await callTool(WS, 'set_ranked_list_weights', { forbes: 0, career: 0 })), /above 0/);
  assert.deepEqual(readListWeights((await store.getWorkspace(WS)).careerSettings), { ...FORBES_ONLY, career: 50 });
}));
