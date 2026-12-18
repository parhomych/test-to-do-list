# To-Do List Implementation Plan

> **For agentic workers:** Implement the phases in `tasks.md` in order. Each task has a checkbox, exact paths, and a validation command. Keep this plan and `spec.md` open while working.

**Goal:** Build a calm, responsive Russian-language task list that creates tasks, toggles completion, removes individual tasks, and restores saved tasks after reload.

**Architecture:** A static, single-page site uses semantic HTML, CSS, and native JavaScript modules. Pure task transitions and storage validation live in small modules; a DOM controller renders safe text and reports errors. The list is stored as a versioned JSON envelope in origin-scoped `localStorage`.

**Tech Stack:** HTML, CSS, native JavaScript ES modules; Node.js 22+ built-in `node:test`; Python Playwright for browser acceptance. No production dependencies or build step.

**Spec:** [spec.md](spec.md); design brief: [../../docs/superpowers/specs/2026-12-17-to-do-list-design.md](../../docs/superpowers/specs/2026-12-17-to-do-list-design.md).

## Global Constraints

- One task list per browser profile and origin; tasks stay on-device and are never sent to a remote service.
- Task text is trimmed, non-empty, and at most 200 Unicode code points; new items append in creation order.
- Each task has a stable string ID, plain-text content, and boolean completion state.
- No accounts, synchronization, due dates, priorities, filters, multiple lists, task editing, analytics, or third-party tracking.
- Use zero runtime dependencies and no build process; serve over localhost or a static HTTP host.
- Visible interface copy is Russian: `Сегодня`, `Новая задача`, `Добавить задачу`.
- Keep keyboard operation, visible focus, non-color completion cues, live status messages, reduced-motion support, and no horizontal overflow at 360 px.
- Write behavioral tests first and observe them fail before implementing application modules.

## Review Focus

- Whitespace-only and over-limit text must not create a task; test both boundaries in task validation.
- Malformed JSON, unsupported schema versions, malformed task records, and duplicate IDs must recover without crashing; test each in storage loading.
- Storage access may throw on property access, reads, or writes; test read/write failure and session-only behavior.
- Task text may contain HTML-looking strings or Unicode; verify safe literal rendering and the documented 200-Unicode-code-point rule.
- Removing or toggling one ID must not mutate another item or reorder remaining tasks; test isolation and stable order.

---

## Summary

The feature has four required behaviors: add, mark complete and reverse, remove,
and persist through reload. A static site is sufficient for a single private
list. Keep task state operations independent from the DOM so validation and
storage recovery can be checked without a browser; cover browser behavior with
a concise Playwright script.

## Technical Context

**Language/Version**: HTML/CSS and browser JavaScript modules; Node.js 22+ for tests  
**Primary Dependencies**: None at runtime; Python Playwright only for browser verification  
**Storage**: Origin-scoped `localStorage`, key `todo-list:v1`, envelope version `1`  
**Testing**: `node --test`; Python Playwright script with local HTTP server  
**Target Platform**: Current desktop and mobile browsers with JavaScript enabled  
**Project Type**: Static web application  
**Performance Goals**: Each action updates the visible list immediately for a normal personal list  
**Constraints**: No backend, account, remote calls, analytics, runtime packages, or build step; storage failures must leave the current page usable  
**Scale/Scope**: One ordered list per browser profile and origin; task text up to 200 Unicode code points

## Constitution Check

| Principle | Gate | Result |
|---|---|---|
| Keep the task flow small | Add, toggle, and remove from one page | PASS |
| Keep personal data local | Origin storage only; no network path for task content | PASS |
| Make every action accessible | Native form/checkbox/button, named controls, focus, live status, non-color state | PASS |
| Verify behavior before implementation | Unit tests are written and run RED before feature modules | PASS |
| Prefer the platform | Browser APIs and Node's built-in runner; no app framework | PASS |

**Post-design gate**: PASS. The static page, versioned local record, and focused
tests stay within all principles.

## Phase 0: Research

See [research.md](research.md) for decisions, alternatives, and source links.
The main constraints are that local storage is origin-scoped and can fail, and
`file:` behavior is not portable; run from localhost or a static HTTP origin.

## Phase 1: Design and Contracts

- [Data model](data-model.md): task fields, transitions, validation, and persisted envelope.
- [UI contract](contracts/ui.md): page semantics, labels, row controls, and failure messages.
- [Quickstart](quickstart.md): local run commands and repeatable acceptance checks.
- [Visual design](../../docs/superpowers/specs/2026-12-17-to-do-list-design.md): palette, type, wireframe, copy, responsive layout, and interaction.

## Project Structure

### Spec Kit artifacts

```text
specs/001-to-do-list/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/ui.md
├── checklists/requirements.md
├── checklists/implementation.md
└── tasks.md
```

### Application files

```text
index.html                  # semantic shell and task form/list landmarks
styles.css                  # visual tokens and responsive interaction states
src/tasks.mjs               # pure add, validation, toggle, and remove operations
src/storage.mjs             # envelope validation and guarded storage operations
src/app.js                  # events, rendering, and accessible status announcements
tests/tasks.test.mjs        # task creation, validation, toggle, and removal tests
tests/storage.test.mjs      # storage roundtrip, corrupt data, and failure tests
tests/browser/test_todo.py  # browser acceptance for keyboard, reload, and viewport
```

**Structure Decision**: Keep a small static site at repository root. Separate
pure state and persistence from DOM updates so unit tests remain fast and the
browser boundary has a focused acceptance check.

## Interfaces

- `src/tasks.mjs` exports `MAX_TASK_LENGTH`, `createTask(text, id)`,
  `toggleTask(tasks, id)`, `removeTask(tasks, id)`, and `countRemaining(tasks)`.
  State functions return a new array and do not mutate the supplied collection;
  `createTask` throws `TypeError` for invalid text or ID.
- `src/storage.mjs` exports `STORAGE_KEY`, `loadTasks(getStorage)`, and
  `saveTasks(getStorage, tasks)`. `getStorage` is a zero-argument function so
  even reading `window.localStorage` happens inside the guarded operation. Load
  returns `{ tasks, warning }`; save returns `{ ok, warning }`. Warning codes
  are `corrupt-data` and `storage-unavailable`.
- `src/app.js` owns DOM access, event listeners, safe node creation using
  `textContent`, current in-memory tasks, and the single polite status region.

## Risks and Mitigations

- Browser storage can be disabled or throw: catch both obtaining `localStorage`
  and calling its methods; keep the in-memory list usable and show a persistent
  warning that it may not survive reload.
- Saved data can be corrupt or from an incompatible future schema: validate the
  complete envelope before rendering; recover to a usable empty list and report it.
- User text can resemble markup: render only as text, never via `innerHTML`.
- A direct `file:` launch may not preserve state consistently: document and use
  localhost/static HTTP serving for persistence verification.

## Verification Strategy

1. Add unit tests for a behavior before the matching module; run `node --test`
   and confirm failure is due to the missing behavior, not test setup.
2. Implement the smallest behavior and rerun the focused test, then all unit tests.
3. Run `python tests/browser/test_todo.py` against a local server for add,
   validation, toggle, remove isolation, reload, keyboard operation, and 360 px
   layout.
4. Confirm browser console has no uncaught errors and no task text is sent in
   outgoing requests.

## Complexity Tracking

No constitution exceptions. No framework, backend, or external application
dependency is justified by the requested single-list behavior.
