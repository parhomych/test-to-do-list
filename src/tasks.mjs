export const MAX_TASK_LENGTH = 200;

export function createTask(text, id) {
  if (typeof text !== 'string' || typeof id !== 'string' || id.trim() === '') {
    throw new TypeError('Task text and ID must be valid strings.');
  }

  const trimmedText = text.trim();
  if (trimmedText.length === 0 || Array.from(trimmedText).length > MAX_TASK_LENGTH) {
    throw new TypeError('Task text must contain 1 to 200 Unicode code points.');
  }

  return { id, text: trimmedText, completed: false };
}

export function countRemaining(tasks) {
  return tasks.reduce((count, task) => count + (task.completed ? 0 : 1), 0);
}

export function toggleTask(tasks, id) {
  return tasks.map((task) =>
    task.id === id ? { ...task, completed: !task.completed } : task,
  );
}

export function removeTask(tasks, id) {
  return tasks.filter((task) => task.id !== id);
}
