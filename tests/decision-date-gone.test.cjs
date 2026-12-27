const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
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
const { newApp, decisionDateOf, nextDate } = require('../lib/tracker.ts');
const { upcoming } = require('../lib/tracker-service.ts');
const { emptyWorkspace } = require('../lib/store.ts');

const TODAY = '2026-12-26';
const portal = (statusText, update) => ({ checkedAt: 1, ok: true, error: '', statusText, checklist: [], update });
const app = (extra) => ({ ...newApp({ name: 'Gotham University' }, 1), id: 'g', round: 'EA', status: 'complete', decisionDate: '2027-01-31', ...extra });
const listed = (a) => { const ws = emptyWorkspace(); return upcoming({ ...ws, tracker: { ...ws.tracker, apps: [a] } }, TODAY).filter((d) => d.kind === 'Decision'); };

test('an application still waiting keeps its decision date', () => {
  assert.equal(decisionDateOf(app(), TODAY).date, '2027-01-31');
  assert.equal(listed(app()).length, 1);
});

test('once a decision is in, its expected date is gone, opened or not', () => {
  const posted = portal('', 'Decision posted');
  for (const a of [
    app({ portal: posted }),
    app({ portal: posted, decisionSeen: '|Decision posted' }),
    app({ status: 'admitted' }), app({ status: 'denied' }), app({ status: 'waitlisted' }),
  ]) {
    assert.equal(decisionDateOf(a, TODAY), null, `${a.status} ${a.decisionSeen || ''}`);
    assert.equal(nextDate(a, TODAY), null);
    assert.deepEqual(listed(a), []);
  }
});

test('a deferred application waits for its Regular Decision date', () => {
  assert.equal(decisionDateOf(app({ status: 'deferred', decisionDate: '2027-03-20' }), TODAY).date, '2027-03-20');
  const opened = app({ status: 'deferred', decisionDate: '2027-03-20', portal: portal('', 'Decision posted'), decisionSeen: '|Decision posted' });
  assert.equal(decisionDateOf(opened, TODAY).date, '2027-03-20');
});
