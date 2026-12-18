import assert from 'node:assert/strict';
import test from 'node:test';
import { changeDay, MIGRATION_KEY, openDayStore, normalizeDayRecord, readDay } from '../src/day-storage.mjs';

function createMemoryDatabase(initial = {}) {
  const records = new Map(Object.entries(initial));
  let writes = 0;
  let activeTx;
  const objectStore = {
    get(key) {
      const request = {};
      queueMicrotask(() => {
        if (activeTx?.aborted) return;
        request.result = records.get(key);
        request.onsuccess?.();
        queueMicrotask(() => activeTx?.oncomplete?.());
      });
      return request;
    },
    put(record) { if (!activeTx?.aborted) { writes += 1; records.set(record.date, structuredClone(record)); } },
    delete(key) { if (!activeTx?.aborted) { writes += 1; records.delete(key); } },
  };
  const db = {
    records,
    transaction() {
      const tx = {
        aborted: false,
        objectStore: () => objectStore,
        abort() {
          tx.aborted = true;
          queueMicrotask(() => tx.onabort?.());
        },
      };
      activeTx = tx;
      return tx;
    },
  };
  db.writes = () => writes;
  return db;
}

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

test('readDay returns an empty list for a missing day and corrupt-data for a malformed day', async () => {
  const db = createMemoryDatabase();
  assert.deepEqual(await readDay(db, '2026-12-18'), { tasks: [], warning: null });

  db.records.set('2026-12-18', { date: '2026-12-18', tasks: [{ id: 'bad', text: '', completed: false }] });
  assert.deepEqual(await readDay(db, '2026-12-18'), { tasks: [], warning: 'corrupt-data' });
});

test('changeDay atomically adds, toggles, reverses, and removes tasks', async () => {
  const db = createMemoryDatabase();

  assert.deepEqual(await changeDay(db, '2026-12-18', {
    type: 'add', task: { id: 'a', text: 'First', completed: false },
  }), { tasks: [{ id: 'a', text: 'First', completed: false }], warning: null });

  assert.deepEqual(await changeDay(db, '2026-12-18', {
    type: 'set-completed', id: 'a', completed: true,
  }), { tasks: [{ id: 'a', text: 'First', completed: true }], warning: null });

  assert.deepEqual(await changeDay(db, '2026-12-18', {
    type: 'set-completed', id: 'a', completed: false,
  }), { tasks: [{ id: 'a', text: 'First', completed: false }], warning: null });

  assert.deepEqual(await changeDay(db, '2026-12-18', {
    type: 'remove', id: 'a',
  }), { tasks: [], warning: null });
  assert.equal(db.records.has('2026-12-18'), false);
});

test('changeDay no-ops do not write duplicate IDs or unchanged completion', async () => {
  const db = createMemoryDatabase({
    '2026-12-18': { date: '2026-12-18', tasks: [{ id: 'a', text: 'First', completed: true }] },
  });

  assert.deepEqual(await changeDay(db, '2026-12-18', {
    type: 'add', task: { id: 'a', text: 'Duplicate', completed: false },
  }), { tasks: [{ id: 'a', text: 'First', completed: true }], warning: null });

  assert.deepEqual(await changeDay(db, '2026-12-18', {
    type: 'set-completed', id: 'a', completed: true,
  }), { tasks: [{ id: 'a', text: 'First', completed: true }], warning: null });

  assert.deepEqual(await changeDay(db, '2026-12-18', {
    type: 'remove', id: 'missing',
  }), { tasks: [{ id: 'a', text: 'First', completed: true }], warning: null });
});

test('changeDay renames while preserving metadata and no-ops unchanged or missing IDs', async () => {
  const db = createMemoryDatabase({
    '2026-12-18': { date: '2026-12-18', tasks: [{ id: 'a', text: 'First', completed: true, createdAt: 42 }] },
  });
  assert.deepEqual(await changeDay(db, '2026-12-18', { type: 'rename', id: 'a', text: ' Renamed ' }), {
    tasks: [{ id: 'a', text: 'Renamed', completed: true, createdAt: 42 }], warning: null,
  });
  assert.deepEqual(await changeDay(db, '2026-12-18', { type: 'rename', id: 'a', text: 'Renamed' }), {
    tasks: [{ id: 'a', text: 'Renamed', completed: true, createdAt: 42 }], warning: null,
  });
  assert.deepEqual(await changeDay(db, '2026-12-18', { type: 'rename', id: 'missing', text: 'Nope' }), {
    tasks: [{ id: 'a', text: 'Renamed', completed: true, createdAt: 42 }], warning: null,
  });
  assert.deepEqual(await changeDay(db, '2026-12-18', { type: 'rename', id: 'a', text: ' ' }), {
    tasks: null, warning: 'corrupt-data',
  });
});

test('changeDay clears completed tasks, preserves active order, and deletes empty days', async () => {
  const db = createMemoryDatabase({
    '2026-12-18': { date: '2026-12-18', tasks: [
      { id: 'a', text: 'Active 1', completed: false },
      { id: 'b', text: 'Done', completed: true },
      { id: 'c', text: 'Active 2', completed: false },
    ] },
    '2026-12-19': { date: '2026-12-19', tasks: [{ id: 'other', text: 'Other', completed: true }] },
  });
  assert.deepEqual(await changeDay(db, '2026-12-18', { type: 'clear-completed' }), {
    tasks: [
      { id: 'a', text: 'Active 1', completed: false },
      { id: 'c', text: 'Active 2', completed: false },
    ], warning: null,
  });
  assert.deepEqual(await changeDay(db, '2026-12-19', { type: 'clear-completed' }), { tasks: [], warning: null });
  assert.equal(db.records.has('2026-12-19'), false);
});

test('changeDay clear-completed preserves no-op semantics for active and missing days', async () => {
  const db = createMemoryDatabase({
    '2026-12-18': { date: '2026-12-18', tasks: [{ id: 'active', text: 'Active', completed: false }] },
  });
  assert.deepEqual(await changeDay(db, '2026-12-18', { type: 'clear-completed' }), {
    tasks: [{ id: 'active', text: 'Active', completed: false }], warning: null,
  });
  assert.deepEqual(await changeDay(db, '2026-12-19', { type: 'clear-completed' }), {
    tasks: [], warning: null,
  });
  assert.equal(db.records.has('2026-12-19'), false);
  assert.equal(db.writes(), 0);
});

test('openDayStore rechecks the day store before migration commit', async () => {
  const openingDate = '2026-12-18';
  const records = new Map();
  const meta = new Map();

  const db = {
    objectStoreNames: { contains: () => true },
    transaction(names) {
      const isReadWrite = Array.isArray(names);
      if (isReadWrite && records.size === 0) {
        records.set(openingDate, { date: openingDate, tasks: [{ id: 'other-tab', text: 'Another tab', completed: false }] });
      }
      const tx = {
        abort() { queueMicrotask(() => tx.onabort?.()); },
        objectStore(name) {
          if (name === 'meta') return {
            get() {
              const request = {};
              queueMicrotask(() => { request.result = meta.get(MIGRATION_KEY); request.onsuccess?.(); });
              return request;
            },
            put(record) { meta.set(record.key, record); },
          };
          return {
            count() {
              const request = {};
              queueMicrotask(() => {
                if (!isReadWrite) {
                  request.result = 0;
                } else {
                  request.result = records.size;
                }
                request.onsuccess?.();
              });
              return request;
            },
            put(record) { records.set(record.date, structuredClone(record)); },
          };
        },
      };
      if (isReadWrite) queueMicrotask(() => queueMicrotask(() => queueMicrotask(() => queueMicrotask(() => tx.oncomplete?.()))));
      else queueMicrotask(() => tx.oncomplete?.());
      return tx;
    },
  };

  const request = {};
  const factory = { open() { queueMicrotask(() => request.onsuccess?.()); return request; } };
  Object.defineProperty(request, 'result', { value: db });

  await openDayStore({
    getIndexedDB: () => factory,
    getLegacyStorage: () => ({ getItem: () => JSON.stringify({ version: 1, tasks: [{ id: 'legacy', text: 'Legacy', completed: false }] }) }),
    openedDate: openingDate,
  });

  assert.equal(records.get(openingDate).tasks[0].id, 'other-tab');
  assert.equal(meta.get(MIGRATION_KEY).source, 'existing');
});

test('changeDay never overwrites or deletes a corrupt day record', async () => {
  const db = createMemoryDatabase({
    '2026-12-18': { date: '2026-12-18', tasks: [{ id: 'bad', text: '', completed: false }] },
  });

  assert.deepEqual(await changeDay(db, '2026-12-18', {
    type: 'add', task: { id: 'a', text: 'New', completed: false },
  }), { tasks: null, warning: 'corrupt-data' });
  assert.equal(db.records.get('2026-12-18').tasks[0].text, '');
});
