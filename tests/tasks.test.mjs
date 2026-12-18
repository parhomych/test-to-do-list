import assert from 'node:assert/strict';
import test from 'node:test';

import {
  countRemaining,
  createTask,
  MAX_TASK_LENGTH,
  removeTask,
  toggleTask,
} from '../src/tasks.mjs';

test('createTask trims text and creates an incomplete task with its stable ID', () => {
  assert.deepEqual(createTask('  Позвонить врачу  ', 'task-1'), {
    id: 'task-1',
    text: 'Позвонить врачу',
    completed: false,
  });
});

test('createTask rejects blank and whitespace-only text', () => {
  assert.throws(() => createTask('', 'task-1'), TypeError);
  assert.throws(() => createTask(' \t\n ', 'task-1'), TypeError);
});

test('createTask accepts 200 Unicode code points and rejects 201', () => {
  assert.equal(Array.from('🟢'.repeat(MAX_TASK_LENGTH)).length, 200);
  assert.equal(createTask('🟢'.repeat(MAX_TASK_LENGTH), 'task-1').text, '🟢'.repeat(200));
  assert.throws(() => createTask('🟢'.repeat(201), 'task-1'), TypeError);
});

test('createTask rejects an empty stable ID', () => {
  assert.throws(() => createTask('Valid task', ''), TypeError);
});

test('countRemaining counts only incomplete tasks', () => {
  assert.equal(
    countRemaining([
      { id: 'a', text: 'One', completed: false },
      { id: 'b', text: 'Two', completed: true },
      { id: 'c', text: 'Three', completed: false },
    ]),
    2,
  );
});

test('toggleTask changes only the matching task and preserves order', () => {
  const first = { id: 'a', text: 'First', completed: false };
  const second = { id: 'b', text: 'Second', completed: false };
  const original = [first, second];

  const toggled = toggleTask(original, 'a');

  assert.deepEqual(toggled, [
    { id: 'a', text: 'First', completed: true },
    second,
  ]);
  assert.notEqual(toggled, original);
  assert.equal(first.completed, false);
  assert.equal(toggled[1], second);
});

test('toggleTask reverses completion and leaves unknown IDs unchanged', () => {
  const complete = { id: 'a', text: 'First', completed: true };
  const original = [complete];

  assert.deepEqual(toggleTask(original, 'a'), [
    { id: 'a', text: 'First', completed: false },
  ]);
  assert.deepEqual(toggleTask(original, 'missing'), original);
});

test('removeTask removes only the matching ID without mutating remaining tasks', () => {
  const first = { id: 'a', text: 'First', completed: true };
  const second = { id: 'b', text: 'Second', completed: false };
  const third = { id: 'c', text: 'Third', completed: true };
  const original = [first, second, third];

  const removed = removeTask(original, 'b');

  assert.deepEqual(removed, [first, third]);
  assert.notEqual(removed, original);
  assert.equal(removed[0], first);
  assert.equal(removed[1], third);
  assert.deepEqual(removeTask(original, 'missing'), original);
});
