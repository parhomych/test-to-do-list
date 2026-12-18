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
    typeof value.completed === 'boolean' &&
    (!Object.hasOwn(value, 'createdAt') || Number.isFinite(value.createdAt))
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
    const normalized = { id: task.id, text: task.text.trim(), completed: task.completed };
    if (Object.hasOwn(task, 'createdAt')) normalized.createdAt = task.createdAt;
    return normalized;
  });
}
