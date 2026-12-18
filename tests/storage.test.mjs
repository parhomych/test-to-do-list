import assert from 'node:assert/strict';
import test from 'node:test';

import * as storageModule from '../src/storage.mjs';

const { normalizeTaskArray, STORAGE_KEY } = storageModule;

test('storage module exposes only legacy normalization and key', () => {
  assert.equal('loadTasks' in storageModule, false);
  assert.equal('saveTasks' in storageModule, false);
  assert.equal(STORAGE_KEY, 'todo-list:v1');
});

test('legacy storage module is normalization-only', () => {
  assert.equal('STORAGE_KEY' in storageModule, true);
  assert.equal(typeof normalizeTaskArray, 'function');
});

test('normalizeTaskArray accepts validated legacy tasks and rejects malformed arrays', () => {
  const valid = [{ id: 'a', text: 'Task', completed: true }];
  assert.deepEqual(normalizeTaskArray(valid), valid);
  for (const tasks of [
    [],
    null,
    [{ id: 'a', text: 'Task', completed: false }, { id: 'a', text: 'Other', completed: false }],
    [{ id: 'a', text: 'Task', completed: 0 }],
    [{ id: 'a', text: '  ', completed: false }],
    [{ id: 'a', text: ' Task ', completed: false }],
    [{ id: 'a', text: '😀'.repeat(201), completed: false }],
  ]) assert.throws(() => normalizeTaskArray(tasks));
});

test('normalizeTaskArray preserves missing and valid timestamps but rejects malformed present timestamps', () => {
  assert.deepEqual(normalizeTaskArray([{ id: 'old', text: 'Old', completed: false }]), [
    { id: 'old', text: 'Old', completed: false },
  ]);
  assert.deepEqual(normalizeTaskArray([{ id: 'new', text: 'New', completed: false, createdAt: 42 }]), [
    { id: 'new', text: 'New', completed: false, createdAt: 42 },
  ]);
  for (const createdAt of [NaN, Infinity, '42', null]) {
    assert.throws(() => normalizeTaskArray([{ id: 'bad', text: 'Bad', completed: false, createdAt }]));
  }
});
