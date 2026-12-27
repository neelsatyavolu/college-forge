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
const { forgeList, forgeSchoolId, picksOf, rankFor } = require('../lib/forge-list.ts');
const { mergeSettings, careerSettingsSchema, readCareerSettings } = require('../lib/career-settings.ts');
const { rankedListResult, setRankingMajors, officialRankingsResult } = require('../lib/ranking-tools.ts');
const { payRanking, federalResult, cipsFor } = require('../lib/federal-data.ts');
const { emptyWorkspace } = require('../lib/store.ts');
const app = (id, name, status = 'planning') => ({ id, name, status, round: 'RD' });
const ws = (apps, extra = {}) => { const w = emptyWorkspace(); return { ...w, ...extra, tracker: { ...w.tracker, apps } }; };
const CORNELL = 190415;

test('majors come from the ranking settings, then the profile, then nowhere', () => {
  assert.deepEqual(picksOf(null, undefined), { majors: [], schoolMajors: {}, source: 'none' });
  assert.deepEqual(picksOf(null, 'Economics').majors, ['econ']);
  assert.equal(picksOf(null, 'Economics').source, 'intended');
  assert.deepEqual(picksOf({ targets: [] }, 'Economics'), { majors: [], schoolMajors: {}, source: 'picked' });
  assert.deepEqual(picksOf({ targets: ['cs', 'nonsense'] }, 'Economics').majors, ['cs']);
});

test('school majors merge school by school and an empty list clears one', () => {
  const one = mergeSettings({ targets: ['econ'], schoolMajors: { 1: ['cs'] } }, { schoolMajors: { 2: ['math'] } });
  assert.deepEqual(one, { targets: ['econ'], schoolMajors: { 1: ['cs'], 2: ['math'] } });
  assert.deepEqual(mergeSettings(one, { schoolMajors: { 1: [], 2: [] } }), { targets: ['econ'] });
  assert.equal(careerSettingsSchema.safeParse({ schoolMajors: { __proto__x: ['cs'] } }).success, false);
  assert.deepEqual(readCareerSettings({ targets: ['cs'] }), { targets: ['cs'] }, 'settings saved before still read');
});

test('names students write find their school, and lookalikes stay apart', () => {
  assert.equal(forgeSchoolId('UC Berkeley'), 110635);
  assert.equal(forgeSchoolId('Penn State'), 214777);
  assert.equal(forgeSchoolId('Gotham University'), null);
  assert.notEqual(forgeSchoolId('Boston College'), forgeSchoolId('Boston University'));
});

test('the list holds every ranked school and marks an applied school outside it', () => {
  const v = forgeList(ws([app('x', 'Gotham University'), app('m', 'Macalester College'), app('c', 'Cornell University', 'admitted')]));
  assert.equal(v.rows.filter((r) => r.listed).length, 171);
  assert.deepEqual(v.mine.map((m) => m.appId), ['c', 'm', 'x']);
  assert.equal(v.rows.find((r) => r.id === v.mine[1].school).listed, false);
  assert.equal(v.mine[2].school, null);
  assert.ok(v.rows.filter((r) => r.listed).every((r) => r.logo), 'every ranked school has a logo');
  const file = (r) => path.join(__dirname, '../public', r.logo);
  assert.deepEqual(v.rows.filter((r) => r.logo && !fs.existsSync(file(r))).map((r) => r.name), []);
});

test('a school with its own majors is scored on those only', () => {
  const rows = rankFor({ majors: ['econ', 'cs'], schoolMajors: { [CORNELL]: ['econ'] } });
  assert.equal(rows.find((r) => r.id === CORNELL).major, 'econ');
});

test('agents can set majors for everyone and per school, and bad ones save nothing', async () => {
  let w = ws([app('c', 'Cornell University')]);
  const mutate = async (fn) => (w = fn(w));
  const bad = await setRankingMajors({ majors: ['underwater basketry'] }, mutate);
  assert.match(bad.error, /Not saved/);
  assert.equal(w.careerSettings, undefined);
  const ok = await setRankingMajors({ majors: ['Economics', 'cs'], schools: [{ school: 'Cornell', majors: ['econ'] }, { school: 'Gotham University', majors: ['cs'] }] }, mutate);
  assert.deepEqual(w.careerSettings, { targets: ['econ', 'cs'], schoolMajors: { [CORNELL]: ['econ'] } });
  assert.deepEqual(ok.not_found, ['Gotham University']);
  assert.equal(rankedListResult(w).applications[0].scored_on, 'Economics');
  const tried = rankedListResult(w, { majors: [], top: 3, schools: ['MIT'] });
  assert.equal(tried.top.length, 3);
  assert.match(tried.majors_that_count.from, /not saved/);
  assert.equal(tried.schools[0].school, 'Massachusetts Institute of Technology');
});

test('the Pay list is raw published pay, overall and by major, ties sharing a rank', () => {
  const all = payRanking();
  assert.ok(all.length > 1500);
  assert.ok(all.every((r, i) => !i || (r.pay <= all[i - 1].pay && (r.pay === all[i - 1].pay ? r.rank === all[i - 1].rank : r.rank === i + 1))));
  const cs = payRanking('cs');
  assert.ok(cs.length > 100 && cs.every((r) => r.graduates > 0));
  assert.deepEqual(payRanking('nope'), []);
  const fed = require('../public/data/federal-outcomes.json');
  assert.equal(all[0].pay, fed.schools.find((s) => s.id === all[0].id).pay[2], 'year 5: school-wide year 4 counts some graduate students by mistake');
  assert.match(JSON.stringify(officialRankingsResult({ list: 'pay', major: 'cs', top: 2 })), /Computer science/i);
});

test('federal data answers by school, major or both, and says what it does not know', () => {
  const one = federalResult({ schools: ['Cornell', 'Gotham University'], majors: ['econ', 'zzz'] });
  assert.equal(one.schools[0].scorecard_id, CORNELL);
  assert.ok(one.schools[0].programs.length > 0 && one.schools[0].programs.every((p) => cipsFor('econ').includes(p.cip.replace('.', ''))));
  assert.deepEqual(one.schools[1], { school: 'Gotham University', found: false });
  assert.deepEqual(one.unknown_majors, ['zzz']);
  const top = federalResult({ majors: ['11.07'], top: 5 }).majors[0].top;
  assert.equal(top.length, 5);
  assert.ok(top[0].pay_year_4 >= top[4].pay_year_4);
  assert.equal(federalResult({ top: 4 }).overall.length, 4);
});

test('a school scored on one picked major says where the others would put its career', () => {
  const { rankFor } = require('../lib/forge-list.ts');
  const rows = rankFor({ majors: ['econ', 'business', 'cs'], schoolMajors: {} });
  const bentley = rows.find((r) => r.name === 'Bentley University');
  assert.deepEqual([bentley.major, ...bentley.also.map((o) => o.major)].sort(), ['business', 'cs', 'econ']);
  assert.ok(bentley.also.every((o) => o.career >= bentley.parts.career));
});

test('the majors prompt names the picked majors and the tools an agent needs, and asks first when none are picked', () => {
  const { majorsPrompt } = require('../lib/majors-prompt.ts');
  const { RANKING_TOOL_SPECS } = require('../lib/ranking-tools.ts');
  const text = majorsPrompt(['Economics', 'Computer science']);
  assert.match(text, /Economics, Computer science/);
  for (const t of ['get_shortlist', 'get_ranked_list', 'get_profile', 'set_ranking_majors']) assert.ok(text.includes(t), t);
  assert.ok(RANKING_TOOL_SPECS.some((t) => t.name === 'set_ranking_majors'));
  assert.match(majorsPrompt([]), /ask me to confirm/);
});
