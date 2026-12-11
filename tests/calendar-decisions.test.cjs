const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (mod, file) => mod._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021, esModuleInterop: true } }).outputText, file);
const { exportCalendar } = require('../lib/export.ts');
const { zonedToUtcStamp, makeRelease } = require('../lib/decision-release.ts');
const { calendarPrefsOf, CalendarPrefsEdit } = require('../lib/calendar-prefs.ts');
const { editApp, withDecisionRelease, decisionDateOf, withResult } = require('../lib/tracker.ts');

const app = (over) => ({ id: over.name, name: over.name, portalName: '', portalUrl: '', platform: '', status: 'submitted', round: 'RD', deadline: '', decisionDate: '', notes: '', lastChecked: null, createdAt: 1, updatedAt: 1, ...over });
const ws = (apps, calendarPrefs) => ({ draftStorageKey: 'cal-dec', profile: { gradYear: 2027 }, criticalDates: [{ date: '2027-01-15', label: 'FAFSA check' }], colleges: [], scholarships: [], recommendations: [], tracker: { apps, autocheck: true, emails: true, flags: [] }, ...(calendarPrefs ? { calendarPrefs } : {}) });
const unfold = (t) => t.replace(/\r\n /g, '');
const eventOf = (text, summary) => unfold(text).split('BEGIN:VEVENT').find((e) => e.includes(`SUMMARY:${summary}`)) || '';

test('a zoned time converts to UTC across standard and daylight time', () => {
  assert.equal(zonedToUtcStamp('2026-12-15', '19:00', 'America/New_York'), '20261216T000000Z');
  assert.equal(zonedToUtcStamp('2027-03-26', '19:00', 'America/New_York'), '20270326T230000Z');
  assert.equal(zonedToUtcStamp('2027-03-26', '17:00', 'America/Los_Angeles'), '20270327T000000Z');
});

test('a release needs a valid zone with a time and an https source', () => {
  assert.throws(() => makeRelease({ date: '2027-03-26', time: '19:00' }), /time zone/);
  assert.throws(() => makeRelease({ date: '2027-03-26', time: '19:00', tz: 'Mars/Base' }), /Unknown time zone/);
  assert.throws(() => makeRelease({ date: '2027-03-26', time: '25:00', tz: 'America/New_York' }), /HH:MM/);
  assert.throws(() => makeRelease({ date: '2027-03-26', source: 'http://x.edu' }), /https/);
  assert.deepEqual(makeRelease({ date: '2027-03-26' }, 5), { date: '2027-03-26', at: 5 });
});

test('a timed decision is a 15-minute free block with the portal as location and the Forge page as description', () => {
  const a = withDecisionRelease(app({ name: 'Timed U', slug: 'timed-u', portalUrl: 'https://apply.timed.edu/portal' }), { date: '2027-03-26', time: '19:00', tz: 'America/New_York' }, 1);
  const text = exportCalendar(ws([a]), '2026-11-01', { origin: 'https://forge.example' }).text;
  const ev = eventOf(text, 'Timed U — decision');
  assert.match(ev, /DTSTART:20270326T230000Z\r\nDURATION:PT15M\r\nTRANSP:TRANSPARENT/);
  assert.match(ev, /LOCATION:https:\/\/apply\.timed\.edu\/portal/);
  assert.match(ev, /DESCRIPTION:Your Timed U page on Forge: https:\/\/forge\.example\/#shortlist\/timed-u/);
  assert.match(ev, /URL:https:\/\/forge\.example\/#shortlist\/timed-u/);
  assert.match(ev, /TRIGGER:-PT0M/);
});

test('a decision without a time is an all-day free event, and its UID survives a date change', () => {
  const a = app({ name: 'Day U', decisionDate: '2027-03-20', portalUrl: 'javascript:alert(1)' });
  const first = eventOf(exportCalendar(ws([a]), '2026-11-01').text, 'Day U — decision');
  assert.match(first, /DTSTART;VALUE=DATE:20270320\r\nDTEND;VALUE=DATE:20270321\r\nTRANSP:TRANSPARENT/);
  assert.doesNotMatch(first, /LOCATION/);
  const moved = eventOf(exportCalendar(ws([{ ...a, decisionDate: '2027-03-22' }]), '2026-11-01').text, 'Day U — decision');
  assert.equal(first.match(/UID:.*/)[0], moved.match(/UID:.*/)[0]);
});

test('a time stays with its date: a new decision date drops it', () => {
  const a = withDecisionRelease(app({ name: 'Move U' }), { date: '2027-03-26', time: '19:00', tz: 'America/New_York' }, 1);
  assert.equal(decisionDateOf(a, '2026-11-01').time, '19:00');
  const edited = editApp(a, { decisionDate: '2027-03-28' }, 2);
  assert.equal(decisionDateOf(edited, '2026-11-01').time, undefined);
  const timed = editApp(edited, { decisionTime: '17:00', decisionTz: 'America/Los_Angeles' }, 3);
  assert.deepEqual([decisionDateOf(timed, '2026-11-01').time, decisionDateOf(timed, '2026-11-01').tz], ['17:00', 'America/Los_Angeles']);
  assert.equal(decisionDateOf(editApp(timed, { decisionTime: '' }, 4), '2026-11-01').time, undefined);
  // A portal posting a different date replaces the student's date, and the old time goes with it.
  const checked = withResult(timed, { checkedAt: 10, ok: true, error: '', statusText: '', checklist: [], update: '', decisionDate: '2027-03-30' });
  assert.equal(decisionDateOf(checked, '2026-11-01').date, '2027-03-30');
  assert.equal(decisionDateOf(checked, '2026-11-01').time, undefined);
});

test('projected decisions say so', () => {
  const a = withDecisionRelease(app({ name: 'Proj U' }), { date: '2027-03-26', projected: true }, 1);
  assert.match(unfold(exportCalendar(ws([a]), '2026-11-01').text), /SUMMARY:Proj U — decision \(projected\)/);
});

test('prefs choose what goes on the calendar and how titles and reminders read', () => {
  const a = withDecisionRelease(app({ name: 'Pref University', slug: 'pref', status: 'in_progress', deadline: '2027-01-01' }), { date: '2027-03-26', time: '19:00', tz: 'America/New_York' }, 1);
  const w = ws([a], { include: { milestones: false }, titles: 'type-first', names: 'short', deadlineReminderDays: 7, decisionAlertMinutes: -1 });
  w.colleges = [{ slug: 'pref', name: 'Pref University', short: 'PrefU' }];
  const text = unfold(exportCalendar(w, '2026-11-01').text);
  assert.doesNotMatch(text, /FAFSA check/);
  assert.match(text, /SUMMARY:Decision: PrefU/);
  assert.match(text, /SUMMARY:Application due \(RD\): PrefU/);
  assert.match(text, /TRIGGER:-P7D/);
  assert.doesNotMatch(text, /TRIGGER:-PT/);
  const off = unfold(exportCalendar(ws([a], { include: { decisions: false }, deadlineReminderDays: 0 }), '2026-11-01').text);
  assert.doesNotMatch(off, /decision/);
  assert.doesNotMatch(off, /VALARM/);
});

test('stored prefs are validated, and bad stored values fall back to defaults', () => {
  assert.equal(CalendarPrefsEdit.safeParse({ titles: 'sideways' }).success, false);
  assert.equal(CalendarPrefsEdit.safeParse({ include: { nonsense: true } }).success, false);
  assert.equal(CalendarPrefsEdit.safeParse({ deadlineReminderDays: 3 }).success, true);
  assert.equal(calendarPrefsOf({ titles: 'sideways' }).titles, 'school-first');
  assert.equal(calendarPrefsOf(undefined).include.decisions, true);
});

test('a deferred application waits on its Regular Decision date, not the early date that passed', () => {
  const early = withDecisionRelease(app({ name: 'University of Georgia', collegeId: 'uga', round: 'EA' }), { date: '2026-12-11', time: '13:00', tz: 'America/Los_Angeles' });
  assert.equal(decisionDateOf(early, '2026-12-11').date, '2026-12-11');
  const deferred = { ...early, status: 'deferred' };
  const rd = decisionDateOf(deferred, '2026-12-11');
  assert.equal(rd.date, '2027-03-15'); // the catalog's RD date, moved to this cycle
  assert.equal(rd.estimated, true);
  // Once its Regular Decision release is saved, that is the date.
  const saved = withDecisionRelease(deferred, { date: '2027-03-20', time: '16:00', tz: 'America/New_York' });
  assert.equal(decisionDateOf(saved, '2026-12-11').date, '2027-03-20');
  assert.equal(decisionDateOf(saved, '2026-12-11').time, '16:00');
});
