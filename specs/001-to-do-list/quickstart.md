# Quickstart and Acceptance Checks

## Prerequisites

- Node.js 22 or later for unit tests.
- Python 3.11 or later and Python Playwright with Chromium for browser checks.

Install the browser test dependency only in a development environment:

```powershell
python -m pip install playwright
python -m playwright install chromium
```

## Run the site

From the repository root:

```powershell
python -m http.server 4173 --bind 127.0.0.1
```

Open `http://127.0.0.1:4173/`. Use this HTTP origin when checking persistence;
`file:` storage behavior is not portable.

## Automated verification

Run the unit tests:

```powershell
node --test
```

With the local server running, run browser acceptance:

```powershell
python tests/browser/test_todo.py
```

The checks pass when both commands exit with code 0, all task journeys below
complete, the browser console has no uncaught errors, and the page has no
horizontal overflow at the required widths.

## Acceptance scenarios

1. **Add**: Enter `  Позвонить врачу  ` and submit. One incomplete row shows
   trimmed text, the field clears, and the remaining count increases.
2. **Validation**: Submit blank text, whitespace-only text, and text beyond 200
   Unicode code points. No task is created and the relevant constraint is
   announced.
3. **Complete**: Toggle a task on, then off. The row remains and the remaining
   count reflects both transitions.
4. **Remove isolation**: Add two tasks, remove one, and confirm the other task
   and its completion state remain unchanged.
5. **Reload**: Add two tasks, complete one, reload, and verify both tasks,
   ordering, IDs, and completion state are restored.
6. **Malformed data**: Set `todo-list:v1` to invalid JSON and reload. The page
   remains usable and reports recovery.
7. **Storage failure**: Make storage reads/writes throw. The page still loads;
   an added task remains for the session and a warning explains reload limits.
8. **Keyboard**: Use Tab and Enter to submit, then keyboard controls to complete
   and remove a task; verify focus is visible.
9. **Responsive**: Exercise the page at 360 px and 1280 px; all primary controls
   remain usable without horizontal overflow.
10. **Privacy and errors**: Confirm task text is not included in outgoing
    requests and there are no uncaught browser errors.

## Reset saved data

In the browser console for the localhost origin, run:

```js
localStorage.removeItem('todo-list:v1');
```

Reload to return to the normal empty state.
