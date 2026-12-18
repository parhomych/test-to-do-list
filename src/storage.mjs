import { MAX_TASK_LENGTH } from './tasks.mjs';

export const STORAGE_KEY = 'todo-list:v1';

function isTask(value) {
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    typeof value.id === 'string' &&
    value.id.trim().length > 0 &&
    typeof value.text === 'string' &&
    value.text.length > 0 &&
    value.text.trim() === value.text &&
    Array.from(value.text).length <= MAX_TASK_LENGTH &&
    typeof value.completed === 'boolean'
  );
}

export function normalizeTaskArray(tasks) {
  if (!Array.isArray(tasks) || tasks.length === 0) {
    throw new TypeError('Task list must contain at least one task.');
  }
  const ids = new Set();
  return tasks.map((task) => {
    if (!isTask(task) || ids.has(task.id)) {
      throw new TypeError('Invalid or duplicate task.');
    }
    ids.add(task.id);
    return { id: task.id, text: task.text.trim(), completed: task.completed };
  });
}

function normalizeTasks(envelope) {
  if (
    envelope === null ||
    typeof envelope !== 'object' ||
    Array.isArray(envelope) ||
    !Number.isInteger(envelope.version) ||
    envelope.version !== 1 ||
    !Array.isArray(envelope.tasks)
  ) {
    throw new TypeError('Unsupported task list data.');
  }

  if (envelope.tasks.length === 0) return [];
  return normalizeTaskArray(envelope.tasks);
}

export function loadTasks(getStorage) {
  let raw;
  try {
    raw = getStorage().getItem(STORAGE_KEY);
  } catch {
    return { tasks: [], warning: 'storage-unavailable' };
  }

  if (raw === null) return { tasks: [], warning: null };

  try {
    return {
      tasks: normalizeTasks(JSON.parse(raw)),
      warning: null,
    };
  } catch {
    return { tasks: [], warning: 'corrupt-data' };
  }
}

export function saveTasks(getStorage, tasks) {
  let validTasks;
  try {
    validTasks = normalizeTasks({ version: 1, tasks });
  } catch {
    return { ok: false, warning: 'corrupt-data' };
  }

  try {
    const serialized = JSON.stringify({ version: 1, tasks: validTasks });
    getStorage().setItem(STORAGE_KEY, serialized);
    return { ok: true, warning: null };
  } catch {
    return { ok: false, warning: 'storage-unavailable' };
  }
}
