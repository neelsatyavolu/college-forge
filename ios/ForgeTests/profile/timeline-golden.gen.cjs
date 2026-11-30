// Writes timeline-golden.json: synthetic workspaces run through the web's Timeline logic
// (public/hub/timeline-plan.js, writing-schedule.js and planSteps from TimelineViews.jsx), so the Swift port
// (Features/Profile/Timeline) can be checked against the same answers.
// Run from the repo root: node ios/ForgeTests/profile/timeline-golden.gen.cjs
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../../..');
const { timeline } = require(path.join(root, 'public/hub/timeline-plan.js'));
const { writingSchedule } = require(path.join(root, 'public/hub/writing-schedule.js'));

const TODAY = '2026-11-27';
const personal = { id: 'ca-ps-1', label: 'Personal statement', prompt: 'Share a story.', limit: 650, unit: 'words', chooseGroup: 'common', choose: 1 };
const personal2 = { id: 'ca-ps-2', label: 'Personal statement 2', prompt: 'A challenge.', limit: 650, unit: 'words', chooseGroup: 'common', choose: 1 };
const college = (slug, deadline, deadlines) => ({ slug, name: slug.replace(/-/g, ' '), short: slug, deadline, deadlines });
const supp = (id, limit, unit = 'words') => ({ id, label: `Essay ${id}`, prompt: 'Why us?', limit, unit, required: true });
const workspace = (over) => ({ colleges: [], essays: { commonApp: [personal], supplements: {} }, essayDrafts: {}, essayStatus: {}, criticalDates: [], ...over });

const cases = [];
const add = (name, ws, apps = [], today = TODAY) => cases.push({ name, today, workspace: ws, apps });

add('order', workspace({
  colleges: [college('alpha', 'EA · Dec 15', [{ plan: 'EA', date: '2026-12-15' }, { plan: 'RD', date: '2027-01-05' }])],
  essays: { commonApp: [personal], supplements: { alpha: [supp('a1', 250)] } },
}));
add('drop-outs', workspace({
  colleges: ['alpha', 'beta', 'gamma'].map((s) => college(s, 'RD · Jan 5', [{ plan: 'RD', date: '2027-01-05' }])),
  essays: { commonApp: [personal], supplements: { alpha: [supp('a1', 250), supp('a2', 100)], beta: [supp('b1', 300)], gamma: [supp('g1', 300)] } },
  essayStatus: { a2: 'final', 'ca-ps-1': 'final' },
  essaySchools: { beta: false },
}), [{ id: 'app-g', slug: 'gamma', name: 'gamma', stage: 'waiting' }]);
{
  const colleges = [];
  const supplements = {};
  ['a', 'b', 'c', 'd', 'e', 'f'].forEach((s, i) => {
    colleges.push(college(s, 'RD · Jan 15', [{ plan: 'RD', date: i < 3 ? '2026-12-20' : '2027-01-15' }]));
    supplements[s] = [supp(s + '1', 400), supp(s + '2', 250)];
  });
  add('steady-pace', workspace({ colleges, essays: { commonApp: [personal], supplements } }));
}
add('crunch', workspace({
  colleges: [college('early', 'EA · Dec 1', [{ plan: 'EA', date: '2026-12-01' }]), college('late', 'RD · Jan 15', [{ plan: 'RD', date: '2027-01-15' }])],
  essays: { commonApp: [personal], supplements: { early: [supp('e1', 650), supp('e2', 650)], late: [supp('l1', 250), supp('l2', 250)] } },
  essayStatus: { 'ca-ps-1': 'final' },
}));
add('started-and-characters', workspace({
  colleges: [college('alpha', 'RD · Jan 5', [{ plan: 'RD', date: '2027-01-05' }])],
  essays: { commonApp: [personal], supplements: { alpha: [supp('a1', 250), supp('a2', 1200, 'characters')] } },
  essayDrafts: { a1: 'one two three', a2: 'Ünïcode ✓ text' },
  essayStatus: { 'ca-ps-1': 'draft' },
}));
add('behind', workspace({
  colleges: [college('alpha', 'EA · Nov 30', [{ plan: 'EA', date: '2026-11-30' }])],
  essays: { commonApp: [personal], supplements: { alpha: [supp('a1', 650), supp('a2', 650), supp('a3', 650)] } },
}));
add('no-round', workspace({
  colleges: [college('alpha', '', [{ plan: 'RD', date: '2027-01-05' }, { plan: 'EA', date: '2026-12-01' }, { plan: 'Financial aid', date: '2026-11-30' }])],
  essays: { commonApp: [personal], supplements: { alpha: [supp('a1', 250)] } },
}));
add('no-round-tracked', workspace({
  colleges: [college('alpha', '', [{ plan: 'RD', date: '2027-01-05' }, { plan: 'EA', date: '2026-12-01' }])],
  essays: { commonApp: [personal], supplements: { alpha: [supp('a1', 250)] } },
}), [{ id: 'app-a', slug: 'alpha', name: 'alpha', stage: 'working', deadline: '2027-01-05', round: 'RD' }]);
add('uc', workspace({
  colleges: [{ slug: 'university-of-california-davis', name: 'University of California-Davis', short: 'UC Davis', deadline: 'RD · Nov 30', deadlines: [{ plan: 'RD', date: '2026-11-30' }] }],
  essays: { commonApp: [personal], supplements: { 'uc-application': [{ id: 'uc-piq-1', label: 'PIQ 1', prompt: 'Leadership', limit: 350, unit: 'words', chooseGroup: 'uc', choose: 1 }] } },
}));
add('timeline-rounds', workspace({
  colleges: [
    college('alpha', 'EA · Nov 1', [{ plan: 'EA', date: '2026-11-01' }, { plan: 'RD', date: '2027-01-05' }]),
    college('beta', '', [{ plan: 'ED', date: '2026-11-15' }, { plan: 'RD', date: '2027-01-02' }]),
    college('gamma', '', []),
  ],
  criticalDates: [{ date: '2026-12-01', label: 'Ask for recs', detail: '', source: 'student' }, { date: '2026-01-01', label: 'Too old', detail: '' }],
}), [{ id: 'app-a', slug: 'alpha', name: 'alpha', stage: 'waiting', decisionDate: { date: '2026-12-12', kind: 'Decision', estimated: true } }]);
add('today-month', workspace({ criticalDates: [{ date: '2027-02-01', label: 'FAFSA', detail: '' }] }));
add('ps-no-supp', workspace({
  colleges: [college('early', 'EA · Dec 10', [{ plan: 'EA', date: '2026-12-10' }]), college('late', 'RD · Jan 5', [{ plan: 'RD', date: '2027-01-05' }])],
  essays: { commonApp: [personal], supplements: { late: [supp('l1', 250)] } },
}));
add('ps-only', workspace({ colleges: [college('solo', 'EA · Jan 1', [{ plan: 'EA', date: '2027-01-01' }])] }));
add('sent-app', workspace({ colleges: [college('alpha', 'EA · Dec 1', [{ plan: 'EA', date: '2026-12-01' }, { plan: 'EA supplement materials', date: '2026-12-05' }])] }),
  [{ id: 'app-a', slug: 'alpha', name: 'alpha', stage: 'waiting' }]);
add('own-events', workspace({
  scholarships: [{ id: 's1', name: 'Rotary', amount: '$1,000', deadline: '2026-12-20', status: 'researching' }, { id: 's2', name: 'Won one', deadline: '2026-12-21', status: 'won' }],
  recommendations: [{ id: 'r1', name: 'Ms. Teacher', type: 'teacher', deadline: '2026-12-10', status: 'asked' }, { id: 'r2', name: 'Done', type: 'counselor', deadline: '2026-12-11', status: 'submitted' }],
}), [
  { id: 'app-a', slug: 'alpha', name: 'Alpha', stage: 'working', followUps: [{ id: 'f1', text: 'Send scores', due: '2026-12-12', done: false, createdAt: 1 }, { id: 'f2', text: 'Old', due: '2026-12-13', done: true, createdAt: 1 }] },
  { id: 'app-z', slug: 'zeta', name: 'Zeta', stage: 'denied', followUps: [{ id: 'f3', text: 'Gone', due: '2026-12-14', done: false, createdAt: 1 }] },
]);
add('class-2028', workspace({
  colleges: [college('alpha', 'EA · Nov 1', [{ plan: 'EA', date: '2027-11-01', projectedFrom: '2026-11-01' }])],
  essays: { commonApp: [personal], supplements: { alpha: [supp('a1', 250)] } },
}));

// Aid, picks, options and everything else at once.
const mixed = (onboarding) => workspace({
  onboarding,
  colleges: [
    college('north', 'ED · Nov 1', [
      { plan: 'ED', date: '2026-11-01' }, { plan: 'ED II', date: '2027-01-05' }, { plan: 'RD', date: '2027-01-05' },
      { plan: 'CSS Profile (ED)', date: '2026-11-15' }, { plan: 'FAFSA', date: '2027-02-01' }, { plan: 'Merit scholarship', date: '2026-12-01' },
      { plan: 'ED supplement materials', date: '2026-11-08' },
    ]),
    college('south', '', [
      { plan: 'EA', date: '2026-12-01', projectedFrom: '2025-12-01' }, { plan: 'RD', date: '2027-01-15' },
      { plan: 'Financial aid priority', date: '2027-02-15' }, { plan: 'Honors program', date: '2026-12-15' },
    ]),
    college('east', 'Rolling', [{ plan: 'Rolling', date: '2027-03-01' }, { plan: 'Priority', date: '2026-12-20' }, { plan: 'CSS Profile', date: '2027-01-10' }]),
    college('west', 'RD · Jan 2', [{ plan: 'RD', date: '2027-01-02' }, { plan: 'Fellows scholarship', date: '2026-12-05' }, { plan: 'Institutional aid form', date: '2027-02-10' }]),
    { slug: 'university-of-california-los-angeles', name: 'University of California-Los Angeles', short: 'UCLA', deadline: 'RD · Nov 30', deadlines: [{ plan: 'RD', date: '2026-11-30' }] },
    { slug: 'university-of-california-berkeley', name: 'University of California-Berkeley', short: 'UC Berkeley', deadline: 'RD · Nov 30', deadlines: [{ plan: 'RD', date: '2026-11-30' }] },
    { slug: 'mid-word', name: 'Midwordington College', short: 'Midword', deadline: '', deadlines: [{ plan: 'RD', date: '2027-01-10' }] },
  ],
  essays: {
    commonApp: [personal, personal2],
    supplements: {
      north: [supp('n1', 250), { ...supp('n2', 150), label: 'Activity (optional)' }, { ...supp('n3', 300), required: false },
        { id: 'n4', label: 'Pick one', prompt: 'Choose', limit: 400, unit: 'words', options: ['Option A (150 word limit)', 'Option B'] }],
      south: [supp('s1', 500), { ...supp('s2', 100), prompt: 'Optional: tell us more' }, { ...supp('s3', 200), label: 'Engineering: Why engineering?', audience: 'Engineering' }],
      east: [supp('e1', 2000, 'characters')],
      west: [supp('w1', 300), supp('w2', 300)],
      'mid-word': [supp('m1', 200)],
      'uc-application': [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: `uc-piq-${n}`, label: `PIQ ${n}`, prompt: 'UC', limit: 350, unit: 'words', chooseGroup: 'uc', choose: 4 })),
    },
  },
  essayDrafts: { 'uc-piq-3': 'some words here', 'uc-piq-6': 'more words in this one here', s1: 'started ' .repeat(40), w2: 'x' },
  essayStatus: { 'uc-piq-8': 'final', w2: 'final' },
  essayHidden: { s3: true },
  essayOption: { n4: 0 },
  commonAppPrompt: 'ca-ps-2',
  criticalDates: [{ date: '2026-11-28', label: 'Send scores', detail: 'SAT to all', source: 'ai' }, { date: '2026-10-20', label: 'Old milestone', detail: '' }],
  scholarships: [{ id: 's1', name: 'Local', deadline: '2026-11-29', status: 'in_progress' }],
  recommendations: [{ id: 'r1', name: 'Coach', type: 'other', deadline: '2026-11-27', status: 'not_asked' }],
});
const mixedApps = [
  { id: 'app-n', slug: 'north', name: 'North', stage: 'working', decisionDate: { date: '2026-12-15', kind: 'Decision', estimated: false } },
  { id: 'app-s', slug: 'south', name: 'South', stage: 'working', ignoreAid: true, followUps: [{ id: 'f1', text: 'Interview', due: '2026-12-02', done: false, createdAt: 1 }] },
  { id: 'app-e', slug: 'east', name: 'East', stage: 'denied', decisionDate: { date: '2026-12-10', kind: 'Decision', estimated: true } },
  { id: 'app-x', name: 'Offlist U', stage: 'working', deadline: '2027-01-20', round: 'EA' },
  { id: 'app-y', name: 'Sent U', stage: 'waiting', deadline: '2027-01-21', round: 'RD', decisionDate: { date: '2027-03-20', kind: 'Decision', estimated: true } },
];
add('mixed-aid', mixed({ listPrefs: { needAid: true }, interview: { meritInterest: 'yes' } }), mixedApps);
add('mixed-no-aid', mixed({ listPrefs: { needAid: false }, interview: { meritInterest: 'no' } }), mixedApps);
add('mixed-later', mixed({}), mixedApps, '2026-12-18');

// planSteps from public/hub/TimelineViews.jsx.
const STEP_ORDER = { outline: 0, draft: 1, final: 2 };
const planSteps = (schedule) => schedule.groups
  .flatMap((g) => g.essays.flatMap((e) => ['outline', 'draft', 'final'].filter((s) => e.targets[s]).map((s) => ({ date: e.targets[s], step: s, id: e.id, school: g.title }))))
  .sort((a, b) => a.date.localeCompare(b.date) || STEP_ORDER[a.step] - STEP_ORDER[b.step] || a.school.localeCompare(b.school));

const opt = (v) => (v === undefined || v === null || v === '' ? null : v);
const shapeWeek = (w) => ({ index: w.index, start: w.start, end: w.end, words: w.words, items: w.items.map((i) => ({ id: i.id, school: i.school, steps: i.steps.map((s) => `${s.step}@${s.by}`) })) });
const out = cases.map((c) => {
  const s = writingSchedule(c.workspace, c.apps, c.today);
  const t = timeline(c.workspace, c.apps, c.today);
  const event = (e) => ({ date: e.date, kind: e.kind, title: e.title, sub: e.sub || '', past: !!e.past, est: !!e.est, mine: !!e.mine, label: opt(e.label), form: e.form ? e.form.id : null, slug: opt(e.slug), tone: opt(e.tone) });
  return {
    ...c,
    expected: {
      schedule: {
        pace: s.pace, startsOn: s.startsOn,
        groups: s.groups.map((g) => ({
          key: g.key, kind: g.kind, title: g.title, slug: g.slug, finishBy: g.finishBy,
          deadline: g.deadline ? `${g.deadline.plan}@${g.deadline.date}${g.deadline.assumed ? '?' : ''}` : null,
          essays: g.essays.map((e) => ({ id: e.id, label: e.label, state: e.state, behind: e.behind, outline: opt(e.targets.outline), draft: opt(e.targets.draft), final: opt(e.targets.final) })),
          finished: g.finished.map((f) => f.id),
        })),
        weeks: s.weeks.map(shapeWeek),
        thisWeek: shapeWeek(s.thisWeek),
        steps: planSteps(s).map((x) => `${x.date} ${x.step} ${x.id}`),
      },
      timeline: {
        months: t.months.map((m) => ({ key: m.key, label: m.label, todayAt: m.todayAt, events: m.events.map(event) })),
        needsRound: t.needsRound.map((n) => ({ slug: n.slug, title: n.title, options: n.options.map((o) => `${o.plan}@${o.date}`) })),
        aid: t.aid.map(event),
      },
    },
  };
});
fs.writeFileSync(path.join(__dirname, 'timeline-golden.json'), JSON.stringify(out, null, 1) + '\n');
console.log(`${out.length} cases`);
