import { parseDateKey } from './dates.mjs';
import { normalizeTaskArray, STORAGE_KEY } from './storage.mjs';

export const DATABASE_NAME = 'todo-list';
export const DATABASE_VERSION = 1;
export const DAY_STORE = 'days';
export const META_STORE = 'meta';
export const MIGRATION_KEY = 'legacy-localstorage-v1';

export function normalizeDayRecord(record) {
  if (record === null || typeof record !== 'object' || Array.isArray(record)) {
    throw new TypeError('Invalid day record.');
  }
  parseDateKey(record.date);
  if (!Array.isArray(record.tasks)) throw new TypeError('Invalid day task list.');
  const ids = new Set();
  const tasks = record.tasks.map((task) => {
    if (task === null || typeof task !== 'object' || Array.isArray(task)
      || typeof task.id !== 'string' || task.id.trim() === ''
      || typeof task.text !== 'string' || task.text.trim() !== task.text
      || typeof task.completed !== 'boolean') {
      throw new TypeError('Invalid day task.');
    }
    const [normalized] = normalizeTaskArray([task]);
    if (ids.has(normalized.id)) throw new TypeError('Duplicate day task ID.');
    ids.add(normalized.id);
    return normalized;
  });
  return { date: record.date, tasks };
}

export function openDayStore({ getIndexedDB = () => globalThis.indexedDB, getLegacyStorage = () => globalThis.localStorage, openedDate } = {}) {
  return new Promise((resolve, reject) => {
    let factory;
    try { factory = getIndexedDB(); } catch (error) { reject(error); return; }
    if (!factory) { reject(new Error('IndexedDB is unavailable.')); return; }
    let request;
    try { request = factory.open(DATABASE_NAME, DATABASE_VERSION); }
    catch (error) { reject(error); return; }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(DAY_STORE)) db.createObjectStore(DAY_STORE, { keyPath: 'date' });
      if (!db.objectStoreNames.contains(META_STORE)) db.createObjectStore(META_STORE, { keyPath: 'key' });
    };
    request.onerror = () => reject(request.error || new Error('Could not open IndexedDB.'));
    request.onsuccess = () => {
      const db = request.result;
      let tx;
      try { tx = db.transaction([DAY_STORE, META_STORE], 'readwrite'); }
      catch { resolve({ db, warning: 'storage-unavailable' }); return; }

      let warning = null;
      const markerRequest = tx.objectStore(META_STORE).get(MIGRATION_KEY);
      markerRequest.onerror = () => { warning = 'storage-unavailable'; tx.abort(); };
      markerRequest.onsuccess = () => {
        if (markerRequest.result) return;
        const countRequest = tx.objectStore(DAY_STORE).count();
        countRequest.onerror = () => { warning = 'storage-unavailable'; tx.abort(); };
        countRequest.onsuccess = () => {
          if (countRequest.result !== 0) {
            tx.objectStore(META_STORE).put({ key: MIGRATION_KEY, status: 'completed', source: 'existing' });
            return;
          }
          if (!openedDate) {
            tx.objectStore(META_STORE).put({ key: MIGRATION_KEY, status: 'completed', source: 'empty' });
            return;
          }
          try {
            const raw = getLegacyStorage()?.getItem(STORAGE_KEY);
            const parsed = raw === null ? { tasks: [] } : JSON.parse(raw);
            const legacy = parsed.tasks?.length ? normalizeTaskArray(parsed.tasks) : [];
            if (legacy.length) tx.objectStore(DAY_STORE).put({ date: openedDate, tasks: legacy });
            tx.objectStore(META_STORE).put({ key: MIGRATION_KEY, status: 'completed', source: legacy.length ? 'legacy' : 'empty' });
          } catch { warning = 'corrupt-data'; tx.abort(); }
        };
      };
      tx.oncomplete = () => resolve({ db, warning });
      tx.onabort = tx.onerror = () => resolve({ db, warning: warning || 'storage-unavailable' });
    };
  });
}

export function readDay(db, dateKey) {
  parseDateKey(dateKey);
  return new Promise((resolve) => {
    if (!db) { resolve({ tasks: [], warning: 'storage-unavailable' }); return; }
    let tx;
    try { tx = db.transaction(DAY_STORE, 'readonly'); }
    catch { resolve({ tasks: [], warning: 'storage-unavailable' }); return; }
    const request = tx.objectStore(DAY_STORE).get(dateKey);
    let result = { tasks: [], warning: null };
    request.onsuccess = () => {
      if (request.result === undefined) return;
      try { result = { tasks: normalizeDayRecord(request.result).tasks, warning: null }; }
      catch { result = { tasks: [], warning: 'corrupt-data' }; }
    };
    request.onerror = () => { result = { tasks: [], warning: 'storage-unavailable' }; };
    tx.oncomplete = () => resolve(result);
    tx.onerror = tx.onabort = () => resolve({ tasks: [], warning: 'storage-unavailable' });
  });
}

function applyChange(tasks, change) {
  if (!change || typeof change !== 'object') throw new TypeError('Invalid task change.');
  if (change.type === 'add') {
    const task = normalizeTaskArray([change.task])[0];
    return tasks.some((item) => item.id === task.id) ? tasks : [...tasks, task];
  }
  if (change.type === 'clear-completed') {
    if (!tasks.some((task) => task.completed)) return tasks;
    return tasks.filter((task) => !task.completed);
  }
  const index = tasks.findIndex((item) => item.id === change.id);
  if (index < 0) return tasks;
  if (change.type === 'remove') return tasks.filter((item) => item.id !== change.id);
  if (change.type === 'rename') {
    const [task] = normalizeTaskArray([{ ...tasks[index], text: change.text.trim() }]);
    if (task.text === tasks[index].text) return tasks;
    return tasks.map((item, i) => i === index ? task : item);
  }
  if (change.type === 'set-completed' && typeof change.completed === 'boolean') {
    if (tasks[index].completed === change.completed) return tasks;
    return tasks.map((task, i) => i === index ? { ...task, completed: change.completed } : task);
  }
  throw new TypeError('Unknown task change.');
}

export function changeDay(db, dateKey, change) {
  parseDateKey(dateKey);
  return new Promise((resolve) => {
    if (!db) { resolve({ tasks: null, warning: 'storage-unavailable' }); return; }
    let tx;
    try { tx = db.transaction(DAY_STORE, 'readwrite'); }
    catch { resolve({ tasks: null, warning: 'storage-unavailable' }); return; }
    const store = tx.objectStore(DAY_STORE);
    const request = store.get(dateKey);
    let result = null;
    let warning = null;
    request.onsuccess = () => {
      let current = [];
      if (request.result !== undefined) {
        try { current = normalizeDayRecord(request.result).tasks; }
        catch { warning = 'corrupt-data'; tx.abort(); return; }
      }
      try { result = applyChange(current, change); }
      catch { warning = 'corrupt-data'; tx.abort(); return; }
      if (result === current) return;
      try {
        if (result.length) store.put({ date: dateKey, tasks: result });
        else store.delete(dateKey);
      } catch { warning = 'storage-unavailable'; tx.abort(); }
    };
    request.onerror = () => { warning = 'storage-unavailable'; };
    tx.oncomplete = () => resolve({ tasks: result ?? [], warning: null });
    tx.onerror = tx.onabort = () => resolve({ tasks: null, warning: warning || 'storage-unavailable' });
  });
}
