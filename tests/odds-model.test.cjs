const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (mod, file) => mod._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021, esModuleInterop: true, resolveJsonModule: true } }).outputText, file);
const model = require('../lib/odds-model.ts');
const odds = require('../lib/admission-odds.ts');
const { oddsPlan, localRecord } = require('../lib/odds-plan.ts');
const { emptyWorkspace } = require('../lib/store.ts');

// Synthetic students only.
function student({ sat = '', gpa = '', residency = '', satNote = '' } = {}, colleges = []) {
  const w = emptyWorkspace();
  w.applicant.sat = sat;
  w.applicant.gpaUnweighted = gpa;
  w.applicant.satNote = satNote;
  w.profile.residency = residency;
  w.colleges = colleges;
  return w;
}
const college = (over = {}) => ({ slug: 'synthetic-u', name: 'Synthetic University', short: 'Synthetic', admit: '10%', satRange: '1450-1550', ...over });

test('position raises the estimate for a student high in the range and lowers it for one below', () => {
  const c = college();
  const at = (sat) => odds.baselineFor(c, student({ sat })).percent;
  assert.ok(at('1600') > at('1550') && at('1550') > at('1500') && at('1500') > at('1450') && at('1450') > at('1350'), 'monotonic in SAT');
  assert.ok(at('1500') > 10, 'the middle of the admitted range beats the all-applicant rate');
  assert.ok(at('1350') < 10, 'below the range falls under it');
});

test('one number cannot run away with the estimate', () => {
  const c = college({ satRange: '1500-1520' });
  assert.equal(model.academicPosition(c, student({ sat: '1600' })).z, model.ACADEMIC.zMax);
  assert.equal(model.academicPosition(c, student({ sat: '900' })).z, model.ACADEMIC.zMin);
  assert.ok(odds.baselineFor(college({ admit: '90%' }), student({ sat: '1600' })).percent <= odds.MAX_PERCENT);
});

test('numbers count for more at less selective schools', () => {
  const lift = (rate) => model.adjustForPosition(rate, 1) / model.adjustForPosition(rate, 0);
  const oddsLift = (rate) => {
    const o = (p) => p / (100 - p);
    return o(model.adjustForPosition(rate, 1)) / o(model.adjustForPosition(rate, 0));
  };
  assert.ok(oddsLift(50) > oddsLift(5), 'a steeper slope where admission is mostly numbers');
  assert.ok(lift(5) > 1);
});

test('no comparable SAT or GPA leaves the published rate alone', () => {
  const c = college();
  assert.equal(model.academicPosition(c, student()), null);
  assert.equal(odds.baselineFor(c, student()).percent, 10);
  assert.equal(odds.baselineFor(c, student({ sat: '1300', satNote: 'Applying test-optional' })).percent, 10, 'test-optional scores are not used');
  const uc = college({ slug: 'university-of-california-los-angeles', name: 'University of California, Los Angeles', admit: '9%', satRange: '1300-1500' });
  assert.ok(!/SAT/.test(odds.baselineFor(uc, student({ sat: '1550' })).source), 'UC is test-blind');
});

test('GPA counts against the US News average when the school publishes an unweighted one', () => {
  // Harvard's row carries an unweighted average GPA; with no SAT, GPA alone sets the position.
  const harvard = { slug: 'harvard-university', name: 'Harvard University', short: 'Harvard', admit: '3.6%' };
  const high = odds.baselineFor(harvard, student({ gpa: '4.0' }));
  const low = odds.baselineFor(harvard, student({ gpa: '3.5' }));
  assert.match(high.source, /GPA 4 vs \d\.\d\d average/);
  assert.ok(high.percent > low.percent);
  assert.ok(model.academicPosition(harvard, student({ gpa: '4.0' })).z <= model.ACADEMIC.gpaZMax, 'a 4.0 is a ceiling, not a runaway signal');
});

test('a public school uses the rate for the student\'s residency when research publishes it', () => {
  // Clemson's research file publishes in-state and out-of-state rates.
  const clemson = { slug: 'clemson-university', name: 'Clemson University', short: 'Clemson', admit: '42.4%' };
  const inState = odds.baselineFor(clemson, student({ residency: 'SC' }));
  const outOfState = odds.baselineFor(clemson, student({ residency: 'NC' }));
  assert.match(inState.source, /^In-state admission rate 52\.9%/);
  assert.match(outOfState.source, /^Out-of-state admission rate 40\.4%/);
  assert.equal(odds.baselineFor(clemson, student()).rate, 42.4, 'unknown residency keeps the overall rate');
  const ed = { ...clemson, deadline: 'ED', plans: [{ plan: 'ED', rate: '60%' }] };
  assert.equal(odds.baselineFor(ed, student({ residency: 'SC' })).rate, 60, 'a round rate wins over residency');
});

test('the high school record moves the estimate in proportion to its size', () => {
  assert.equal(model.blendLocal(20, undefined), 20);
  assert.equal(model.blendLocal(20, { applicants: 0, accepted: 0 }), 20);
  const few = model.blendLocal(20, { applicants: 2, accepted: 2 });
  const many = model.blendLocal(20, { applicants: 20, accepted: 20 });
  assert.ok(few > 20 && many > few && many < 100);
  assert.equal(Math.round(model.blendLocal(20, { applicants: 8, accepted: 0 })), 10, 'eight denials halve it');
  const c = college();
  const base = odds.baselineFor(c, student({ sat: '1500' }), undefined, undefined, { applicants: 6, accepted: 5 });
  assert.match(base.source, /with your high school's record \(5 of 6 near you admitted\)/);
});

test('the plan and the save tool use the same high school record', () => {
  const c = college({ slug: 'tufts-university', name: 'Tufts University' });
  const w = student({ sat: '1500', gpa: '3.9' }, [c]);
  const point = (sat, gpa, result) => ({ sat, gpa, result, round: 'RD' });
  const doc = {
    importedAt: Date.now(), classOfYears: 3, student: null,
    colleges: { 'tufts-university': { slug: 'tufts-university', name: 'Tufts University', n: 3, counts: { Accepted: 2, Denied: 1 }, averages: { gpa: null, sat: null }, points: [point(1510, 3.92, 'Accepted'), point(1480, 3.85, 'Accepted'), point(1300, 3.4, 'Denied')] } },
  };
  const target = odds.oddsTargets(w)[0];
  assert.deepEqual(localRecord(doc, w, target), { applicants: 2, accepted: 2 });
  const withLocal = oddsPlan(w, doc).schools[0].prompt;
  const local = localRecord(doc, w, target);
  const saved = odds.oddsFromArgs(c, w, { percent: 1, summary: 'x' }, '2026-11-30', undefined, local);
  assert.match(withLocal, new RegExp(`starting point ${saved.odds.baseline}%`));
  assert.ok(saved.odds.baseline > odds.baselineFor(c, w).percent);
});

test('the prompts ask for a balanced read measured against admitted students', () => {
  const w = student({ sat: '1500' }, [college()]);
  const plan = oddsPlan(w);
  assert.doesNotMatch(plan.read.prompt, /weak spots help the estimate more than praise/);
  assert.match(plan.read.prompt, /Be candid both ways/);
  assert.match(plan.schools[0].prompt, /Compare the student with the students this school admits/);
  assert.match(plan.schools[0].prompt, /don't count those again/);
});

test('a public school without a residency rate asks the AI to find one', () => {
  // Michigan's 2025-26 CDS leaves the residency columns blank.
  const umich = { slug: 'university-of-michigan-ann-arbor', name: 'University of Michigan--Ann Arbor', short: 'Michigan', admit: '16.4%' };
  const prompt = oddsPlan(student({ residency: 'MI' }, [umich])).schools[0].prompt;
  assert.match(prompt, /student is in-state: if one of your searches finds its in-state admission rate/);
  assert.doesNotMatch(oddsPlan(student({}, [umich])).schools[0].prompt, /its in-state admission rate/);
});

test('the CDS residency fact sets a public school\'s starting rate', () => {
  const unc = { slug: 'university-of-north-carolina-chapel-hill', name: 'University of North Carolina--Chapel Hill', short: 'UNC', admit: '16.7%' };
  assert.match(odds.baselineFor(unc, student({ residency: 'NC' })).source, /^In-state admission rate 37%/);
  assert.match(odds.baselineFor(unc, student({ residency: 'VA' })).source, /^Out-of-state admission rate 9\.6%/);
  assert.doesNotMatch(oddsPlan(student({ residency: 'NC' }, [unc])).schools[0].prompt, /its in-state admission rate/, 'no need to search');
});

test('deferred classmates near you are not counted as denials', () => {
  const c = college({ slug: 'tufts-university', name: 'Tufts University' });
  const w = student({ sat: '1500', gpa: '3.9' }, [c]);
  const point = (result) => ({ sat: 1500, gpa: 3.9, result, round: 'EA' });
  const doc = {
    importedAt: Date.now(), classOfYears: 3, student: null,
    colleges: { 'tufts-university': { slug: 'tufts-university', name: 'Tufts University', n: 4, counts: {}, averages: { gpa: null, sat: null }, points: [point('Accepted'), point('Deferred'), point('Deferred'), point('Waitlisted')] } },
  };
  assert.deepEqual(localRecord(doc, w, odds.oddsTargets(w)[0]), { applicants: 2, accepted: 1 });
  const allDeferred = { ...doc, colleges: { 'tufts-university': { ...doc.colleges['tufts-university'], points: [point('Deferred'), point('Deferred')] } } };
  assert.equal(localRecord(allDeferred, w, odds.oddsTargets(w)[0]), undefined);
});

test('the school step limits fetches and asks for a save as soon as each school is done', () => {
  const prompt = oddsPlan(student({ sat: '1500' }, [college()])).schools[0].prompt;
  assert.match(prompt, /at most two web_search calls and at most two web_fetch calls/);
  assert.match(prompt, /Save each school with set_admission_odds as soon as its research is done/);
});

test('essays are judged as a reader would, not marked down for editing suggestions', () => {
  const plan = oddsPlan(student({ sat: '1500' }, [college()]));
  assert.match(plan.read.prompt, /as an admissions reader deciding on the applicant, not as an editor/);
  assert.match(plan.read.prompt, /never an editing suggestion/);
  assert.match(plan.schools[0].prompt, /not for ways a good draft could be developed further/);
});

test('ED II uses the combined ED rate, and ED without a published rate gets the early-decision bump', () => {
  const withEd = college({ admit: '10%', plans: [{ plan: 'ED', rate: '30%' }], deadline: 'ED II' });
  assert.equal(odds.baselineFor(withEd, student({ sat: '1500' })).rate, 30);
  assert.match(odds.baselineFor(withEd, student({ sat: '1500' })).source, /^ED admission rate \(ED I and II combined\) 30%/);
  const noEd = college({ admit: '10%', deadline: 'ED' });
  const rd = college({ admit: '10%', deadline: 'RD' });
  const ed = odds.baselineFor(noEd, student({ sat: '1500' }));
  assert.match(ed.source, /for applying ED \(×1\.6 odds; no published ED rate\)/);
  assert.ok(ed.percent > odds.baselineFor(rd, student({ sat: '1500' })).percent);
  assert.equal(ed.rate, 10, 'the published rate stays the overall one');
  const ed2 = college({ admit: '10%', deadline: 'ED II' });
  assert.match(odds.baselineFor(ed2, student()).source, /for applying ED II/);
  assert.doesNotMatch(odds.baselineFor(college({ admit: '10%', deadline: 'EA' }), student()).source, /for applying/, 'no bump for nonbinding EA');
});

test('the research file\'s ED rate is used when the shortlist has no ED plan', () => {
  // Tufts' research file: "32% ED (1,071 admitted of 3,344 ED applications; CDS 2025-26 ...)".
  const tufts = { slug: 'tufts-university', name: 'Tufts University', short: 'Tufts', admit: '10%', deadline: 'ED II' };
  const b = odds.baselineFor(tufts, student());
  assert.equal(b.rate, 32);
  assert.match(b.source, /^ED admission rate \(ED I and II combined\) 32%/);
  assert.equal(odds.baselineFor({ ...tufts, deadline: 'EA' }, student()).rate, 10, 'an ED rate is not used for EA');
});

test('one school can be re-estimated without rereading an up-to-date application', () => {
  const a = college({ slug: 'a', name: 'A U' });
  const b = college({ slug: 'b', name: 'B U' });
  const w = student({ sat: '1500' }, [a, b]);
  const all = oddsPlan(w);
  assert.ok(all.read, 'a full run always reads');
  assert.deepEqual(all.schools.flatMap((s) => s.keys), ['a', 'b']);
  const one = oddsPlan(w, null, 'b');
  assert.deepEqual(one.schools.flatMap((s) => s.keys), ['b']);
  assert.ok(one.read, 'no saved read yet: read first');
  const fresh = { ...w, applicationRead: { summary: 'x', readAt: 'now', profileFingerprint: odds.profileFingerprint(w) } };
  assert.equal(oddsPlan(fresh, null, 'b').read, null, 'the saved read matches the profile');
  const changed = { ...fresh, applicant: { ...fresh.applicant, sat: '1550' } };
  assert.ok(oddsPlan(changed, null, 'b').read, 'the profile changed since the read');
  assert.deepEqual(oddsPlan(w, null, 'nope').schools, []);
});
