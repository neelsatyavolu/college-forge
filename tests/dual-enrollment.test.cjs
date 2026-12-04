const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (mod, file) => mod._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021, esModuleInterop: true, resolveJsonModule: true } }).outputText, file);
const { emptyWorkspace } = require('../lib/store.ts');
const { collegeGpa, dualEnrollmentLine, DUAL_ENROLLMENT_RULES } = require('../lib/dual-enrollment.ts');
const { checkWorkspacePatch, applyWorkspacePatch } = require('../lib/workspace-patch.ts');
const { runProfileTool } = require('../lib/hub-profile-tools.ts');
const { snapshot } = require('../lib/hub-context.ts');
const { suggestMajors } = require('../lib/major-finder.ts');

const foothill = [
  { course: 'MATH 1A Calculus', college: 'Foothill College', term: 'Fall 2025', grade: 'A', units: '5' },
  { course: 'CS 1A Object-Oriented Programming in Java', college: 'Foothill College', term: 'Winter 2026', grade: 'B+', units: '4.5' },
  { course: 'PSYC 1', college: 'Foothill College', term: 'Spring 2026', grade: 'P', units: '4' },
  { course: 'ENGL 1B', college: 'Foothill College', term: 'Fall 2026' },
];

test('collegeGpa weights letter grades by units and skips pass, in-progress and unitless rows', () => {
  // (4.0*5 + 3.3*4.5) / 9.5 = 3.668...
  assert.equal(collegeGpa(foothill), '3.67');
  assert.equal(collegeGpa([{ course: 'X', college: 'Y', grade: 'P', units: '3' }]), null);
  assert.equal(collegeGpa([]), null);
});

test('dualEnrollmentLine names the college, course count, units, GPA and in-progress courses', () => {
  const line = dualEnrollmentLine(foothill);
  assert.match(line, /4 college courses/);
  assert.match(line, /Foothill College/);
  assert.match(line, /college GPA 3\.67/);
  assert.match(line, /MATH 1A Calculus \(Fall 2025, A, 5 units\)/);
  assert.match(line, /ENGL 1B \(Fall 2026, in progress\)/);
  assert.equal(dualEnrollmentLine([]), '');
});

test('rules tell the AI to keep college grades out of the high school GPA and that the student stays a first-year applicant', () => {
  assert.match(DUAL_ENROLLMENT_RULES, /first-year/i);
  assert.match(DUAL_ENROLLMENT_RULES, /gpaUnweighted/);
  assert.match(DUAL_ENROLLMENT_RULES, /dualEnrollment/);
});

test('the empty workspace has an empty dual-enrollment list', () => {
  assert.deepEqual(emptyWorkspace().profile.coursework.dualEnrollment, []);
});

test('a patch with dual-enrollment courses validates and replaces the list, keeping other coursework', () => {
  const ws = emptyWorkspace();
  ws.profile.coursework = { ...ws.profile.coursework, aps: ['AP Biology'] };
  const checked = checkWorkspacePatch({ profile: { coursework: { dualEnrollment: foothill } } }, 'tool');
  assert.equal(checked.ok, true);
  const next = applyWorkspacePatch(ws, checked.value);
  assert.equal(next.profile.coursework.dualEnrollment.length, 4);
  assert.deepEqual(next.profile.coursework.aps, ['AP Biology']);
});

test('a course without a name or college is rejected', () => {
  const checked = checkWorkspacePatch({ profile: { coursework: { dualEnrollment: [{ course: 'MATH 1A', college: '' }] } } }, 'tool');
  assert.equal(checked.ok, false);
  assert.match(checked.error, /college/i);
});

test('set_coursework saves dual-enrollment courses from the copilot', async () => {
  let ws = emptyWorkspace();
  const mutate = async (fn) => (ws = fn(ws));
  const reply = await runProfileTool('set_coursework', { dualEnrollment: foothill.slice(0, 2) }, mutate);
  assert.match(reply, /Updated coursework/);
  assert.equal(ws.profile.coursework.dualEnrollment[1].grade, 'B+');
});

test('the copilot snapshot shows dual enrollment', () => {
  const ws = emptyWorkspace();
  ws.profile.coursework = { ...ws.profile.coursework, dualEnrollment: foothill };
  assert.match(snapshot(ws), /Dual enrollment: 4 college courses/);
});

test('the copilot snapshot says so when there are no college courses', () => {
  assert.match(snapshot(emptyWorkspace()), /Dual enrollment: none saved/);
});

test('suggest_majors counts dual-enrollment courses as readiness', () => {
  const ws = emptyWorkspace();
  ws.profile.intended = 'Undecided';
  ws.profile.coursework = { ...ws.profile.coursework, dualEnrollment: [foothill[1]] };
  const out = suggestMajors(ws, { interests: ['build'] }, 20);
  const cs = out.find((m) => /computer/i.test(m.label));
  assert.ok(cs, 'computer science suggested');
  assert.notEqual(cs.readiness, 'none');
  assert.ok(cs.evidence.some((e) => /CS 1A/.test(e)), 'names the college course');
});

test('chance estimates see every course: high school lists and college courses', () => {
  const { snapshot } = require('../lib/hub-context.ts');
  const ws = emptyWorkspace();
  const full = { ...ws, profile: { ...ws.profile, coursework: { aps: ['AP Research'], honors: ['Intro to Proofs Honors'], senior: ['AP English Literature'], dualEnrollment: foothill } } };
  const text = snapshot(full);
  for (const course of ['AP Research', 'Intro to Proofs Honors', 'AP English Literature', 'MATH 1A Calculus']) assert.ok(text.includes(course), course);
});
