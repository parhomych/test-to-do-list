import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeDayRecord } from '../src/day-storage.mjs';

test('normalizes a canonical day record and its ordered task fields', () => {
  assert.deepEqual(normalizeDayRecord({
    date: '2024-02-29',
    tasks: [{ id: 'a', text: 'Task', completed: false }],
  }), { date: '2024-02-29', tasks: [{ id: 'a', text: 'Task', completed: false }] });
});

test('rejects invalid day keys and malformed day task records', () => {
  for (const record of [
    { date: '2024-02-30', tasks: [] },
    { date: '2024-2-03', tasks: [] },
    { date: '2024-02-03', tasks: null },
    { date: '2024-02-03', tasks: [{ id: '', text: 'Task', completed: false }] },
    { date: '2024-02-03', tasks: [{ id: 'a', text: ' ', completed: false }] },
    { date: '2024-02-03', tasks: [{ id: 'a', text: 'x'.repeat(201), completed: false }] },
    { date: '2024-02-03', tasks: [{ id: 'a', text: 'Task', completed: 'false' }] },
    { date: '2024-02-03', tasks: [
      { id: 'a', text: 'One', completed: false },
      { id: 'a', text: 'Two', completed: true },
    ] },
  ]) assert.throws(() => normalizeDayRecord(record));
});
