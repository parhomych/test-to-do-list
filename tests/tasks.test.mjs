import assert from 'node:assert/strict';
import test from 'node:test';

import * as tasksModule from '../src/tasks.mjs';

const { countRemaining, createTask, MAX_TASK_LENGTH } = tasksModule;

test('task module exposes only helpers used by the current app', () => {
  assert.equal('toggleTask' in tasksModule, false);
  assert.equal('removeTask' in tasksModule, false);
});

test('createTask trims text and creates an incomplete task with its stable ID and timestamp', () => {
  assert.deepEqual(createTask('  Позвонить врачу  ', 'task-1', 123), {
    id: 'task-1',
    text: 'Позвонить врачу',
    completed: false,
    createdAt: 123,
  });
});

test('createTask supplies a finite timestamp by default', () => {
  assert.equal(Number.isFinite(createTask('Task', 'task-1').createdAt), true);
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
