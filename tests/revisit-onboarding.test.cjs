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

test('during the early-plan step the prompt demands the card, and an ED change in chat updates the pending plan', async () => {
  const os = require('node:os');
  const path = require('node:path');
  const { updateWorkspace, getWorkspace } = require('../lib/store.ts');
  const { makeHubTools } = require('../lib/hub-tools.ts');
  const ws = done();
  ws.onboarding.interview = { ...ws.onboarding.interview, phase: 'strategy', strategy: { ed: 'Penn', ea: ['Michigan'], reasons: 'x', confirmed: false } };
  assert.match(buildInterviewPrompt(ws), /call recommend_strategy with the FULL updated plan/);

  const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'forge-strategy-'));
  const oldDir = process.env.CF_DATA_DIR, oldToken = process.env.BLOB_READ_WRITE_TOKEN;
  process.env.CF_DATA_DIR = dir; delete process.env.BLOB_READ_WRITE_TOKEN;
  try {
    await updateWorkspace('strategy-test', () => ws);
    await makeHubTools('strategy-test').executeTool('set_early_decision', JSON.stringify({ school: 'Washington University in St. Louis' }));
    const after = (await getWorkspace('strategy-test')).onboarding.interview.strategy;
    assert.equal(after.ed, 'Washington University in St. Louis');
    assert.deepEqual(after.ea, ['Michigan']);
  } finally {
    if (oldDir === undefined) delete process.env.CF_DATA_DIR; else process.env.CF_DATA_DIR = oldDir;
    if (oldToken !== undefined) process.env.BLOB_READ_WRITE_TOKEN = oldToken;
    await fs.promises.rm(dir, { recursive: true, force: true });
  }
});

test('the rounds step follows the early plan the student confirmed', () => {
  const { buildPlan } = require('../lib/build-plan.ts');
  const ws = done();
  ws.onboarding.interview = { ...ws.onboarding.interview, phase: 'plan', strategy: { ed: 'WashU', ea: ['Michigan'], reasons: 'x', confirmed: true, rounds: [{ school: 'WashU', round: 'ED I' }] } };
  assert.match(buildPlan(ws).rounds.prompt, /confirmed this early plan; use exactly these choices.*Early Decision WashU; Early Action Michigan; rounds WashU: ED I/);
  ws.onboarding.interview.strategy.confirmed = false;
  assert.doesNotMatch(buildPlan(ws).rounds.prompt, /confirmed this early plan/);
});

test('setup reopens the quick-start form when the student asks to restart, and the revisit follow-up does not', () => {
  const setup = buildInterviewPrompt(done());
  assert.match(setup, /asks to restart, start over, go back to the form[^\n]*ask_question kind "intake" again/);
  assert.doesNotMatch(buildInterviewPrompt(done('revisit')), /asks to restart, start over/);
});

test('the setup chat has a Start over button that resets only the interview and opens the form again', () => {
  const src = fs.readFileSync(require.resolve('../public/hub/OnboardingChat.jsx'), 'utf8');
  assert.match(src, />Start over</);
  assert.match(src, /const startOver = async[\s\S]*?postAction\("start-interview", \{\}\)[\s\S]*?send\(OC_KICKOFF\)/);
});
