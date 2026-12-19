const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (mod, file) => mod._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021, esModuleInterop: true, resolveJsonModule: true } }).outputText, file);
const { emptyWorkspace } = require('../lib/store.ts');
const { gradePoints, transcriptGpa, transcriptGpaByYear, transcriptLine, TRANSCRIPT_RULES } = require('../lib/hs-transcript.ts');
const { checkWorkspacePatch, applyWorkspacePatch } = require('../lib/workspace-patch.ts');
const { runProfileTool } = require('../lib/hub-profile-tools.ts');
const { snapshot } = require('../lib/hub-context.ts');
const { studentAcademics } = require('../lib/college-recommendations.ts');
const { profileFingerprint } = require('../lib/admission-odds.ts');
const { suggestMajors } = require('../lib/major-finder.ts');

// Synthetic student.
const classes = [
  { course: 'Algebra 2 Honors', year: '9', level: 'honors', grade: 'B+' },
  { course: 'English 9', year: '9', grade: 'A' },
  { course: 'AP Computer Science A', year: '10', level: 'ap', grade: 'A' },
  { course: 'Chemistry', year: '10', grade: 'B' },
  { course: 'AP Calculus BC', year: '11', level: 'ap', term: 'Fall', grade: 'A-' },
  { course: 'PE', year: '11', grade: 'P' },
  { course: 'AP Physics C', year: '12', level: 'ap' },
];

test('gradePoints reads letters and 100-point grades, and skips pass and in-progress', () => {
  assert.equal(gradePoints('A+'), 4);
  assert.equal(gradePoints('b-'), 2.7);
  assert.equal(gradePoints('94'), 4);
  assert.equal(gradePoints('88'), 3.3);
  assert.equal(gradePoints('P'), null);
  assert.equal(gradePoints(undefined), null);
  assert.equal(gradePoints('105'), null);
});

test('transcriptGpa averages graded classes, overall and by year', () => {
  assert.equal(transcriptGpa(classes), '3.60');
  assert.deepEqual(transcriptGpaByYear(classes), { 9: '3.65', 10: '3.50', 11: '3.70' });
  assert.equal(transcriptGpa([]), null);
});

test('transcriptLine names rigor counts, the GPA and each class', () => {
  const line = transcriptLine(classes);
  assert.match(line, /7 classes/);
  assert.match(line, /1 honors, 3 AP/);
  assert.match(line, /unweighted GPA from these grades 3\.60/);
  assert.match(line, /AP Calculus BC \(AP, Fall, A-\)/);
  assert.match(line, /AP Physics C \(AP, in progress\)/);
  assert.equal(transcriptLine([]), '');
  assert.match(TRANSCRIPT_RULES, /set_coursework transcript/);
});

test('a new workspace has an empty transcript', () => {
  assert.deepEqual(emptyWorkspace().profile.coursework.transcript, []);
});

test('the transcript saves through the workspace patch and rejects a class with no year', () => {
  const checked = checkWorkspacePatch({ profile: { coursework: { transcript: classes } } }, 'tool');
  assert.ok(checked.ok, checked.error);
  const next = applyWorkspacePatch(emptyWorkspace(), checked.value);
  assert.equal(next.profile.coursework.transcript.length, 7);
  assert.equal(next.profile.coursework.transcript[6].grade, undefined);
  const bad = checkWorkspacePatch({ profile: { coursework: { transcript: [{ course: 'Biology', year: '8' }] } } }, 'tool');
  assert.equal(bad.ok, false);
  assert.match(bad.error, /9 to 12/);
  const ordinal = checkWorkspacePatch({ profile: { coursework: { transcript: [{ course: 'Biology', year: '10th' }] } } }, 'tool');
  assert.ok(ordinal.ok);
  assert.equal(ordinal.value.profile.coursework.transcript[0].year, '10');
});

test('set_coursework saves the transcript from the copilot and keeps other lists', async () => {
  let ws = emptyWorkspace();
  ws.profile.coursework = { ...ws.profile.coursework, aps: ['AP Calculus BC'] };
  const mutate = async (fn) => (ws = fn(ws));
  const reply = await runProfileTool('set_coursework', { transcript: classes.slice(0, 3) }, mutate);
  assert.match(reply, /Updated coursework/);
  assert.equal(ws.profile.coursework.transcript[2].course, 'AP Computer Science A');
  assert.deepEqual(ws.profile.coursework.aps, ['AP Calculus BC']);
});

test('the copilot snapshot shows the transcript', () => {
  const ws = emptyWorkspace();
  assert.match(snapshot(ws), /Transcript: none saved/);
  ws.profile.coursework = { ...ws.profile.coursework, transcript: classes };
  const text = snapshot(ws);
  assert.match(text, /Transcript: 7 classes/);
  assert.ok(text.includes('AP Calculus BC'));
});

test('estimates use the transcript GPA only when no unweighted GPA is saved', () => {
  const ws = emptyWorkspace();
  ws.profile.coursework = { ...ws.profile.coursework, transcript: classes };
  const fallback = studentAcademics(ws);
  assert.equal(fallback.gpa, 3.6);
  assert.ok(fallback.cautions.some((c) => /transcript/.test(c)));
  ws.applicant = { ...ws.applicant, gpaUnweighted: '3.9' };
  const saved = studentAcademics(ws);
  assert.equal(saved.gpa, 3.9);
  assert.ok(!saved.cautions.some((c) => /transcript/.test(c)));
});

test('a changed transcript grade marks estimates stale; no transcript keeps the old hash', () => {
  const ws = emptyWorkspace();
  const before = profileFingerprint(ws);
  const withClasses = { ...ws, profile: { ...ws.profile, coursework: { ...ws.profile.coursework, transcript: classes } } };
  assert.notEqual(profileFingerprint(withClasses), before);
  const regraded = { ...withClasses, profile: { ...withClasses.profile, coursework: { ...withClasses.profile.coursework, transcript: classes.map((c, i) => (i === 0 ? { ...c, grade: 'C' } : c)) } } };
  assert.notEqual(profileFingerprint(regraded), profileFingerprint(withClasses));
});

test('the hub fingerprint matches the server fingerprint for transcript and college courses', () => {
  const src = fs.readFileSync(require.resolve('../public/hub/Shortlist.jsx'), 'utf8');
  const out = ts.transpileModule(src.slice(src.indexOf('/** College GPA as'), src.indexOf('/** True when an estimate')), { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText;
  const hubFingerprint = new Function(`${out}; return profileFingerprint;`)();
  const ws = emptyWorkspace();
  ws.applicant = { ...ws.applicant, gpaUnweighted: '3.8', sat: '1500' };
  ws.profile.coursework = {
    ...ws.profile.coursework,
    transcript: classes,
    gpaMethod: 'letter_only',
    dualEnrollment: [{ course: 'MATH 1A', college: 'Foothill College', grade: 'A', units: '5' }],
  };
  assert.equal(hubFingerprint(ws), profileFingerprint(ws));
});

test('suggest_majors counts strong transcript classes as readiness', () => {
  const ws = emptyWorkspace();
  ws.profile.intended = 'Undecided';
  ws.profile.coursework = { ...ws.profile.coursework, transcript: [classes[2]] };
  const cs = suggestMajors(ws, { interests: ['build'] }, 20).find((m) => /computer/i.test(m.label));
  assert.ok(cs, 'computer science suggested');
  assert.notEqual(cs.readiness, 'none');
  assert.ok(cs.evidence.some((e) => /AP Computer Science A/.test(e)));
});

test('a single-digit or zero grade counts on the 100-point scale', () => {
  assert.equal(gradePoints('0'), 0);
  assert.equal(transcriptGpa([{ course: 'A', year: '9', grade: '95' }, { course: 'B', year: '9', grade: '0' }]), '2.00');
});

test('changing a class level marks estimates stale even when the grade stays', () => {
  const ws = emptyWorkspace();
  const at = (level) => ({ ...ws, profile: { ...ws.profile, coursework: { ...ws.profile.coursework, transcript: [{ course: 'Chemistry', year: '11', grade: 'A', ...(level ? { level } : {}) }] } } });
  assert.notEqual(profileFingerprint(at('ap')), profileFingerprint(at()));
});

test('failing semesters of an AP class are not strong preparation, and a listed AP is not counted twice', () => {
  const ws = emptyWorkspace();
  ws.profile.intended = 'Undecided';
  ws.profile.coursework = {
    ...ws.profile.coursework,
    aps: ['AP Computer Science A'],
    transcript: [
      { course: 'AP Computer Science A', year: '11', level: 'ap', term: 'Fall', grade: 'F' },
      { course: 'AP Computer Science A', year: '11', level: 'ap', term: 'Spring', grade: 'D' },
    ],
  };
  const cs = suggestMajors(ws, { interests: ['build'] }, 20).find((m) => /computer/i.test(m.label));
  assert.notEqual(cs && cs.readiness, 'strong');
});

test('a graded transcript completes the school section without an upload', () => {
  const { missingFields } = require('../lib/interview-checklist.ts');
  const ws = emptyWorkspace();
  ws.profile.coursework = { ...ws.profile.coursework, transcript: classes };
  assert.ok(!missingFields(ws, 'school').some((m) => /unweighted GPA or a transcript/.test(m)));
  assert.ok(missingFields(emptyWorkspace(), 'school').some((m) => /unweighted GPA or a transcript/.test(m)));
});

test('letter_only counts whole letters, as schools that ignore plus and minus do', () => {
  assert.equal(gradePoints('A-', 'letter_only'), 4);
  assert.equal(gradePoints('C-', 'letter_only'), 2);
  assert.equal(gradePoints('B+', 'letter_only'), 3);
  assert.equal(gradePoints('91', 'letter_only'), 4);
  assert.equal(gradePoints('P', 'letter_only'), null);
  const grades = [{ course: 'X', year: '9', grade: 'A-' }, { course: 'Y', year: '9', grade: 'B+' }, { course: 'Z', year: '10', grade: 'P' }];
  assert.equal(transcriptGpa(grades), '3.50');
  assert.equal(transcriptGpa(grades, 'letter_only'), '3.50');
  assert.equal(transcriptGpa([{ course: 'X', year: '9', grade: 'A-' }], 'letter_only'), '4.00');
  assert.match(transcriptLine(grades, 'letter_only'), /whole letters/);
});

test('the copilot sets the method, and estimates and the snapshot follow it', async () => {
  let ws = emptyWorkspace();
  ws.profile.coursework = { ...ws.profile.coursework, transcript: [{ course: 'AP Lit', year: '12', level: 'ap', grade: 'A-' }] };
  const before = profileFingerprint(ws);
  assert.equal(studentAcademics(ws).gpa, 3.7);
  const mutate = async (fn) => (ws = fn(ws));
  await runProfileTool('set_coursework', { gpaMethod: 'letter_only' }, mutate);
  assert.equal(ws.profile.coursework.gpaMethod, 'letter_only');
  assert.equal(ws.profile.coursework.transcript.length, 1, 'keeps the classes');
  assert.equal(studentAcademics(ws).gpa, 4);
  assert.match(snapshot(ws), /unweighted GPA from these grades 4\.00 \(whole letters/);
  assert.notEqual(profileFingerprint(ws), before);
  const bad = checkWorkspacePatch({ profile: { coursework: { gpaMethod: 'school' } } }, 'tool');
  assert.equal(bad.ok, false);
});

test('plus_minus keeps the hash of transcripts saved before the method existed', () => {
  const ws = emptyWorkspace();
  ws.profile.coursework = { ...ws.profile.coursework, transcript: classes };
  const before = profileFingerprint(ws);
  ws.profile.coursework = { ...ws.profile.coursework, gpaMethod: 'plus_minus' };
  assert.equal(profileFingerprint(ws), before);
});

test('set_coursework rejects an unknown GPA method instead of ignoring it', async () => {
  let ws = emptyWorkspace();
  const mutate = async (fn) => (ws = fn(ws));
  const reply = await runProfileTool('set_coursework', { gpaMethod: 'weighted' }, mutate);
  assert.doesNotMatch(reply, /Updated coursework/);
  assert.equal(ws.profile.coursework.gpaMethod, undefined);
});
