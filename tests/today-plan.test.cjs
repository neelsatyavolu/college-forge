const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const cfTimelinePlan = require('../public/hub/timeline-plan.js');
const cfTodayPlan = require('../public/hub/today-plan.js');
const { todayPlan } = cfTodayPlan;
const today = '2026-12-11';
const app = { id: 'a', name: 'Alpha College', slug: 'alpha', stage: 'working', round: 'RD', deadline: '2027-01-01' };
const ws = {
  colleges: [{ slug: 'alpha', name: 'Alpha College', deadline: 'RD · Jan 1', deadlines: [{ plan: 'RD', date: '2027-01-01' }] }],
  essays: { supplements: { alpha: [{ id: 'a/1', label: 'Community', prompt: 'Describe your community.', required: true, limit: 100 }] } },
  essayDrafts: { 'a/1': 'My neighborhood' },
};

test('Today links the current writing step to Essays and reads its persistent planner state', () => {
  const [step] = todayPlan(ws, [app], today).tasks;
  assert.equal(step.key, 'writing:draft:a/1');
  assert.equal(step.href, '#essays/a%2F1');
  assert.equal(step.done, false);
  assert.equal(todayPlan({ ...ws, plannerDone: { [step.key]: true } }, [app], today).tasks[0].done, true);
  assert.equal(todayPlan({ ...ws, essayStatus: { 'a/1': 'final' } }, [app], today).tasks.length, 0);
  assert.equal(todayPlan(ws, [{ ...app, stage: 'waiting' }], today).tasks.length, 0);
});

test('Today includes open follow-ups and sorts calendar entries without exposing decisions or portal data', () => {
  const tracked = { ...app, stage: 'waiting', decision: { state: 'hidden' }, decisionDate: { date: '2026-12-16' },
    portal: { statusText: 'Admitted' }, login: 'private',
    followUps: [{ id: 'open', text: 'Call counselor', due: today }, { id: 'done', text: 'Sent', done: true }, { id: 'later', text: 'Check portal', due: '2026-12-20' }] };
  const plan = todayPlan(ws, [tracked], today);
  assert.deepEqual(plan.tasks.map(t => t.followUpId), ['open']);
  assert.deepEqual(plan.events.map(e => e.date), [today, '2026-12-16', '2026-12-20']);
  assert.equal(plan.events[1].href, '#decisions');
  assert.doesNotMatch(JSON.stringify(plan), /Admitted|private/);
  assert.deepEqual(todayPlan({}, [], today).tasks, []);
});

test('Today renders an empty workspace and covers a hidden outcome even if its status label contains it', () => {
  const window = { cfTimelinePlan, cfTodayPlan, cfMotion: { useGlide: () => null } };
  for (const file of ['ApplicationParts', 'Today']) {
    const jsx = fs.readFileSync(require.resolve('../public/hub/' + file + '.jsx'), 'utf8');
    const js = ts.transpileModule(jsx, { compilerOptions: { target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.React } }).outputText;
    new Function('window', 'React', js)(window, React);
  }
  window.cfApp.todayIso = () => today;
  const render = apps => renderToStaticMarkup(React.createElement(window.Today, { data: {}, tracker: { apps } }));
  assert.match(render([]), /Add a school/);
  const output = render([{ ...app, stage: 'waiting', decision: { state: 'hidden' }, statusLabel: 'Admitted' }]);
  assert.match(output, /Decision posted/);
  assert.doesNotMatch(output, /Admitted/);
});

test('Today keeps overdue, due and undated tasks even past three and only fills spare slots with tomorrow', () => {
  const due = ['2026-12-10', today, undefined].map((date, i) => ({ id: 'due' + i, text: 'Call ' + i, due: date }));
  const tomorrow = ['one', 'two', 'three'].map(id => ({ id, text: id, due: '2026-12-12' }));
  const inactive = ['closed', 'denied'].map(stage => ({ id: stage, name: stage, stage, followUps: due }));
  for (const [count, expected] of [
    [0, ['a/one', 'a/two']], [1, ['a/due0', 'a/one']],
    [2, ['a/due0', 'a/due1']], [3, ['a/due0', 'a/due1', 'a/due2']],
  ]) {
    const tracked = { ...app, followUps: [...tomorrow, ...due.slice(0, count)] };
    const plan = todayPlan(ws, [tracked, ...inactive], today);
    assert.deepEqual(plan.active, ['a']);
    assert.deepEqual(plan.tasks.map(t => t.key), ['writing:draft:a/1', ...expected]);
  }
});

test('Today suggests one step per essay through Sunday and keeps later steps on the calendar', () => {
  const alpha = [1, 2, 3, 4].map(i => ({ ...ws.essays.supplements.alpha[0], id: 'e' + i, limit: 50 }));
  const data = { colleges: ws.colleges, essays: { supplements: { alpha } } };
  for (const [day, count] of [['2026-12-10', 3], [today, 3], ['2026-12-12', 2], ['2026-12-13', 1]]) {
    const { tasks, events } = todayPlan(data, [app], day);
    assert.deepEqual(tasks.map(t => t.key), ['writing:outline:e1', 'writing:outline:e2', 'writing:outline:e3'].slice(0, count));
    assert.deepEqual(events.filter(e => e.href === '#essays/e4').map(e => e.action), ['Open outline', 'Continue draft', 'Review']);
  }
});

test('Today links selected rounds, estimated decisions, scholarships and milestones to their own destinations', () => {
  const deadlines = [{ plan: 'EA', date: '2026-12-14' }, { plan: 'RD', date: app.deadline, projectedFrom: '2026-01-01' }];
  const data = {
    colleges: [{ ...ws.colleges[0], deadlines }],
    criticalDates: [{ date: today, label: 'Meet counselor' }],
    scholarships: [{ status: 'in_progress', name: 'Merit', deadline: '2026-12-15' }],
  };
  const tracked = { ...app, id: 'a/b', decisionDate: { date: '2027-03-25', estimated: true } };
  const { events } = todayPlan(data, [tracked], today);
  assert.deepEqual(events.map(e => [e.title, e.href]), [
    ['Meet counselor', '#timeline/dates'], ['Scholarship: Merit', '#track'],
    ['Application due (est.)', '#progress/app-a%2Fb'], ['Estimated decision', '#decisions'],
  ]);
  assert.deepEqual(cfTodayPlan.nextEvents(events, today), events.slice(0, 3));
  assert.deepEqual(cfTodayPlan.nextEvents(events, '2026-12-15'), events.slice(1));
  assert.deepEqual(cfTodayPlan.nextEvents(events, '2026-12-16'), events.slice(2));
});

test('an application without a slug keeps its dates when the college goes by a short name', () => {
  const plan = todayPlan({ ...ws, colleges: [{ ...ws.colleges[0], short: 'Alpha' }] }, [{ ...app, slug: undefined }], today);
  assert.equal(plan.events.find(e => e.kind === 'deadline').appId, 'a');
});
