import { countRemaining, createTask } from './tasks.mjs';
import { addDays, formatDateLabel, getLocalDateKey, parseDateKey } from './dates.mjs';
import { changeDay, openDayStore, readDay } from './day-storage.mjs';
import { preparePageTurn } from './page-turn.js';

const $ = (selector) => document.querySelector(selector);
const form = $('#task-form');
const input = $('#task-input');
const inputHint = $('#task-hint');
const list = $('#task-list');
const emptyState = $('#empty-state');
const sheet = $('.page-shell');
const remainingCount = $('#remaining-count');
const remainingWord = $('#remaining-word');
const statusMessage = $('#status-message');
const storageNote = $('#storage-note');
const selectedDateElement = $('#selected-date');
const dayTitle = $('#day-title');
const todayMarker = $('#today-marker');
const previousButton = $('#previous-day');
const nextButton = $('#next-day');
const todayButton = $('#today-button');
const clearCompleted = $('#clear-completed');
const filterButtons = [...document.querySelectorAll('[data-filter]')];
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const defaultInputHint = inputHint.textContent;
const warningCopy = {
  'corrupt-data': 'Не удалось прочитать сохранённые задачи.',
  'storage-unavailable': 'Изменения доступны только на этой странице и могут пропасть после перезагрузки.',
};

const SELECTED_DATE_KEY = 'todo-list:selected-date';

function readSavedDate() {
  try {
    const value = localStorage.getItem(SELECTED_DATE_KEY);
    if (!value) return null;
    parseDateKey(value);
    if (value === getLocalDateKey()) {
      localStorage.removeItem(SELECTED_DATE_KEY);
      return null;
    }
    return value;
  } catch {
    try { localStorage.removeItem(SELECTED_DATE_KEY); } catch { /* storage blocked */ }
    return null;
  }
}

function saveSelectedDate(dateKey) {
  try {
    if (dateKey === getLocalDateKey()) localStorage.removeItem(SELECTED_DATE_KEY);
    else localStorage.setItem(SELECTED_DATE_KEY, dateKey);
  } catch { /* storage blocked: reload falls back to today */ }
}

let store;
let selectedDate = readSavedDate() || getLocalDateKey();
let tasks = [];
let filter = 'all';
let editing = null;
let turning = false;
let loading = true;
let refreshSequence = 0;
let sessionOnly = false;
let savedAt = null;
let writes = Promise.resolve();
const cache = new Map();
const corruptDates = new Set();
const pendingWrites = new Map();
const updates = 'BroadcastChannel' in window ? new BroadcastChannel('todo-list-days') : null;

const pad2 = (n) => String(n).padStart(2, '0');
const formatTime = (value) => Number.isFinite(value) && Math.abs(value) <= 8.64e15
  ? new Date(value).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) : '--:--';
const pluralize = (n) => n % 100 >= 11 && n % 100 <= 14 ? 'задач' : n % 10 === 1 ? 'задача' : n % 10 >= 2 && n % 10 <= 4 ? 'задачи' : 'задач';
const announce = (message) => {
  statusMessage.textContent = '';
  requestAnimationFrame(() => { statusMessage.textContent = message; });
};

function setWarning(warning) {
  if (warning === 'storage-unavailable') sessionOnly = true;
  storageNote.textContent = warningCopy[warning] || (sessionOnly ? warningCopy['storage-unavailable']
    : savedAt === null ? 'Список хранится в этом браузере.' : `Сохранено в памяти браузера · обновлено ${formatTime(savedAt)}`);
}

function makeElement(tag, className, text) {
  const element = document.createElement(tag);
  element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function makeTaskRow(task) {
  const row = makeElement('li', 'task-row');
  row.dataset.taskId = task.id;
  const number = makeElement('span', 'task-number');
  number.setAttribute('aria-hidden', 'true');
  const label = makeElement('div', 'task-label');
  const checkbox = makeElement('input', 'task-checkbox');
  checkbox.type = 'checkbox';
  checkbox.dataset.taskId = task.id;
  const check = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  check.setAttribute('class', 'checkmark');
  check.setAttribute('viewBox', '0 0 22 22');
  check.setAttribute('aria-hidden', 'true');
  check.innerHTML = '<path class="check-box" d="M2.6 3.1C7.2 2.5 14.8 2.7 19.3 3.3c.5 4.7.1 11.4-.5 15.4-5.5.6-12 .3-15.7-.3C2.3 13.6 2.4 8 2.6 3.1Z"/><path class="check-tick" d="M4.8 11.6 9.1 15.9 17.6 5.4" pathLength="1"/>';
  const text = makeElement('span', 'task-text');
  label.append(checkbox, check, text);

  const stamp = makeElement('span', 'task-stamp', 'Выполнено');
  const time = makeElement('span', 'task-time');
  const actions = makeElement('div', 'task-actions');
  const edit = makeElement('button', 'edit-button');
  edit.type = 'button';
  edit.dataset.taskId = task.id;
  edit.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9a2.1 2.1 0 0 0-3-3L5 17v3Z M14.5 6.5 17.5 9.5"/></svg>';
  const remove = makeElement('button', 'remove-button');
  remove.type = 'button';
  remove.dataset.taskId = task.id;
  remove.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M6.5 6.5 17.5 17.5M17.5 6.5 6.5 17.5"/></svg>';
  actions.append(edit, remove);
  row.append(number, label, stamp, time, actions);
  return row;
}

function updateTaskRow(row, task, index, animate) {
  const wasCompleted = row.classList.contains('is-completed');
  const stamp = row.querySelector('.task-stamp');
  row.classList.toggle('is-completed', task.completed);
  if (animate && task.completed && !wasCompleted) {
    stamp.getAnimations().forEach((animation) => animation.cancel());
    stamp.hidden = false;
    row.classList.add('just-completed');
    stamp.addEventListener('animationend', () => row.classList.remove('just-completed'), { once: true });
  } else if (animate && wasCompleted && !task.completed) {
    row.classList.remove('just-completed');
    stamp.animate([{ transform: 'rotate(-7deg) scale(1)', opacity: .85 }, { transform: 'rotate(-7deg) scale(.85)', opacity: 0 }],
      { duration: 150, easing: 'ease-out' }).finished.then(() => {
      if (!row.classList.contains('is-completed')) stamp.hidden = true;
    }, () => {});
  } else if (task.completed || !stamp.getAnimations().some((animation) => animation.playState === 'running')) {
    stamp.hidden = !task.completed;
  }
  row.querySelector('.task-number').textContent = pad2(index + 1);
  const checkbox = row.querySelector('.task-checkbox');
  checkbox.checked = task.completed;
  checkbox.setAttribute('aria-label', task.text);
  row.querySelector('.task-text').textContent = task.text;
  row.querySelector('.task-time').textContent = formatTime(task.createdAt);
  row.querySelector('.edit-button').setAttribute('aria-label', `Править задачу: ${task.text}`);
  row.querySelector('.remove-button').setAttribute('aria-label', `Удалить задачу: ${task.text}`);
}

function animateRemoval(row) {
  const snapshot = row.cloneNode(true);
  const bounds = row.getBoundingClientRect();
  snapshot.setAttribute('aria-hidden', 'true');
  snapshot.inert = true;
  Object.assign(snapshot.style, {
    position: 'fixed', top: `${bounds.top}px`, left: `${bounds.left}px`, width: `${bounds.width}px`,
    height: `${bounds.height}px`, zIndex: '5', pointerEvents: 'none', margin: '0',
    listStyle: 'none', background: '#efe7d6',
  });
  document.body.append(snapshot);
  snapshot.animate([{ opacity: 1, transform: 'translateX(0)' }, { opacity: 0, transform: 'translateX(-44px)' }],
    { duration: 180, easing: 'ease-in' }).finished.then(() => snapshot.remove(), () => snapshot.remove());
}

function renderRows(animate) {
  const rows = new Map([...list.children].map((row) => [row.dataset.taskId, row]));
  const positions = animate ? new Map([...rows.values()].map((row) => [row, row.getBoundingClientRect().top])) : new Map();
  const visible = tasks.map((task, index) => ({ task, index })).filter(({ task }) =>
    filter === 'all' || (filter === 'done' ? task.completed : !task.completed));
  const ids = new Set(visible.map(({ task }) => task.id));
  for (const [id, row] of rows) {
    if (!ids.has(id)) {
      if (animate) animateRemoval(row);
      row.remove();
    }
  }
  visible.forEach(({ task, index }, position) => {
    const existing = rows.get(task.id);
    const row = existing || makeTaskRow(task);
    updateTaskRow(row, task, index, animate && Boolean(existing));
    if (list.children[position] !== row) list.insertBefore(row, list.children[position] || null);
    if (animate && !existing) {
      row.classList.add('row-enter');
      row.addEventListener('animationend', () => row.classList.remove('row-enter'), { once: true });
    } else if (animate && positions.has(row)) {
      const distance = positions.get(row) - row.getBoundingClientRect().top;
      if (Math.abs(distance) > 1) row.animate([{ transform: `translateY(${distance}px)` }, { transform: 'translateY(0)' }], { duration: 280, easing: 'cubic-bezier(.2,.85,.25,1)' });
    }
  });
  emptyState.hidden = visible.length > 0;
  const message = emptyState.querySelector('.empty-title');
  const description = emptyState.querySelector('.empty-description');
  if (message && description) {
    message.textContent = tasks.length ? 'В этом разделе записей нет' : 'Журнал пуст';
    description.textContent = tasks.length ? 'Смените раздел или внесите новую запись' : 'На эту дату пока нет задач. Внесите первую запись в поле выше ↑';
  }
}

function render({ animate = false } = {}) {
  const label = formatDateLabel(selectedDate);
  const isToday = selectedDate === getLocalDateKey();
  selectedDateElement.textContent = label;
  selectedDateElement.dataset.date = selectedDate;
  dayTitle.textContent = isToday ? 'Сегодня' : label;
  todayMarker.textContent = isToday ? 'Сегодня' : 'План на день';
  previousButton.disabled = loading || turning || selectedDate === '0001-01-01';
  nextButton.disabled = loading || turning || selectedDate === '9999-12-31';
  todayButton.disabled = loading || turning;
  input.disabled = loading || turning;
  form.querySelector('button[type="submit"]').disabled = loading || turning;
  const remaining = countRemaining(tasks);
  const done = tasks.length - remaining;
  remainingCount.textContent = String(remaining);
  remainingWord.textContent = pluralize(remaining);
  $('#total-count').textContent = pad2(tasks.length);
  $('#done-count').textContent = pad2(done);
  const counts = { all: tasks.length, active: remaining, done };
  filterButtons.forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.filter === filter));
    button.querySelector('.filter-count').textContent = pad2(counts[button.dataset.filter]);
    button.disabled = loading || turning;
  });
  clearCompleted.disabled = loading || turning || done === 0;
  list.inert = loading || turning;
  renderRows(animate && !motion.matches && !turning && !loading);
}

function focusCheckbox(id, fallbackIndex = 0) {
  const controls = [...list.querySelectorAll('.task-checkbox')];
  (controls.find((control) => control.dataset.taskId === id) || controls[Math.min(fallbackIndex, controls.length - 1)] || input).focus();
}

async function loadDate(dateKey) {
  loading = true;
  ++refreshSequence;
  document.documentElement.dataset.appReady = 'false';
  selectedDate = dateKey;
  tasks = [];
  list.replaceChildren();
  render();
  await writes;
  const result = sessionOnly ? { tasks: cache.get(dateKey) || [], warning: null }
    : corruptDates.has(dateKey) ? { tasks: cache.get(dateKey) || [], warning: 'corrupt-data' }
      : await readDay(store?.db, dateKey);
  tasks = [...result.tasks];
  cache.set(dateKey, tasks);
  if (result.warning === 'corrupt-data') corruptDates.add(dateKey);
  setWarning(result.warning);
  loading = false;
  render();
  announce(result.warning === 'corrupt-data' ? warningCopy[result.warning] : `Открыт список на ${formatDateLabel(dateKey)}.`);
  if (!turning) document.documentElement.dataset.appReady = 'true';
}

function memoryChange(change) {
  if (change.type === 'add') return [...tasks, change.task];
  if (change.type === 'remove') return tasks.filter((task) => task.id !== change.id);
  if (change.type === 'clear-completed') return tasks.filter((task) => !task.completed);
  return tasks.map((task) => task.id !== change.id ? task : change.type === 'rename'
    ? { ...task, text: change.text } : { ...task, completed: change.completed });
}

async function mutate(change, message, focusId) {
  const dateAtChange = selectedDate;
  ++refreshSequence;
  tasks = memoryChange(change);
  cache.set(dateAtChange, tasks);
  render({ animate: true });
  if (focusId) focusCheckbox(focusId);
  if (sessionOnly || corruptDates.has(dateAtChange)) {
    const warning = sessionOnly ? 'storage-unavailable' : 'corrupt-data';
    setWarning(warning);
    announce(warningCopy[warning]);
    return;
  }
  pendingWrites.set(dateAtChange, (pendingWrites.get(dateAtChange) || 0) + 1);
  writes = writes.then(async () => {
    const result = sessionOnly || corruptDates.has(dateAtChange) ? { warning: sessionOnly ? 'storage-unavailable' : 'corrupt-data' }
      : await changeDay(store?.db, dateAtChange, change);
    const pending = pendingWrites.get(dateAtChange) - 1;
    if (pending) pendingWrites.set(dateAtChange, pending);
    else pendingWrites.delete(dateAtChange);
    if (result.warning) {
      if (result.warning === 'corrupt-data') corruptDates.add(dateAtChange);
      if (dateAtChange === selectedDate || result.warning === 'storage-unavailable') setWarning(result.warning);
      announce(warningCopy[result.warning]);
      return;
    }
    updates?.postMessage({ date: dateAtChange });
    savedAt = Date.now();
    if (dateAtChange === selectedDate) setWarning(null);
    if (!pending) {
      cache.set(dateAtChange, [...result.tasks]);
      if (dateAtChange === selectedDate && !loading && !editing && !turning) {
        tasks = [...result.tasks];
        render({ animate: true });
      }
    }
    announce(message);
  });
  await writes;
}

function startEdit(row) {
  if (loading || turning || editing) return;
  const task = tasks.find((item) => item.id === row.dataset.taskId);
  if (!task) return;
  const text = row.querySelector('.task-text');
  const field = makeElement('input', 'task-edit-input');
  field.type = 'text';
  field.value = task.text;
  field.setAttribute('aria-label', 'Правка записи');
  text.hidden = true;
  text.after(field);
  editing = { task, field, text, row };
  field.addEventListener('blur', () => {
    if (!editing || editing.field !== field) return;
    suppressRowClick = true;
    finishEdit(false, false);
  }, { once: true });
  field.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === 'Escape') {
      event.preventDefault();
      finishEdit(event.key === 'Escape', true);
    }
  });
  field.focus();
  field.select();
}

function finishEdit(cancel, restoreFocus) {
  if (!editing) return;
  const { task, field, text, row } = editing;
  let next = task.text;
  if (!cancel) {
    try { next = createTask(field.value, task.id).text; }
    catch {
      announce('Введите название задачи до 200 символов.');
      if (restoreFocus) { field.setAttribute('aria-invalid', 'true'); return; }
    }
  }
  editing = null;
  field.remove();
  text.hidden = false;
  if (restoreFocus) row.querySelector('.edit-button').focus();
  if (next !== task.text) void mutate({ type: 'rename', id: task.id, text: next }, 'Задача изменена и сохранена.').then(refreshSelectedDate);
  else void refreshSelectedDate();
}

async function refreshSelectedDate() {
  if (loading || turning || editing) return;
  if (sessionOnly || corruptDates.has(selectedDate) || pendingWrites.has(selectedDate)) { render(); return; }
  const dateAtRefresh = selectedDate;
  const current = ++refreshSequence;
  const result = await readDay(store?.db, dateAtRefresh);
  if (current !== refreshSequence || loading || turning || editing || selectedDate !== dateAtRefresh || pendingWrites.has(dateAtRefresh)) return;
  if (result.warning === 'storage-unavailable') { setWarning(result.warning); return; }
  tasks = [...result.tasks];
  cache.set(dateAtRefresh, tasks);
  if (result.warning === 'corrupt-data') corruptDates.add(dateAtRefresh);
  setWarning(result.warning);
  render({ animate: true });
}

async function navigate(dateKey, button) {
  if (turning || loading) return;
  if (dateKey === selectedDate) { render(); return; }
  if (editing) finishEdit(false, false);
  const direction = dateKey > selectedDate ? 'next' : 'previous';
  const turn = motion.matches ? null : preparePageTurn(sheet, direction);
  saveSelectedDate(dateKey);
  turning = true;
  document.documentElement.dataset.appReady = 'false';
  if (turn) sheet.dataset.turn = direction;
  render();
  try {
    await loadDate(dateKey);
    if (turn) await turn.play();
  } finally {
    turn?.dispose();
    delete sheet.dataset.turn;
    turning = false;
    render();
    document.documentElement.dataset.appReady = 'true';
    button.focus();
    void refreshSelectedDate();
  }
}

list.addEventListener('change', (event) => {
  const checkbox = event.target;
  if (!checkbox.matches('.task-checkbox') || turning || loading) return;
  void mutate({ type: 'set-completed', id: checkbox.dataset.taskId, completed: checkbox.checked },
    checkbox.checked ? 'Задача отмечена выполненной и сохранена.' : 'Задача снова активна и сохранена.', checkbox.dataset.taskId);
});

let suppressRowClick = false;
list.addEventListener('pointerdown', () => { suppressRowClick = false; }, true);
list.addEventListener('click', (event) => {
  if (loading || turning) return;
  const row = event.target.closest('.task-row');
  if (!row) return;
  const button = event.target.closest('button[data-task-id]');
  if (button) {
    suppressRowClick = false;
    if (button.matches('.edit-button')) { startEdit(row); return; }
    const index = [...list.children].indexOf(row);
    void mutate({ type: 'remove', id: button.dataset.taskId }, 'Задача удалена и список сохранён.');
    focusCheckbox(null, index);
    return;
  }
  if (suppressRowClick) { suppressRowClick = false; return; }
  if (!event.target.closest('input, .task-actions')) row.querySelector('.task-checkbox').click();
});

for (const button of filterButtons) button.addEventListener('click', () => {
  filter = button.dataset.filter;
  render({ animate: true });
});
clearCompleted.addEventListener('click', () => {
  void mutate({ type: 'clear-completed' }, 'Выполненные задачи удалены.');
  filterButtons.find((button) => button.dataset.filter === filter)?.focus();
});

form.addEventListener('submit', (event) => {
  event.preventDefault();
  if (turning || loading) return;
  try {
    const task = createTask(input.value, crypto.randomUUID());
    input.value = '';
    input.removeAttribute('aria-invalid');
    inputHint.textContent = defaultInputHint;
    if (filter === 'done') filter = 'all';
    void mutate({ type: 'add', task }, 'Задача добавлена и сохранена.');
  } catch {
    input.setAttribute('aria-invalid', 'true');
    inputHint.textContent = input.value.trim() ? 'Задача не должна превышать 200 символов.' : 'Введите название задачи.';
    form.classList.remove('shake');
    void form.offsetWidth;
    form.classList.add('shake');
    input.focus();
    announce(inputHint.textContent);
  }
});
input.addEventListener('input', () => {
  input.removeAttribute('aria-invalid');
  inputHint.textContent = defaultInputHint;
  form.classList.remove('shake');
});
input.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') { input.value = ''; input.dispatchEvent(new Event('input')); }
});
previousButton.addEventListener('click', () => void navigate(addDays(selectedDate, -1), previousButton));
nextButton.addEventListener('click', () => void navigate(addDays(selectedDate, 1), nextButton));
todayButton.addEventListener('click', () => void navigate(getLocalDateKey(), todayButton));
window.addEventListener('focus', refreshSelectedDate);
window.addEventListener('pageshow', refreshSelectedDate);
document.addEventListener('visibilitychange', () => { if (!document.hidden) void refreshSelectedDate(); });
updates?.addEventListener('message', (event) => { if (event.data?.date === selectedDate) void refreshSelectedDate(); });

(async () => {
  render();
  try { store = await openDayStore({ openedDate: selectedDate }); setWarning(store.warning); }
  catch { setWarning('storage-unavailable'); }
  await loadDate(selectedDate);
})();
