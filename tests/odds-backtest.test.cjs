const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const ts = require('typescript');
require.extensions['.ts'] = (mod, file) => mod._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021, esModuleInterop: true, resolveJsonModule: true } }).outputText, file);
const { backtest, formatReport, MODELS } = require('../lib/odds-backtest.ts');

// Synthetic applicants only: a real school's published numbers, invented outcomes.
function doc(colleges) {
  return { version: 1, importedAt: 0, classOfYears: null, student: null, colleges };
}
function college(slug, name, points) {
  return { slug, name, maiaTitle: null, fetchedAt: 0, n: points.length, counts: {}, averages: { gpa: null, sat: null }, points };
}
/** Applicants from SAT 1300 to 1600; those at 1540 and up are admitted. */
function strongWin() {
  const points = [];
  for (let sat = 1300; sat <= 1600; sat += 10) {
    for (const gpa of [3.8, 3.9, 4.0]) points.push({ sat, gpa, result: sat >= 1540 ? 'Accepted' : 'Denied', round: 'RD' });
  }
  return points;
}

test('a model that uses the applicant\'s numbers beats the bare published rate when numbers decide', () => {
  const r = backtest(doc({ 'tufts-university': college('tufts-university', 'Tufts University', strongWin()) }));
  assert.equal(r.schools, 1);
  assert.equal(r.applicants, 93);
  const by = Object.fromEntries(r.scores.map((s) => [s.model, s]));
  assert.deepEqual(r.scores.map((s) => s.model), [...MODELS]);
  assert.ok(by.position.brier < by.published.brier, 'position beats published');
  assert.ok(by.position.brier < by.old.brier, 'position beats the old model');
  assert.ok(by['position + school'].brier < by.position.brier, 'classmates near you add information');
  assert.equal(by.published.actual, (100 * 21) / 93);
});

test('deferrals, missing scores and schools without a published rate are left out', () => {
  const points = [
    { sat: 1500, gpa: 3.9, result: 'Accepted', round: 'EA' },
    { sat: 1500, gpa: 3.9, result: 'Deferred', round: 'EA' },
    { sat: null, gpa: 3.9, result: 'Accepted', round: 'RD' },
    { sat: 1450, gpa: 3.7, result: 'Waitlisted', round: 'RD' },
  ];
  const r = backtest(doc({
    'tufts-university': college('tufts-university', 'Tufts University', points),
    'nowhere-college': college('nowhere-college', 'Nowhere College', points),
  }));
  assert.equal(r.applicants, 2, 'accepted and waitlisted (not admitted) count; the deferral and the missing SAT do not');
  assert.equal(r.skipped, 1);
});

test('an applicant never predicts themselves', () => {
  const r = backtest(doc({ 'tufts-university': college('tufts-university', 'Tufts University', [{ sat: 1500, gpa: 3.9, result: 'Accepted', round: 'RD' }]) }));
  const by = Object.fromEntries(r.scores.map((s) => [s.model, s]));
  assert.equal(by['position + school'].predicted, by.position.predicted);
});

test('the report reads, and the script runs on a file', () => {
  const r = backtest(doc({ 'tufts-university': college('tufts-university', 'Tufts University', strongWin()) }));
  const text = formatReport(r);
  assert.match(text, /93 past applicants/);
  assert.match(text, /position \+ school/);
  assert.match(formatReport(backtest(doc({}))), /No usable applicants/);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'forge-backtest-'));
  try {
    const file = path.join(dir, 'scattergrams.json');
    fs.writeFileSync(file, JSON.stringify(doc({ 'tufts-university': college('tufts-university', 'Tufts University', strongWin()) })));
    const out = execFileSync(process.execPath, [path.join(__dirname, '../scripts/odds-backtest.cjs'), '--file', file], { encoding: 'utf8' });
    assert.match(out, /93 past applicants/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
