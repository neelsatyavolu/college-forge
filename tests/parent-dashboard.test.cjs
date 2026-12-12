const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

const window = {};
for (const file of ['ApplicationParts', 'ParentTabs', 'ProgressView']) {
  const jsx = fs.readFileSync(require.resolve('../public/hub/' + file + '.jsx'), 'utf8');
  const js = ts.transpileModule(jsx, { compilerOptions: { target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.React } }).outputText;
  new Function('window', 'React', js)(window, React);
}
const { parentPlan, ParentSummary, ParentDecisions, ParentPortals, ParentDates } = window.cfParentTabs;
const render = (component, props) => renderToStaticMarkup(React.createElement(component, { name: 'Sam', ...props }));
const today = '2026-12-11';
const app = { id: 'a', name: 'Alpha College', stage: 'waiting', status: 'complete', decision: { state: 'none' } };
const deferred = { ...app, round: 'EA', status: 'deferred', statusLabel: 'Deferred',
  decision: { state: 'recorded' }, decisionDate: { date: '2027-03-25', projected: true } };

test('A new posting after deferral stays private in the overview, decisions and portals', () => {
  const apps = [{ ...deferred, decision: { state: 'hidden', result: 'admitted', portalText: 'Congratulations' },
    decisionNote: 'Private note', portalLinked: true, portal: { statusText: 'Admitted', update: 'Welcome' } }];
  const plan = parentPlan({ progress: { apps } }, today);
  assert.deepEqual(plan.posted, apps);
  assert.deepEqual([plan.opened, plan.waiting, plan.dates], [[], [], []]);
  for (const component of [ParentSummary, ParentDecisions, ParentPortals]) {
    const html = render(component, { apps, plan, total: 1 });
    assert.match(html, /Alpha College/);
    assert.match(html, /Posted/i);
    assert.doesNotMatch(html, /Admitted|Congratulations|Welcome|Private note|Deferred|Regular Decision/i);
  }
});

test('An opened deferral also appears under Regular Decision with its next release date', () => {
  const unknown = { ...app, id: 'b', name: 'Beta College' };
  const plan = parentPlan({ progress: { apps: [unknown, deferred] } }, today);
  assert.deepEqual(plan.opened, [deferred]);
  assert.deepEqual(plan.waiting, [deferred, unknown]);
  assert.deepEqual(plan.dates.map(d => [d.date, d.title]), [['2027-03-25', 'Regular Decision · estimated']]);
  const html = render(ParentDecisions, { plan });
  assert.match(html, /Deferred.*Regular Decision.*Mar 25.*\(est\.\).*Beta College.*Decision date unknown/);
});

test('Optional checklist items and already sent applications do not trigger missing or late warnings', () => {
  const apps = [{ ...app, deadline: '2026-11-01', missing: [], portalLinked: true,
    portal: { checklist: [{ item: 'Portfolio', done: false, optional: true }] } },
    { ...app, id: 'b', name: 'Beta College', stage: 'working', submittedAt: '2026-10-31', deadline: '2026-11-01' }];
  const plan = parentPlan({ progress: { apps } }, today);
  assert.deepEqual(plan.attention, []);
  const html = render(ParentPortals, { apps });
  assert.match(html, /No missing items.*Portfolio.*optional/);
  assert.doesNotMatch(html, /All received|\d+ missing/);
});

test('Overview prioritizes overdue and due items, then missing documents, before later reminders', () => {
  const apps = [{ ...app, missing: ['Transcript'], portalLinked: true,
    followUps: [{ text: 'Visit campus', due: '2027-02-01' }, { text: 'Call counselor', due: today }] },
    { ...app, id: 'b', stage: 'working', deadline: '2026-12-10' },
    { ...app, id: 'c', stage: 'closed', missing: ['Old form'] }];
  const plan = parentPlan({ progress: { apps, flags: [{ text: 'Check address' }] } }, today);
  assert.equal(plan.submitted, 1);
  assert.deepEqual(plan.attention.map(r => r.title), [
    'Application deadline passed', 'Call counselor', 'Transcript', 'Check address', 'Visit campus',
  ]);
  assert.equal(plan.attention[1].followUp, true);
  assert.equal(plan.attention[2].tab, 'portals');
  const html = render(ParentSummary, { plan, total: apps.length });
  assert.match(html, /Transcript.*Show all 5 items/);
  assert.doesNotMatch(html, /Old form/);
});

test('Dates include today and sort upcoming shared deadlines, omitting completed and ignored items', () => {
  const plan = parentPlan({
    progress: { apps: [{ ...app, stage: 'working', deadline: '2027-01-01', followUps: [{ text: 'Visit', due: '2026-12-15' }] }] },
    criticalDates: [{ date: '2026-12-10', label: 'Past' }, { date: today, label: 'Meet counselor' }],
    scholarships: [{ name: 'Merit', deadline: '2026-12-20' }, { name: 'Done', deadline: today, status: 'submitted' }],
    recommendations: [{ name: 'Teacher', deadline: '2026-12-18' }, { name: 'Sent', deadline: today, status: 'submitted' }],
    aidBySchool: [
      { name: 'Alpha', deadlines: [{ kind: 'aid', plan: 'CSS Profile', date: '2027-01-15' }, { kind: 'application', date: today }] },
      { name: 'Beta', ignoreAid: true, deadlines: [{ kind: 'aid', date: today }] },
    ],
  }, today);
  assert.deepEqual(plan.dates.map(d => d.title), ['Meet counselor', 'Visit', 'Recommendation due', 'Merit', 'Application deadline', 'CSS Profile']);
  assert.doesNotMatch(render(ParentSummary, { plan, total: 1 }), /CSS Profile/);
  assert.match(render(ParentDates, { rows: plan.dates }), /2027-01-15.*CSS Profile/);
});

test('A timed release that falls today locally stays on the calendar even if the school date was yesterday', () => {
  const at = new Date(today + 'T00:30:00').toISOString();
  const apps = [{ ...app, decisionDate: { date: '2026-12-10', at } }];
  const plan = parentPlan({ progress: { apps } }, today);
  assert.deepEqual(plan.dates.map(d => d.date), [today]);
  assert.match(render(ParentDates, { rows: plan.dates }), /Decision release.*Alpha College/);
});

test('Shared Progress shows a new posting instead of the prior deferral in both views', () => {
  const tracker = { apps: [{ ...deferred, decision: { state: 'hidden', portalText: '' } }] };
  for (const initialTab of ['overview', 'decisions']) {
    const html = render(window.ProgressView, { tracker, editable: false, initialTab });
    assert.match(html, /Posted/);
    assert.doesNotMatch(html, /Deferred/);
  }
});
