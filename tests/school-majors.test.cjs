const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (mod, file) => mod._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021, esModuleInterop: true, resolveJsonModule: true } }).outputText, file);
const { setSchoolMajors } = require('../lib/school-majors.ts');

const ws = (over = {}) => ({
  colleges: [{ slug: 'nyu', name: 'New York University', short: 'NYU' }, { slug: 'emory', name: 'Emory University', major: 'Film' }],
  tracker: { apps: [{ id: 'a1', name: 'New York University', slug: 'nyu' }] },
  ...over,
});

test('saves majors by name, short name or slug, and clears with an empty major', () => {
  const input = ws();
  const r = setSchoolMajors(input, [{ school: 'NYU', major: ' Journalism (CAS) ' }, { school: 'emory', major: '' }]);
  assert.deepEqual(r.ws.colleges.map((c) => c.major), ['Journalism (CAS)', undefined]);
  assert.deepEqual(r.saved.map((x) => x.school), ['New York University', 'Emory University']);
  assert.equal(input.colleges[1].major, 'Film', 'the input is not changed');
});

test('reports schools that are not on the shortlist instead of adding them', () => {
  const r = setSchoolMajors(ws(), [{ school: 'Yale University', major: 'English' }]);
  assert.deepEqual(r.notFound, ['Yale University']);
  assert.equal(r.ws.colleges.length, 2);
});

test('finishing setup gives schools without a major the intended major, keeping school-specific ones', () => {
  const { fillMissingMajors } = require('../lib/school-majors.ts');
  const w = { ...ws(), profile: { intended: 'Journalism' } };
  assert.deepEqual(fillMissingMajors(w).colleges.map((c) => c.major), ['Journalism', 'Film']);
  const undecided = { ...ws(), profile: { intended: 'Undecided' } };
  assert.equal(fillMissingMajors(undecided), undecided);
});
