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
const { buildRankListView } = require('../lib/rank-list-view.ts');
const { emptyWorkspace } = require('../lib/store.ts');
const app = (id, name, status = 'planning', round = 'RD') => ({ id, name, status, round });
const ws = (apps, extra = {}) => { const w = emptyWorkspace(); return { ...w, ...extra, tracker: { ...w.tracker, apps } }; };

test('released iPhone apps get the Forge ranking in the shape they know', () => {
  const view = buildRankListView(ws([app('g', 'Gotham University'), app('a', 'Arizona State University', 'admitted'), app('c', 'Cornell University', 'committed', 'ED'), app('m', 'University of Michigan', 'in_progress', 'EA')]));
  assert.deepEqual(view.rows.at(-1), { id: 'g', name: 'Gotham University', position: null, average: null, summary: 'Not ranked', detail: 'Not ranked', outcome: null });
  assert.deepEqual(view.rows.slice(0, 3).map((r) => r.position), [1, 2, 3]);
  const ranks = view.rows.slice(0, 3).map((r) => r.average);
  assert.deepEqual(ranks, [...ranks].sort((x, y) => x - y));
  assert.match(view.rows[0].summary, /^Forge #\d+ · U\.S\. News #\d+/);
  assert.equal(view.rows.find((r) => r.id === 'c').outcome, 'committed');
  assert.equal(view.rows.find((r) => r.id === 'a').outcome, 'admitted');
  assert.match(view.copyText, /Cornell University - ED1/);
});

test('no applications or no workspace gives an empty list', () => {
  assert.deepEqual(buildRankListView(ws([])), { rows: [], copyText: '' });
  assert.deepEqual(buildRankListView(null), { rows: [], copyText: '' });
});
