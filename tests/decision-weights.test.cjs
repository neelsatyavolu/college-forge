const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
require.extensions['.ts'] = (mod, file) => mod._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), {compilerOptions:{module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2021, esModuleInterop:true, resolveJsonModule:true}}).outputText, file);
const resolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...args) {
  if (request.startsWith('@/')) {
    const base = path.join(__dirname, '..', request.slice(2));
    return resolve.call(this, fs.existsSync(base + '.ts') ? base + '.ts' : base, ...args);
  }
  return resolve.call(this, request, ...args);
};
const { NextRequest } = require('next/server');
const os = require('node:os');
const store = require('../lib/store.ts');
const { DEFAULT_DECISION_WEIGHTS, fitScores, readDecisionWeights, weightShares, decisionWeightsSchema } = require('../lib/decision-weights.ts');
const { decisionBoard } = require('../lib/decision-board.ts');
const { decisionPlan } = require('../lib/decision-plan.ts');
const { setDecisionPriorities } = require('../lib/decision-tools.ts');
const { toolAllowed } = require('../lib/tool-policy.ts');
const { newApp } = require('../lib/tracker.ts');
const careerData = require('../public/data/career-ranking.json');
const route = require('../app/api/decisions/board/route.ts');

const only = (k) => ({ career: 0, cost: 0, switching: 0, campus: 0, reputation: 0, [k]: 100 });
const parts = (career, cost, campus = 50) => ({ career, cost, switching: null, campus, reputation: 50 });
const offers = () => {
  const w = store.emptyWorkspace();
  const a = (id, name, costOfAttendance) => ({ ...newApp({ name }, 1), id, status: 'admitted', aidOffer: { costOfAttendance, updatedAt: 1 } });
  return { ...w, tracker: { ...w.tracker, apps: [a('c', 'Cornell University', 90000), a('t', 'Arizona State University', 15000)] } };
};

test('career counts most by default and shares add up', () => {
  const s = weightShares(DEFAULT_DECISION_WEIGHTS);
  assert.ok(Object.entries(s).every(([k, v]) => k === 'career' || v < s.career));
  assert.equal(Object.values(s).reduce((t, n) => t + n, 0), 100);
  assert.deepEqual(readDecisionWeights({ career: 'lots' }), DEFAULT_DECISION_WEIGHTS);
  assert.equal(decisionWeightsSchema.safeParse({ career: 0, cost: 0, switching: 0, campus: 0, reputation: 0 }).success, false);
});

test('a gap counts as the average of the other offers, and a priority nobody has data for is left out', () => {
  const [a, b, c] = fitScores([parts(90, 40), parts(50, 60), parts(70, null)], { career: 50, cost: 50, switching: 50, campus: 0, reputation: 0 });
  assert.equal(a.score, 65);
  assert.equal(b.score, 55);
  assert.equal(c.score, 60);
  assert.deepEqual(c.missing, ['cost', 'switching']);
});

test('a school with none of the student’s majors gets no career or switching credit', () => {
  const { priorityScores } = require('../lib/decision-weights.ts');
  const row = { offersNone: true, parts: { career: 1, campus: 1, published: 1 } };
  const p = priorityScores(row, 0, 'direct');
  assert.deepEqual([p.career, p.switching, p.campus, p.cost], [0, 0, 100, 100]);
  assert.equal(priorityScores({ ...row, offersNone: false }, null, '4').switching, 10);
});

test('the AI can only save the picks the weights chose, in order', () => {
  const { picksFromArgs } = require('../lib/decision-picks.ts');
  const pick = (appId) => ({ appId, headline: 'h', why: 'w' });
  const ws = { ...offers(), decisionWeights: only('cost') };
  assert.match(picksFromArgs({ picks: [pick('c'), pick('t')] }, ws, 'x').error, /Arizona State University \(t\), then Cornell/);
  assert.equal(picksFromArgs({ picks: [pick('t'), pick('c')] }, ws, 'x').ok, true);
});

test('the board follows the priorities', () => {
  const order = (w) => decisionBoard({ ...offers(), decisionWeights: w }, careerData).schools.map((s) => s.id);
  assert.deepEqual(order(undefined), ['c', 't']);
  assert.deepEqual(order(only('cost')), ['t', 'c']);
  const before = decisionBoard(offers(), careerData).fingerprint;
  assert.notEqual(decisionBoard({ ...offers(), decisionWeights: only('cost') }, careerData).fingerprint, before, 'saved picks go stale');
});

test('the AI is told the priorities and each fit', () => {
  const ws = { ...offers(), decisionWeights: { career: 25, cost: 75, switching: 0, campus: 0, reputation: 0 } };
  const { prompt } = decisionPlan(ws, decisionBoard(ws, careerData)).step ?? decisionPlan(ws, decisionBoard(ws, careerData));
  assert.match(prompt, /cost 75%, career 25%\./);
  assert.match(prompt, /"fit":\d/);
  assert.doesNotMatch(prompt, /campus life \d+%/);
});

test('agents set the percentage they name and the others share the rest, never from the picks mode', async () => {
  let w = offers();
  const r = await setDecisionPriorities({ cost: 40 }, async (fn) => (w = fn(w)));
  assert.deepEqual(w.decisionWeights, { career: 45, cost: 40, switching: 7, campus: 4, reputation: 4 });
  assert.equal(r.saved, true);
  assert.match((await setDecisionPriorities({ cost: 101 }, async (fn) => (w = fn(w)))).error, /Not saved/);
  assert.equal(w.decisionWeights.cost, 40);
  await setDecisionPriorities({ career: 100 }, async (fn) => (w = fn(w)));
  await setDecisionPriorities({ career: 60 }, async (fn) => (w = fn(w)));
  assert.deepEqual(w.decisionWeights, DEFAULT_DECISION_WEIGHTS, 'all the others were 0, so the defaults say how to share the rest');
  await setDecisionPriorities({ career: 100 }, async (fn) => (w = fn(w)));
  await setDecisionPriorities({ career: 0 }, async (fn) => (w = fn(w)));
  assert.equal(w.decisionWeights.career, 0);
  assert.equal(Object.values(w.decisionWeights).reduce((x, y) => x + y, 0), 100);
  assert.match((await setDecisionPriorities({ career: 80, cost: 40 }, async (fn) => (w = fn(w)))).error, /120%/);
  assert.equal(toolAllowed('decision', 'set_decision_priorities'), false);
});

test('PUT saves priorities for the visitor, answers with the board and refuses bad input', async () => {
  const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'forge-weights-'));
  const prev = process.env.CF_DATA_DIR, blob = process.env.BLOB_READ_WRITE_TOKEN;
  process.env.CF_DATA_DIR = dir; delete process.env.BLOB_READ_WRITE_TOKEN;
  const put = (body, headers = {}) => route.PUT(new NextRequest('http://localhost/api/decisions/board', { method: 'PUT', body: typeof body === 'string' ? body : JSON.stringify(body), headers: { cookie: 'cf_workspace=weights-ws', origin: 'http://localhost', host: 'localhost', 'content-type': 'application/json', ...headers } }));
  try {
    assert.equal((await put({ weights: only('cost') })).status, 400, 'no workspace, none created');
    assert.equal(await store.peekWorkspace('weights-ws'), null);
    await store.updateWorkspace('weights-ws', (w) => ({ ...w, tracker: offers().tracker }));
    const ok = await put({ weights: only('cost') });
    assert.equal(ok.status, 200);
    assert.deepEqual((await ok.json()).schools.map((s) => s.id), ['t', 'c']);
    for (const bad of [{}, { weights: only('nothing') }, { weights: { ...only('cost'), extra: 1 } }, 'not json']) assert.equal((await put(bad)).status, 400);
    assert.equal((await put({ weights: only('career') }, { origin: 'https://evil.example', 'sec-fetch-site': 'cross-site' })).status, 403);
    assert.deepEqual((await store.peekWorkspace('weights-ws')).decisionWeights, only('cost'));
  } finally {
    if (prev === undefined) delete process.env.CF_DATA_DIR; else process.env.CF_DATA_DIR = prev;
    if (blob !== undefined) process.env.BLOB_READ_WRITE_TOKEN = blob;
    await fs.promises.rm(dir, { recursive: true, force: true });
  }
});

test('saved weights read as whole percents that add up to exactly 100', () => {
  assert.deepEqual(readDecisionWeights({ career: 12, cost: 4, switching: 2, campus: 1, reputation: 1 }), DEFAULT_DECISION_WEIGHTS);
  const odd = readDecisionWeights({ career: 1, cost: 1, switching: 1, campus: 0, reputation: 0 });
  assert.equal(Object.values(odd).reduce((a, b) => a + b, 0), 100);
  assert.deepEqual(readDecisionWeights({ career: 47, cost: 33, switching: 13, campus: 4, reputation: 3 }), { career: 47, cost: 33, switching: 13, campus: 4, reputation: 3 });
});
