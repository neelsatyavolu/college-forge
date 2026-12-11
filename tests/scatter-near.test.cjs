const test = require('node:test');
const assert = require('node:assert/strict');
const { nearYou } = require('../public/hub/scatter-near.js');

test('near you counts applicants within 0.1 GPA and 50 SAT, and the rate uses final decisions only', () => {
  const me = { gpa: 3.9, sat: 1450 };
  const pts = [
    { gpa: 3.95, sat: 1480, result: 'Accepted' },
    { gpa: 3.8, sat: 1400, result: 'Denied' },
    { gpa: 4.0, sat: 1500, result: 'Waitlisted' },
    { gpa: 3.9, sat: 1450, result: 'Deferred' },
    { gpa: 3.7, sat: 1450, result: 'Accepted' },
    { gpa: 3.9, sat: 1520, result: 'Accepted' },
    { gpa: null, sat: 1450, result: 'Accepted' },
  ];
  assert.deepEqual(nearYou(pts, me), { near: 4, decided: 3, accepted: 1, percent: 33 });
  assert.deepEqual(nearYou([{ gpa: 3.9, sat: 1450, result: 'Deferred' }], me), { near: 1, decided: 0, accepted: 0, percent: null });
  assert.equal(nearYou(pts, null), null);
});
