const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (mod, file) => mod._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021, esModuleInterop: true, resolveJsonModule: true } }).outputText, file);
const { emptyWorkspace } = require('../lib/store.ts');
const { parseTierCounts, askedMix } = require('../lib/list-mix.ts');
const { fitToMix } = require('../lib/list-fill.ts');
const { checkMix } = require('../lib/interview-tools.ts');

const asked = 'I would like around 10 reaches, 6 targets, and 4 likelies.';
const goal = { reach: 10, target: 6, likely: 4 };
const withChat = (...messages) => {
  const w = emptyWorkspace();
  w.onboarding = { completed: false, interview: { transcript: messages.map((content) => ({ role: 'user', content, at: 1 })) } };
  return w;
};
const school = (tier, i, extra = {}) => ({ name: `Mine ${tier} ${i}`, tier, reason: 'x', ...extra });
const pool = ['reach', 'target', 'likely'].flatMap((tier) => Array.from({ length: 12 }, (_, i) => ({ name: `${tier} College ${i}`, slug: `${tier}-college-${i}`, tier, note: 'fits' })));

test("reads the student's own tier counts, and ignores partial or small change requests", () => {
  assert.deepEqual(parseTierCounts(asked), goal);
  assert.equal(parseTierCounts('add 2 reaches, 1 target and 1 likely'), null);
  assert.equal(parseTierCounts('10 reaches please'), null);
  assert.deepEqual(askedMix(withChat(asked, 'swap Duke')), goal);
  assert.equal(askedMix(emptyWorkspace()), null);
});

test('trims over-full tiers and fills short ones, keeping current schools', () => {
  const draft = [...Array.from({ length: 6 }, (_, i) => school('reach', i)), school('target', 0, { current: true }), ...Array.from({ length: 8 }, (_, i) => school('target', i + 1)), ...Array.from({ length: 4 }, (_, i) => school('likely', i))];
  const { schools, added, removed } = fitToMix(emptyWorkspace(), draft, goal, pool);
  const n = (t) => schools.filter((s) => s.tier === t).length;
  assert.deepEqual([n('reach'), n('target'), n('likely')], [10, 6, 4]);
  assert.equal(added.length, 4);
  assert.equal(removed.length, 3);
  assert.ok(schools.some((s) => s.name === 'Mine target 0'));
  assert.equal(checkMix(withChat(asked), schools), null);
  assert.match(checkMix(withChat(asked), draft), /asked for 10 \/ 6 \/ 4/);
});
