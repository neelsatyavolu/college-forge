const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (mod, file) => mod._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021, esModuleInterop: true, resolveJsonModule: true } }).outputText, file);
const { emptyWorkspace } = require('../lib/store.ts');
const { newApp } = require('../lib/tracker.ts');
const { costOf } = require('../lib/decision-board.ts');
const { fullPrice, priceInText } = require('../lib/school-price.ts');
const { schoolScholarships, takenOff, yearlyAmounts } = require('../lib/school-scholarships.ts');

const PREFS = { ambition: 'balanced', settings: [], size: 'any', regions: [], notes: '', needAid: false };
const BUFFALO = { name: 'University at Buffalo', slug: 'university-at-buffalo-suny' };
const ws = (residency = 'OR', prefs = {}) => { const w = emptyWorkspace(); return { ...w, profile: { ...w.profile, residency }, onboarding: { ...w.onboarding, listPrefs: { ...PREFS, ...prefs } } }; };
const sum = (w, a) => schoolScholarships(w, a).yearly.reduce((t, n) => t + n, 0);
const app = (extra = {}, school = BUFFALO) => ({ ...newApp({ name: school.name }, 1), slug: school.slug, status: 'admitted', ...extra });

test('the price in a research note is the one for where the student lives', () => {
  const pitt = '~$44,400 PA resident / ~$66,134 out-of-state (tuition $21,594 / $43,328 + fees $2,152)';
  assert.equal(priceInText(pitt, true), 66134);
  assert.equal(priceInText(pitt, false), 44400);
  assert.equal(priceInText('PA resident $41,772-$46,680 (tuition $20,878); non-PA resident $65,468-$70,376', true), 65468);
  assert.equal(priceInText('$102,188 COA for on-campus residents', true), null);
});

test('a note with only tuition falls back to the full federal price', () => {
  const note = { facts: [{ key: 'sticker_cost', value: '2026-27 tuition & fees $22,426 NJ resident / $42,300 non-resident' }] };
  const p = fullPrice('New Jersey Institute of Technology', undefined, note, 'OR');
  assert.equal(p.kind, 'nonresident');
  assert.ok(p.amount > 55000, String(p.amount));
});

test('every admitted school a student from another state could add has a cost, and residents pay less', () => {
  for (const name of ['Penn State', 'Rutgers University', 'Arizona State University', 'Binghamton University', 'University at Buffalo', 'University of Pittsburgh']) {
    const away = costOf(ws('OR'), app({}, { name })).cost;
    assert.ok(away && away.amount > 50000, name);
  }
  assert.ok(costOf(ws('NY'), app()).cost.amount < costOf(ws('OR'), app()).cost.amount - 15000);
});

test('yearly amounts: stated per year first, then per term, then a four-year total split', () => {
  assert.deepEqual(yearlyAmounts('Dean Scholarship, $54,000 total ($13,500 per year over four years)'), [13500]);
  assert.deepEqual(yearlyAmounts('$72,000 total ($18,000/year for 4 years)'), [18000]);
  assert.deepEqual(yearlyAmounts('Merit scholarship: $37,000 annually'), [37000]);
  assert.deepEqual(yearlyAmounts('$5,000 per semester'), [10000]);
  assert.deepEqual(yearlyAmounts('$80,000 over four years'), [20000]);
  assert.deepEqual(yearlyAmounts('$12,000'), [12000]);
});

test('one scholarship saved in three places under two names counts once; two different ones add up', () => {
  const w = ws();
  const a = app({ notes: 'Scholarship: Provost Scholarship, $72,000 total ($18,000 per year over four years).', decisionNote: 'Merit scholarship: $18,000 annually.' });
  const listed = { ...w, scholarships: [{ id: '1', name: 'Provost', amount: '$18,000 per year', status: 'won', kind: 'school', slug: BUFFALO.slug }] };
  assert.equal(sum(listed, a), 18000);
  assert.equal(sum(listed, app({ decisionNote: 'Honors award: $2,500 a year.' })), 20500);
});

test('awards not won, loans and other schools never lower the cost', () => {
  const w = { ...ws(), scholarships: [{ id: '1', name: 'X', amount: '$9,000', status: 'submitted', kind: 'school', slug: BUFFALO.slug }, { id: '2', name: 'Y', amount: '$9,000', status: 'won', kind: 'school', slug: 'cornell' }] };
  for (const notes of ['Apply for the $10,000 honors scholarship by Jan 5.', 'Scholarships up to $20,000 a year.', 'Offered a $5,500 federal loan and grant advice.', 'Paid the $70 fee.', 'I did not receive the $20,000 scholarship.', 'I didn’t get the $20,000 award.', 'Honors scholarship is $10,000 a year.', 'Offers a $9,000 merit scholarship.']) {
    assert.equal(sum(w, app({ notes })), 0, notes);
  }
});

test('a letter the student has not opened never shows through the cost', () => {
  const portal = { checkedAt: 2, ok: true, error: '', statusText: 'Updated', checklist: [], update: 'Decision posted' };
  const letters = [{ id: 'l', decisionKey: 'Updated|Decision posted', capturedAt: 1, kind: 'text', result: 'admitted', awards: [{ name: 'Merit', amount: '$18,000', period: 'per year' }], seen: false }];
  const hidden = app({ status: 'submitted', portal, letters });
  assert.equal(sum(ws(), hidden), 0);
});

test('scholarships come off the full price, are already in an income average, and an offer’s grants replace them', () => {
  const full = costOf(ws(), app()).cost.amount;
  const note = { decisionNote: 'Provost Scholarship: $18,000 per year.' };
  const less = costOf(ws(), app(note)).cost;
  assert.equal(less.amount, full - 18000);
  assert.match(less.label, /out-of-state price minus \$18,000 in scholarships/);
  assert.equal(costOf(ws(), app({ ...note, aidOffer: { grants: 25000, updatedAt: 1 } })).cost.amount, full - 25000);
  assert.equal(costOf(ws(), app({ ...note, aidOffer: { costOfAttendance: 60000, updatedAt: 1 } })).cost.amount, 42000);
  const home = ws('NY', { needAid: true, incomeBracket: 'lt30' });
  assert.equal(costOf(home, app({ decisionNote: 'Award: $1,000 per year.' })).cost.amount, costOf(home, app()).cost.amount);
  assert.equal(costOf(ws(), app({ decisionNote: 'Full ride scholarship.' })).cost.amount, 0);
});

test('two named awards of the same size both count, and one repeated in a note does not', () => {
  const listed = { ...ws(), scholarships: [{ id: '1', name: 'Dean Scholarship', amount: '$5,000 per year', status: 'won', kind: 'school', slug: BUFFALO.slug }] };
  assert.equal(sum(listed, app({ notes: 'Music scholarship awarded $5,000 per year.' })), 10000);
  assert.equal(sum(ws(), app({ notes: 'Dean Scholarship: $5,000 per year. Dean Scholarship: $5,000 per year.' })), 5000);
});

test('a full ride only counts once it was given, and full tuition adds to a separate award', () => {
  assert.equal(schoolScholarships(ws(), app({ notes: 'Full ride scholarship available.' })).fullRide, false);
  assert.equal(schoolScholarships(ws(), app({ notes: 'I was awarded a full ride scholarship.' })).fullRide, true);
  const won = { yearly: [5000, 40000], fullTuition: true, fullRide: false };
  assert.equal(takenOff(won, 60000, 40000), 45000, 'the $40,000 is the full tuition said again');
  assert.equal(takenOff({ yearly: [90000], fullTuition: false, fullRide: false }, 60000, 40000), 60000);
});

test('a public college has no price until the home state is known; a private one does', () => {
  assert.equal(fullPrice('University at Buffalo', undefined, null, undefined), null);
  assert.equal(fullPrice('University at Buffalo', undefined, null, undefined, true).kind, 'nonresident');
  assert.equal(fullPrice('Brandeis University', undefined, null, undefined).kind, 'private');
  assert.match(costOf(ws(''), app()).note, /home state/);
  assert.equal(priceInText('Nonresident $60,000; resident $30,000', false), 30000);
});

test('each amount goes with its own award, and what is left to pay is not one', () => {
  assert.equal(sum(ws(), app({ notes: 'Merit scholarship: $10,000 per year, remaining cost $40,000 per year.' })), 10000);
  assert.equal(sum(ws(), app({ notes: 'Merit scholarship: $10,000 per year, leaving $40,000 to pay.' })), 10000);
  const both = schoolScholarships(ws(), app({ notes: 'Awarded full tuition scholarship and a $5,000 per year housing grant.' }));
  assert.deepEqual(both, { yearly: [5000], fullTuition: true, fullRide: false });
  assert.equal(sum(ws(), app({ notes: 'Scholarship: Dean Scholarship, $54,000 total ($13,500 per year over four years).' })), 13500);
});

test('a public college never shows the in-state income average before the home state is known', () => {
  const unknown = costOf(ws('', { needAid: true, incomeBracket: 'lt30' }), app());
  assert.equal(unknown.cost, null);
  assert.match(unknown.note, /home state/);
});

test('a loan or an easy application in the same sentence does not cancel an award', () => {
  for (const notes of ['Received a $20,000 per year merit scholarship and a $5,500 federal loan.', 'Received a $5,500 federal loan and a $20,000 per year merit scholarship.', 'Merit scholarship: $20,000 per year, no separate application required.']) {
    assert.equal(sum(ws(), app({ notes })), 20000, notes);
  }
  assert.equal(sum(ws(), app({ notes: 'Merit scholarship: $20,000 per year, if selected.' })), 0);
});
