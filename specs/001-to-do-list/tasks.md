---
description: "Implementation tasks for the To-Do List feature"
---

# Tasks: To-Do List

**Input**: Design documents from `/specs/001-to-do-list/`  
**Prerequisites**: `spec.md`, `plan.md`, `research.md`, `data-model.md`, `contracts/ui.md`, `quickstart.md`  
**Tests**: Included because the constitution requires test-first behavior verification. Write and run tests before implementing each behavior.  
**Organization**: Tasks are grouped by user story and preserve the priority order in the specification.

## Format and paths

Each task follows `- [ ] Tnnn [P?] [Story?] Description with exact path(s)`.
`[P]` means the task touches independent files and has no dependency on another
unfinished task. `[USn]` maps to the corresponding story in `spec.md`.

Application paths are at repository root: `index.html`, `styles.css`, `src/`,
and `tests/`. No package manifest, framework, or build setup is required.

## Phase 1: Setup

**Purpose**: Establish the browser acceptance harness before feature behavior is written.

- [x] T001 [P] Create `tests/browser/test_todo.py` with a Playwright unittest harness that opens `http://127.0.0.1:4173/`, captures page errors and requests, and asserts the page heading, task form, list, and live status region exist; start the quickstart HTTP server, run the harness against the empty project, and confirm it fails because the page is not implemented.

## Phase 2: Foundational

**Purpose**: Establish the static page shell and design tokens shared by all stories.

- [x] T002 Create `index.html` with Russian document language, a responsive viewport, one `Сегодня` heading, a labeled task form (`Новая задача`, `Добавить задачу`), an ordered task list, remaining count, empty-state message, polite live region, and module entry point; create an empty `src/app.js` module so the page shell loads without a missing-module error; verify the browser harness reaches the page and its semantic controls.
- [x] T003 [P] Create `styles.css` with the design tokens and daybook two-column layout from `docs/superpowers/specs/2026-12-17-to-do-list-design.md`; stack the title rail above the task workspace at narrow widths, define visible focus, distinguish completion without color alone, and honor reduced motion.

**Checkpoint**: Static shell and visual foundation load at 360 px and 1280 px; no feature control is required to work yet.

## Phase 3: User Story 1 — Add and review tasks (Priority: P1, MVP)

**Goal**: Create valid tasks, display them safely, and reject invalid text.

**Independent Test**: Add `  Позвонить врачу  `; one incomplete row displays trimmed text. Blank, whitespace-only, and over-limit text create no row.

### Tests for User Story 1

- [x] T004 [P] [US1] Create `tests/tasks.test.mjs` tests for `createTask` and `countRemaining`: trims text; creates an incomplete task with the supplied stable ID; rejects blank and whitespace-only text; accepts exactly 200 Unicode code points; rejects 201 code points; rejects an empty ID; counts only incomplete tasks. Run `node --test tests/tasks.test.mjs` and confirm the expected exports are missing.
- [x] T005 [P] [US1] Extend `tests/browser/test_todo.py` with tests that a valid form submit appends one trimmed row, clears the input, updates the count, Enter submits, invalid values are announced without creating a row, and task text is absent from outgoing requests; run it and confirm the feature assertions fail.

### Implementation for User Story 1

- [x] T006 [US1] Implement `src/tasks.mjs` exports `MAX_TASK_LENGTH = 200`, `createTask(text, id)`, and `countRemaining(tasks)`. Trim text, count Unicode code points, throw `TypeError` for invalid text or ID, return `{ id, text, completed: false }`, and count tasks whose `completed` value is `false`; run `node --test tests/tasks.test.mjs` and confirm all T004 cases pass.
- [x] T007 [US1] Implement `src/app.js` form submission and initial rendering using `createTask`; generate IDs with `crypto.randomUUID()`, render task text with `textContent`, clear the field on success, update the remaining count, show a Russian empty-state prompt, and announce validation in the live region; run the US1 browser tests and confirm they pass.

**Checkpoint**: Adding, trimming, keyboard submission, literal text rendering, and input validation work with the in-memory list.

## Phase 4: User Story 2 — Complete a task (Priority: P1)

**Goal**: Toggle completion and reverse it without deleting or reordering the task.

**Independent Test**: Add a task, check it, then uncheck it; the row remains and the remaining count follows the state.

### Tests for User Story 2

- [x] T008 [P] [US2] Extend `tests/tasks.test.mjs` with tests that `toggleTask(tasks, id)` returns a new collection, toggles exactly the matching task both directions, preserves order and other records, and returns an equivalent collection for an unknown ID; run the focused test and confirm `toggleTask` is missing.
- [x] T009 [P] [US2] Extend `tests/browser/test_todo.py` to assert each task has an accessible named checkbox, completion changes its checked state and visible non-color cue, uncompletion reverses it, and the remaining count updates; run it and confirm the feature assertions fail.

### Implementation for User Story 2

- [x] T010 [US2] Implement immutable `toggleTask(tasks, id)` in `src/tasks.mjs`; run the US2 unit tests and confirm they pass.
- [x] T011 [US2] Update `src/app.js` to render a native checkbox with a task-specific accessible name and handle its change event through `toggleTask`; keep the row in place, apply the completed state class/text cue, and update count and live status; run the US2 browser tests and confirm they pass.

**Checkpoint**: Completion and reversal change only the chosen task and remain understandable without color.

## Phase 5: User Story 3 — Remove a task (Priority: P2)

**Goal**: Remove only the selected task and present a helpful empty state.

**Independent Test**: Add two tasks, remove one, and confirm the other task remains unchanged; remove the final task and confirm the empty prompt returns.

### Tests for User Story 3

- [x] T012 [P] [US3] Extend `tests/tasks.test.mjs` with tests that `removeTask(tasks, id)` removes exactly one matching ID, preserves order/state of the remaining tasks, returns a new array, and is a no-op for an unknown ID; run the focused tests and confirm `removeTask` is missing.
- [x] T013 [P] [US3] Extend `tests/browser/test_todo.py` with tests for task-specific accessible remove buttons, removal isolation, count update, and last-task empty state; run them and confirm the feature assertions fail.

### Implementation for User Story 3

- [x] T014 [US3] Implement immutable `removeTask(tasks, id)` in `src/tasks.mjs`; run the US3 unit tests and confirm they pass.
- [x] T015 [US3] Update `src/app.js` to render a task-specific remove button and remove only its task through `removeTask`; refresh count and empty state, focus the add field when the final task is removed, and announce the result; run the US3 browser tests and confirm they pass.

**Checkpoint**: Removal is immediate, isolated, keyboard-operable, and leaves a useful empty state.

## Phase 6: User Story 4 — Keep the list between visits (Priority: P1)

**Goal**: Restore valid tasks after reload and remain usable when saved data is unavailable or invalid.

**Independent Test**: Add two tasks, complete one, reload, and verify IDs, order, text, and completion state. Repeat with malformed JSON and blocked storage; the page must load and explain the limitation.

### Tests for User Story 4

- [x] T016 [P] [US4] Create `tests/storage.test.mjs` tests for `loadTasks(getStorage)` and `saveTasks(getStorage, tasks)`: missing key; valid roundtrip; malformed JSON; unsupported version; invalid task fields; duplicate IDs; storage getter/read/write throwing; and preservation of an in-memory change when save fails. Run and confirm expected exports are missing.
- [x] T017 [P] [US4] Extend `tests/browser/test_todo.py` with reload persistence for add/toggle/remove, malformed-record recovery, storage-denied feedback, and request assertions that task text is never sent; run and confirm persistence behavior fails before implementation.

### Implementation for User Story 4

- [x] T018 [US4] Implement `src/storage.mjs` exports `STORAGE_KEY = 'todo-list:v1'`, `loadTasks(getStorage)`, and `saveTasks(getStorage, tasks)` for the version-1 `{ version, tasks }` envelope; validate all required fields, code-point length, and unique IDs; return `{ tasks, warning }` from load and `{ ok, warning }` from save using warning codes `corrupt-data` and `storage-unavailable`; run `node --test tests/storage.test.mjs` and confirm all T016 cases pass.
- [x] T019 [US4] Update `src/app.js` to load through guarded storage access before first render and save after each successful add, toggle, and remove; keep state in memory after write failure and announce Russian recovery/session-only messages; run US4 browser tests and confirm they pass.

**Checkpoint**: The current task list survives reload; malformed data or unavailable storage never prevents current-session use.

## Phase 7: Polish and cross-cutting verification

**Purpose**: Validate all stories together and confirm the documented setup works.

- [x] T020 [P] Complete `tests/browser/test_todo.py` coverage for a 10-task isolation check, keyboard-only creation/completion/removal, visible focus, 360 px and 1280 px viewport overflow, no uncaught page errors, and no task-text network requests; run against the local HTTP server and confirm all assertions pass.
- [x] T021 [P] Create `checklists/implementation.md` based on `spec.md`, `contracts/ui.md`, and `quickstart.md`; list functional, storage failure, accessibility, responsive, and privacy checks for a human release review.
- [x] T022 Run `node --test tests/tasks.test.mjs tests/storage.test.mjs` from the repository root and fix any failures; expected output has zero failed tests.
- [x] T023 Run `python tests/browser/test_todo.py` with the server from `quickstart.md`; expected exit code is 0, no horizontal overflow at required widths, and no uncaught page errors.
- [x] T024 Review every requirement in `spec.md` against `contracts/ui.md` and the implementation checklist; record any accepted limitation in `checklists/implementation.md` and ensure no unimplemented requirement is marked complete.

---

## Dependencies and Execution Order

### Phase dependencies

- Setup (Phase 1) has no prerequisite.
- Foundational shell (Phase 2) depends on the browser harness in Phase 1.
- User stories begin after Phase 2. The state/UI dependency chain is US1 → US2 → US3; US4 adds persistence after the in-memory list operations are available.
- Polish depends on all four stories.

### User story dependencies

- **US1 (P1)**: Starts after the shared shell; provides the task list and form used by later stories.
- **US2 (P1)**: Depends on US1's rows and app controller.
- **US3 (P2)**: Depends on US1's rows and US2's controller structure; removal must preserve US2 state for other tasks.
- **US4 (P1)**: Depends on all three state operations so every successful mutation is persisted.

### Parallel opportunities

- T002 and T003 touch separate files and can proceed in parallel after T001.
- Within each story, the listed unit and browser test authoring tasks can proceed in parallel before implementation.
- Unit tasks in `src/tasks.mjs` and `src/storage.mjs` are separate files, but app integration waits until both are defined.
- App-controller tasks are sequential because they update the same `src/app.js` file.

## Implementation Strategy

1. Establish the acceptance harness and page shell.
2. Deliver US1 as the smallest useful in-memory MVP.
3. Add completion and removal as separately tested increments.
4. Add storage only after state transitions are stable, then verify reload and failure recovery.
5. Run the full unit suite and browser acceptance suite before marking implementation complete.

## Task Count

- Setup: 1
- Foundational: 2
- US1: 4
- US2: 4
- US3: 4
- US4: 4
- Polish: 5
- **Total: 24 tasks**
