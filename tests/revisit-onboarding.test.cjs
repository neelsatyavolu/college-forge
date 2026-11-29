const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (mod, file) => mod._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021, esModuleInterop: true, resolveJsonModule: true } }).outputText, file);
const { emptyWorkspace } = require('../lib/store.ts');
const { startInterview } = require('../lib/interview-checklist.ts');
const { buildInterviewPrompt } = require('../lib/interview-prompt.ts');
const T = require('../lib/interview-tools.ts');
const { toolAllowed } = require('../lib/tool-policy.ts');

const done = (mode) => {
  const ws = emptyWorkspace();
  ws.onboarding = { completed: true, interview: startInterview(1, mode) };
  return ws;
};

test('a follow-up gets its own prompt: no setup interview, asks what to change', () => {
  const revisit = buildInterviewPrompt(done('revisit'));
  assert.match(revisit, /This is a follow-up, not setup/);
  assert.match(revisit, /What would you like to change\?/);
  assert.doesNotMatch(revisit, /This is the first time they use Forge/);
  assert.doesNotMatch(revisit, /Start with what you know/);
  const setup = buildInterviewPrompt(done());
  assert.match(setup, /This is the first time they use Forge/);
  assert.doesNotMatch(setup, /This is a follow-up/);
});

test('finish_update closes a follow-up and refuses during first-time setup', async () => {
  for (const [mode, closes] of [['revisit', true], [undefined, false]]) {
    let state = done(mode);
    const tools = T.makeInterviewTools(async (fn) => (state = fn(state)), async () => state, () => {});
    const out = await tools.execute('finish_update', '{}');
    assert.equal(state.onboarding.interview.phase, closes ? 'done' : 'interview', out);
  }
});

test('the follow-up can save per-school majors and finish, in onboarding mode only as listed', () => {
  assert.equal(toolAllowed('onboarding', 'finish_update'), true);
  assert.equal(toolAllowed('onboarding', 'set_school_majors'), true);
  assert.equal(toolAllowed('research', 'finish_update'), false);
});
