import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addDays,
  formatDateKey,
  formatDateLabel,
  getLocalDateKey,
  parseDateKey,
} from '../src/dates.mjs';

test('parses only canonical real Gregorian dates in supported years', () => {
  assert.deepEqual(parseDateKey('0001-01-01'), { year: 1, month: 1, day: 1 });
  assert.deepEqual(parseDateKey('9999-12-31'), { year: 9999, month: 12, day: 31 });
  for (const value of ['1-01-01', '2026-2-01', '0000-01-01', '10000-01-01', '2026-02-30', '1900-02-29', '', null]) {
    assert.throws(() => parseDateKey(value));
  }
});

test('formats valid dates and rejects impossible components', () => {
  assert.equal(formatDateKey(2024, 2, 29), '2024-02-29');
  assert.throws(() => formatDateKey(2023, 2, 29));
  assert.throws(() => formatDateKey(10000, 1, 1));
});

test('adds civil days across leap, month, year, and range boundaries', () => {
  assert.equal(addDays('2024-02-28', 1), '2024-02-29');
  assert.equal(addDays('2024-02-29', 1), '2024-03-01');
  assert.equal(addDays('2023-02-28', 1), '2023-03-01');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2027-01-01', -1), '2026-12-31');
  assert.throws(() => addDays('0001-01-01', -1));
  assert.throws(() => addDays('9999-12-31', 1));
});

test('uses local date components and a Russian full date label', () => {
  const date = new Date(2026, 11, 18, 23, 59);
  assert.equal(getLocalDateKey(date), '2026-12-18');
  assert.match(formatDateLabel('2026-12-18'), /18 декабря 2026 г\./);
});
