import assert from 'node:assert/strict';
import test from 'node:test';

import { loadTasks, normalizeTaskArray, saveTasks, STORAGE_KEY } from '../src/storage.mjs';

function createMemoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem(key) {
      return values.has(key) ? values.get(key) : null;
    },
    setItem(key, value) {
      values.set(key, String(value));
    },
    values,
  };
}

test('loadTasks treats a missing key as an empty list without warning', () => {
  const storage = createMemoryStorage();

  assert.deepEqual(loadTasks(() => storage), { tasks: [], warning: null });
});

test('saveTasks and loadTasks roundtrip the versioned envelope in task order', () => {
  const storage = createMemoryStorage();
  const tasks = [
    { id: 'task-1', text: 'Позвонить врачу', completed: false },
    { id: 'task-2', text: 'Купить хлеб', completed: true },
  ];

  assert.deepEqual(saveTasks(() => storage, tasks), { ok: true, warning: null });
  assert.deepEqual(JSON.parse(storage.values.get(STORAGE_KEY)), {
    version: 1,
    tasks,
  });
  assert.deepEqual(loadTasks(() => storage), { tasks, warning: null });
});

test('loadTasks reports malformed JSON as corrupt data', () => {
  const storage = createMemoryStorage({ [STORAGE_KEY]: '{' });

  assert.deepEqual(loadTasks(() => storage), {
    tasks: [],
    warning: 'corrupt-data',
  });
});

test('loadTasks rejects unsupported versions and malformed required fields', () => {
  const invalidEnvelopes = [
    { version: 2, tasks: [] },
    { version: 1, tasks: [{ id: 'a', text: 'Task', completed: 'false' }] },
    { version: 1, tasks: [{ id: '', text: 'Task', completed: false }] },
    { version: 1, tasks: [{ id: 'a', text: '  ', completed: false }] },
    { version: 1, tasks: [{ id: 'a', text: ' x '.trimEnd(), completed: false }] },
    { version: 1, tasks: [{ id: 'a', text: 'x'.repeat(201), completed: false }] },
  ];

  for (const envelope of invalidEnvelopes) {
    const storage = createMemoryStorage({ [STORAGE_KEY]: JSON.stringify(envelope) });
    assert.deepEqual(loadTasks(() => storage), {
      tasks: [],
      warning: 'corrupt-data',
    });
  }
});

test('loadTasks rejects duplicate IDs and ignores extra fields on valid tasks', () => {
  const duplicateStorage = createMemoryStorage({
    [STORAGE_KEY]: JSON.stringify({
      version: 1,
      tasks: [
        { id: 'same', text: 'First', completed: false },
        { id: 'same', text: 'Second', completed: false },
      ],
    }),
  });
  assert.equal(loadTasks(() => duplicateStorage).warning, 'corrupt-data');

  const extraFieldStorage = createMemoryStorage({
    [STORAGE_KEY]: JSON.stringify({
      version: 1,
      tasks: [{ id: 'a', text: 'Task', completed: false, ignored: true }],
    }),
  });
  assert.deepEqual(loadTasks(() => extraFieldStorage), {
    tasks: [{ id: 'a', text: 'Task', completed: false }],
    warning: null,
  });
});

test('loadTasks contains storage getter and read failures', () => {
  assert.deepEqual(loadTasks(() => {
    throw new Error('blocked getter');
  }), { tasks: [], warning: 'storage-unavailable' });

  assert.deepEqual(loadTasks(() => ({
    getItem() {
      throw new Error('blocked read');
    },
  })), { tasks: [], warning: 'storage-unavailable' });
});

test('saveTasks contains storage getter and write failures without changing tasks', () => {
  const tasks = [{ id: 'a', text: 'Task', completed: false }];
  const before = structuredClone(tasks);

  assert.deepEqual(saveTasks(() => {
    throw new Error('blocked getter');
  }, tasks), { ok: false, warning: 'storage-unavailable' });

  assert.deepEqual(saveTasks(() => {
    throw new TypeError('blocked getter');
  }, tasks), { ok: false, warning: 'storage-unavailable' });

  assert.deepEqual(saveTasks(() => ({
    setItem() {
      throw new Error('blocked write');
    },
  }), tasks), { ok: false, warning: 'storage-unavailable' });
  assert.deepEqual(tasks, before);
});

test('saveTasks rejects invalid task records before writing them', () => {
  const storage = createMemoryStorage();

  assert.deepEqual(
    saveTasks(() => storage, [{ id: 'a', text: '  ', completed: false }]),
    { ok: false, warning: 'corrupt-data' },
  );
  assert.equal(storage.values.has(STORAGE_KEY), false);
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
