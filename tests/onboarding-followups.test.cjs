const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (mod, file) => mod._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021, esModuleInterop: true, resolveJsonModule: true } }).outputText, file);
const { emptyWorkspace } = require('../lib/store.ts');
const { openTiers, namedSinceCounts } = require('../lib/list-mix.ts');
const { fitToMix } = require('../lib/list-fill.ts');
const { checkMix } = require('../lib/interview-tools.ts');
const { upsertCollegeInto } = require('../lib/colleges.ts');
const { modeArgs } = require('../lib/tool-policy.ts');
const { checkStrategy } = require('../lib/strategy-check.ts');

const withChat = (...messages) => {
  const w = emptyWorkspace();
  w.onboarding = { completed: false, interview: { transcript: messages.map((content) => ({ role: 'user', content, at: 1 })) } };
  return w;
};
const counts = 'around 10 reaches, 6 targets, and 4 likelies. Also look at Boston College.';
const more = 'can you put more targets from my list, like baruch and boston college, exeed the inital limit';
const school = (name, tier) => ({ name, tier, reason: 'x' });

test('a later request for more opens that tier and keeps the schools named', () => {
  assert.equal(openTiers(withChat(counts)).size, 0);
  const ws = withChat(counts, more);
  assert.deepEqual([...openTiers(ws)], ['target']);
  const draft = [
    ...Array.from({ length: 10 }, (_, i) => school(`Reach ${i}`, 'reach')),
    school('Boston College', 'reach'), school('Baruch College', 'target'),
    ...Array.from({ length: 8 }, (_, i) => school(`Target ${i}`, 'target')),
    ...Array.from({ length: 4 }, (_, i) => school(`Likely ${i}`, 'likely')),
  ];
  const named = namedSinceCounts(ws, draft);
  assert.deepEqual(named, ['Boston College', 'Baruch College']);
  const { schools } = fitToMix(ws, draft, { reach: 10, target: 6, likely: 4 }, [], named, openTiers(ws));
  assert.equal(schools.filter((s) => s.tier === 'target').length, 9);
  assert.ok(schools.some((s) => s.name === 'Boston College'));
  assert.equal(checkMix(ws, schools), null);
});

const SB = { slug: 'university-of-california-santa-barbara', name: 'UC Santa Barbara', scorecardId: 110705 };
const SC = { slug: 'university-of-california-santa-cruz', name: 'UC Santa Cruz' };

test('a wrong federal ID never overwrites another college', () => {
  let ws = { ...emptyWorkspace(), colleges: [SB, SC] };
  ws = upsertCollegeInto(ws, { ...SB, scorecardId: 110714 });
  ws = upsertCollegeInto(ws, { ...SC, scorecardId: 110714 });
  assert.deepEqual(ws.colleges.map((c) => [c.slug, c.scorecardId]), [[SB.slug, 110705], [SC.slug, 110714]]);
  ws = upsertCollegeInto({ ...emptyWorkspace(), colleges: [{ ...SB, scorecardId: 110714 }] }, { ...SC, scorecardId: 110714 });
  assert.equal(ws.colleges.length, 2);
});

test('research cannot pick a round or re-identify a school', () => {
  const args = JSON.stringify({ slug: SB.slug, name: SB.name, scorecardId: 1, deadline: 'ED · Nov 1', priority: true, deadlines: [{ plan: 'ED', date: '2027-11-01' }] });
  assert.deepEqual(Object.keys(JSON.parse(modeArgs('research', 'upsert_college', args))), ['slug', 'name', 'deadlines']);
  assert.equal(modeArgs('hub', 'upsert_college', args), args);
});

const listWs = () => ({ ...emptyWorkspace(), colleges: [
  { slug: 'harvard-university', name: 'Harvard University' },
  { slug: 'university-of-chicago', name: 'University of Chicago' },
  { slug: 'rice-university', name: 'Rice University' },
  { slug: 'university-of-california-berkeley', name: 'UC Berkeley' },
] });
const plan = (rounds, extra = {}) => ({ ea: [], reasons: 'r', rounds: rounds.map(([s, round]) => ({ school: s, round })), ...extra });

test('early plans: no unwanted ED, no restrictive clash, only listed schools', () => {
  assert.match(checkStrategy(listWs(), plan([['Rice University', 'ED I']])).problem, /recommends no ED/);
  assert.match(checkStrategy(listWs(), plan([['Harvard University', 'REA'], ['University of Chicago', 'EA']])).problem, /restrictive/);
  const ok = checkStrategy(listWs(), plan([['Harvard University', 'REA'], ['University of California, Berkeley', 'RD'], ['University of Oxford', 'RD']], { ea: ['Harvard University', 'UC Berkeley', 'University of Oxford'] }));
  assert.equal(ok.problem, null);
  assert.deepEqual(ok.dropped, ['University of Oxford']);
  assert.deepEqual(ok.strategy.ea, ['Harvard University']);
  assert.equal(checkStrategy(listWs(), plan([['Rice University', 'ED I']], { ed: 'Rice University' })).problem, null);
});

test('a new early plan answers and clears the rounds pop-up', async () => {
  const T = require('../lib/interview-tools.ts');
  let state = listWs();
  state.onboarding = { completed: false, interview: { phase: 'strategy', transcript: [], roundsCheck: { ed: { why: '', options: [] }, rea: { why: '', options: [] } } } };
  const tools = T.makeInterviewTools(async (fn) => (state = fn(state)), async () => state, () => {});
  await tools.execute('recommend_strategy', JSON.stringify({ reasons: 'r', ea: [], rounds: [{ school: 'Harvard University', round: 'REA', deadline: '2027-11-01' }] }));
  assert.equal(state.onboarding.interview.roundsCheck, undefined);
});
