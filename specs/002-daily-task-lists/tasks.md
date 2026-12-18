---
description: "Implementation tasks for daily task lists"
---

# Tasks: Списки задач по дням

**Input**: Design documents from `/specs/002-daily-task-lists/`  
**Branch**: `master` (feature context `002-daily-task-lists`)

**Prerequisites**: `spec.md`, `plan.md`, `research.md`, `data-model.md`, `contracts/ui.md`, `quickstart.md`  
**Tests**: Required by Constitution IV: write behavioral tests and observe them fail before implementing each behavior. Run both `node --test` and the Playwright browser suite for the relevant slices.

## Format and paths

Each task follows `- [ ] Tnnn [P?] [Story?] Description with exact path(s)`.
`[P]` means the task uses files independent of other unfinished tasks. `[USn]`
maps to the corresponding story in `spec.md`. All application paths are rooted
at the repository root; no package, build step, or runtime dependency is required.

## Phase 1: Setup

**Purpose**: Provide reusable browser-test controls for deterministic calendar and multi-tab checks.

- [X] T001 Add Playwright helpers in `tests/browser/test_todo.py` for fixed local time using `page.clock.set_fixed_time`, timezone-aware contexts, two pages sharing one context, and `page.wait_for_function("document.documentElement.dataset.appReady === 'true'")`; verify the existing browser suite still passes. Set `data-app-ready="true"` only after initial storage loading and selected-day rendering in T009.

---

## Phase 2: Foundational

**Purpose**: Establish validated calendar keys and share the existing legacy task validation before story work.

- [X] T002 [P] Add `tests/dates.test.mjs` for canonical keys `YYYY-MM-DD`, supported years `0001`–`9999`, real Gregorian dates, leap years, month/year rollover, range overflow, local date extraction, and Russian labels; run `node --test tests/dates.test.mjs` and confirm the new imports/assertions fail before implementation.
- [X] T003 Implement `src/dates.mjs` exports `parseDateKey`, `formatDateKey`, `getLocalDateKey`, `addDays`, and `formatDateLabel`; keep persisted values as `YYYY-MM-DD`, reject invalid dates and range overflow, and use civil-day arithmetic rather than fixed local timestamp increments. Run `node --test tests/dates.test.mjs` to pass T002.
- [X] T004 [P] Add `tests/storage.test.mjs` coverage for exporting a task-array normalizer that rejects an empty/invalid array, duplicate IDs, non-boolean `completed`, empty trimmed text, and text longer than 200 Unicode code points while accepting valid legacy tasks; run `node --test tests/storage.test.mjs` and confirm the new export assertion fails first.
- [X] T005 Export `normalizeTaskArray(tasks)` from `src/storage.mjs` and make the existing `todo-list:v1` envelope loader reuse it without changing legacy recovery behavior. Preserve these data-model constraints verbatim: `id` is “Stable, non-empty, unique within the day list”; `text` is “Trimmed, non-empty, at most 200 Unicode code points”; `completed` is a boolean. Run `node --test tests/storage.test.mjs` and `node --test`.

**Checkpoint**: Date-key and legacy-task primitives are validated before IndexedDB and UI work begins.

---

## Phase 3: User Story 1 - Вести отдельный список выбранного дня (Priority: P1) — MVP core

**Goal**: Store and edit each day's ordered task list independently while preserving the existing task actions.

**Independent Test**: In Chromium, create lists under two distinct date keys, add two tasks to each, complete and remove tasks in one date, and verify the other date's IDs, texts, order, and completion states remain unchanged. Reload and verify both records and the selected day's count/empty state.

### Tests for User Story 1

- [X] T006 [P] [US1] Add `tests/day-storage.test.mjs` cases for `normalizeDayRecord(record)`: accept a canonical date and valid ordered tasks; reject impossible or noncanonical dates, malformed fields, duplicate IDs, empty trimmed text, and more than 200 Unicode code points. Run `node --test tests/day-storage.test.mjs` and confirm the missing module/API assertions fail.
- [X] T007 [P] [US1] Add Chromium cases in `tests/browser/test_todo.py` for IndexedDB v1 opening with `days` and `meta` stores, day CRUD, two-date isolation, insertion order, completion toggle/reversal, single-item deletion, last-item deletion, empty-day reads, and persistence after reload. Include the SC-002 matrix of 30 dates × 10 tasks and assert add/toggle/reverse/remove preserve all unrelated IDs, texts, order, dates, and states in every case; reload after the full matrix and compare all 30 records. Verify task text is absent from outgoing requests. Run targeted tests and confirm they fail before production behavior exists.

### Implementation for User Story 1

- [X] T008 [US1] Implement `src/day-storage.mjs` with `openDayStore({ getIndexedDB, getLegacyStorage, openedDate })` to open/create the `todo-list` IndexedDB v1 database and `days`/`meta` object stores, plus `normalizeDayRecord(record)`, `readDay(db, dateKey)`, and atomic `changeDay(db, dateKey, change)`. In this story, `openDayStore` establishes the database and returns its connection; T014 adds the legacy transition to the same API. Keep `date` as canonical `YYYY-MM-DD`, year `0001`–`9999`; `id` stable/non-empty/unique within a day; `text` trimmed/non-empty/at most 200 Unicode code points; and `completed` boolean. Perform read, validation, reducer, put/delete in one transaction and resolve writes only on `complete`; adding an existing ID, setting completion to its current value, or toggling/removing a missing ID are no-ops that do not write. Never overwrite a corrupt record. Run T006–T007 and `node --test`.
- [X] T009 [US1] Integrate current-day loading and CRUD in `src/app.js`, `index.html`, and `styles.css`: select local today at page load, show the full selected date, render only that date's ordered tasks/count/empty prompt, route add/toggle/remove through `changeDay`, retain safe literal task rendering and existing task limits, keep the screen usable while a selected day loads, and set `document.documentElement.dataset.appReady = 'true'` only after initial storage loading and selected-day rendering finish. Run the Story 1 browser tests and `node --test`.

**Checkpoint**: Current-day tasks work and persistence at any date key is isolated; previous and future dates become reachable in the next story.

---

## Phase 4: User Story 2 - Переходить между планами разных дней (Priority: P1)

**Goal**: Let users navigate by one day, open a chosen date directly, and return to today's local date without losing the task draft.

**Independent Test**: Use keyboard and pointer to move previous/next across month, year, and leap-day boundaries; open a distant date directly; return with «Сегодня»; submit a task draft and verify it is assigned to the date visibly selected at submission. Invalid dates preserve the previous selection, list, and draft.

### Tests for User Story 2

- [X] T010 [P] [US2] Add `tests/browser/test_todo.py` scenarios for previous/next day, `31 декабря → 1 января`, leap/non-leap February, «Сегодня», preserved task draft, Russian full-date label, and keyboard focus/announcements; run them to confirm failure before UI changes.

### Implementation for User Story 2

- [X] T011 [US2] Add the labeled date-navigation group with «Предыдущий день», «Сегодня», «Следующий день» in `index.html`, responsive/focus styling in `styles.css`, and handlers in `src/app.js` for previous/next and fresh local-date «Сегодня». Disable previous at `0001-01-01` and next at `9999-12-31`; keep the task draft through date changes, ignore stale asynchronous reads, retain focus on a meaningful control, and announce the selected full date. No direct date form is present. Run T010, the complete browser suite, and `node --test`.

**Checkpoint**: Users can navigate to any past/future date and independently edit its list.

---

## Phase 5: User Story 3 - Сохранить историю и существующие задачи (Priority: P1)

**Goal**: Migrate the old list once, keep saved history authoritative, and keep the page useful and honest when reads or writes fail.

**Independent Test**: Seed the old `todo-list:v1` envelope with 10 valid tasks and mixed completion states in a fresh browser context. Verify one-time import on the opening local date, preserved identity/order/state, no duplication after two reloads or simultaneous first opens, and no fallback to the old list when new storage is authoritative or unreadable.

### Tests for User Story 3

- [X] T012 [US3] Add Chromium cases in `tests/browser/test_todo.py` for valid legacy import of 10 tasks with mixed completion, empty/missing legacy data, preserved original localStorage entry, repeat reload without duplicates (including a second reload on the next local date), import on the captured local opening date, two simultaneous first opens, and a day record created between initial inspection and migration commit; assert IDs/order/state are preserved and existing day data wins. Run them and confirm failure before migration code.
- [X] T013 [US3] Add Chromium cases in `tests/browser/test_todo.py` for IndexedDB open/read denial, migration transaction abort/retry, write abort after request success, malformed legacy data, corrupt day data, and edits across two dates after storage becomes unavailable; assert warnings, session-only behavior, reload boundary, and that corrupt/legacy records are never silently overwritten or substituted. Run them and confirm failure before recovery code.

### Implementation for User Story 3

- [X] T014 [US3] Extend `openDayStore({ getIndexedDB, getLegacyStorage, openedDate })` in `src/day-storage.mjs` with initialization/migration using one transaction over `days` and `meta`: import only after a successful read proves no marker and no day records; recheck both marker and day count before commit; atomically store imported tasks and marker; retain `todo-list:v1`; only use validated legacy tasks in memory after a second successful check confirms the database remains empty. On unreadable storage, do not present legacy data as authoritative. Run T012 and `node --test`.
- [X] T015 [US3] Implement read/write/corruption recovery in `src/day-storage.mjs` and `src/app.js`: after a failed mutation retain the intended resulting task array in that date's in-memory cache across date changes; show a persistent session-only warning until reload; keep corrupt date records intact and that date's edits in memory; retain access to other valid dates; and prevent fallback snapshots from overwriting IndexedDB. Run T013, all Story 1–3 browser tests, and `node --test`.

**Checkpoint**: Existing tasks migrate once, day history remains the source of truth, and failures preserve recoverable data with a clear warning.

---

## Phase 6: User Story 4 - Понимать поведение при смене дня (Priority: P2)

**Goal**: Keep the explicitly selected date stable across midnight while refreshing the meaning of «Сегодня» and never moving tasks automatically.

**Independent Test**: Freeze local time just before midnight, open and edit today's list, advance across midnight without reloading, and verify the date/draft remain while the «Сегодня» marker refreshes. Press «Сегодня» and verify the new local date; reload and verify no tasks moved. Repeat around DST and after changing timezone in the same browser context.

### Tests for User Story 4

- [X] T016 [P] [US4] Add `tests/browser/test_todo.py` clock/timezone scenarios for midnight without reload, «Сегодня» after midnight, reload into the new local day, no automatic task transfer, unchanged saved date keys after timezone override, `America/New_York` spring/fall DST, and stale Today labels on focus/visibility/pageshow; run them to confirm failure.

### Implementation for User Story 4

- [X] T017 [US4] Update `src/app.js` to recompute current-day status on interaction, focus, `pageshow`, and visible `visibilitychange` without changing `selectedDate`, task draft, or saved keys. Calculate «Сегодня» at click time; keep reload startup on local today and do not copy/move prior-day tasks. Run T016, date unit tests, the complete browser suite, and `node --test`.

**Checkpoint**: The selected date remains explicit across clock/timezone changes; Today and reload use the current local date.

---

## Phase 7: Polish & Cross-Cutting Concerns

**Purpose**: Verify the feature across accessibility, responsive layout, privacy, and the documented acceptance path.

- [X] T018 Verify keyboard names, visible focus, live date/status announcements, non-color completion cue, and no horizontal overflow at 360 px and 1280 px in `tests/browser/test_todo.py`; assert toggle retains focus on its checkbox and removing a row focuses the next checkbox, previous checkbox if it was last, or task input if the list is empty. Verify reduced-motion styling; add targeted regressions in that file for unmet contract items and run the affected tests.
- [X] T019 Run `node --test` and `python tests/browser/test_todo.py` against the server command in `specs/002-daily-task-lists/quickstart.md`; verify all date, migration, failure, task, keyboard, responsive, reload, and privacy assertions pass. Include two pages in one browser context mutating the same date; assert both independent additions survive without lost updates. Review every FR-001–FR-017 and SC-001–SC-007 in `specs/002-daily-task-lists/spec.md` against its implementation and test evidence; update `specs/002-daily-task-lists/quickstart.md` only where implemented controls or commands differ.

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies. T001 provides deterministic browser controls used by later stories.
- **Foundational (Phase 2)**: Depends on setup. T002/T004 tests precede T003/T005 implementations; this phase blocks all stories.
- **User Stories**: US1 follows foundation; US2 follows US1's selected-day screen and storage; US3 follows the day-store API from US1; US4 follows US2's date controls. Story phases are sequenced to keep shared `src/app.js`, `src/day-storage.mjs`, and `tests/browser/test_todo.py` changes conflict-free.
- **Polish (Phase 7)**: Depends on all four desired stories.

### User Story Dependencies

- **US1 (P1)**: Depends on foundational date and legacy-task validators; creates the day persistence API and current-day UI.
- **US2 (P1)**: Depends on US1's date-keyed records and current-day UI; adds navigation controls and draft-safe selection.
- **US3 (P1)**: Depends on US1's day-store API; can be implemented before or after US2 once shared browser test edits are coordinated.
- **US4 (P2)**: Depends on US2's Today/date-selection UI and US1's persistent day keys.

### Parallel Opportunities

- T002 and T004 can run in parallel because they touch separate test files.
- T006 and T007 can run in parallel because they cover pure validation and browser IndexedDB behavior in separate files.
- T012 and T013 are separate migration and recovery test scenarios but both edit `tests/browser/test_todo.py`; run sequentially in one worktree or split by test files first.
- T016 can run independently of non-clock UI polish once US2 controls exist.
- No two production tasks touching the shared `src/app.js` or `src/day-storage.mjs` should run simultaneously.

### Parallel Example: Foundation

```text
Task: T002 add calendar-key tests in tests/dates.test.mjs
Task: T004 add legacy task-array normalization tests in tests/storage.test.mjs
```

### Parallel Execution Examples per User Story

- **US1**: After T001 and T003/T005 are ready, run T006 and T007 concurrently: they touch `tests/day-storage.test.mjs` and `tests/browser/test_todo.py`. Then run T008, followed by T009.
- **US2**: T010 is the only test-authoring task and must finish before T011. There is no safe intra-story parallel pair because both test and implementation exercise shared selected-date behavior; keep them sequential.
- **US3**: Run T012 then T013 because both extend `tests/browser/test_todo.py`. After both test sets fail as expected, implement T014 then T015; both touch the shared day-store/app behavior and must remain sequential.
- **US4**: Run T016 before T017. The rollover browser tests and the controller implementation are a test-first pair, so there is no safe intra-story parallel pair.

Across stories, do not parallelize phases that edit `tests/browser/test_todo.py`, `src/app.js`, or `src/day-storage.mjs`; the file-level overlap is greater than any nominal story independence.

## Implementation Strategy

### MVP Scope

The smallest user-visible MVP is **US1 + US2**: an isolated current-day list is not useful as a daily-list feature until users can reach another date and return to Today. Complete Setup + Foundation, then US1, then US2; stop and validate two-day isolation, persistence, previous/next navigation, Today, draft retention, and keyboard navigation.

### Incremental Delivery

1. Complete Setup + Foundation and verify calendar/legacy validation.
2. Deliver US1 per-day CRUD and persistence; verify isolation.
3. Deliver US2 date navigation; verify the daily-list MVP end-to-end.
4. Deliver US3 legacy migration and failure recovery.
5. Deliver US4 midnight/timezone behavior.
6. Complete cross-cutting checks from `quickstart.md`.

## Notes

- Every user-story phase writes and observes its behavioral tests failing before implementation, as required by Constitution IV.
- `[P]` means separate files and no dependency on unfinished work; shared browser-suite edits are not marked parallel.
- Data-model validation values are repeated in the owning task descriptions so implementers do not infer constraints.
- Commit after each independently verified task or coherent task group; no implementation or tests are performed by generating this checklist.
