# Implementation Plan: Списки задач по дням

**Branch**: `master` (текущая ветка Git) | **Feature**: `002-daily-task-lists` | **Date**: 2026-12-18 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/002-daily-task-lists/spec.md`

## Summary

Добавить календарную навигацию и независимые списки задач для каждого дня,
сохранив существующие действия, русский интерфейс, локальность данных и
совместимость с уже сохранённым списком `todo-list:v1`. На статической странице
календарные операции и переходы состояния задач будут чистыми
модулями, а локальная история — нативной IndexedDB без runtime-зависимостей.
Старый список один раз импортируется на местную дату открытия страницы,
в которой завершился переход. Исходная запись сохраняется для восстановления.

## Technical Context

**Language/Version**: HTML/CSS и нативные JavaScript ES modules; Node.js 22+ для тестов  
**Primary Dependencies**: Нет runtime-зависимостей; Python Playwright + Chromium только для browser acceptance  
**Storage**: Native IndexedDB database `todo-list`, schema version `1`, stores `days` and `meta`; legacy `localStorage` key `todo-list:v1` is read once for migration  
**Testing**: Node built-in `node:test`; Python Playwright browser suite against `http://127.0.0.1:4173/`  
**Target Platform**: Современные desktop и mobile браузеры с JavaScript и IndexedDB  
**Project Type**: Static web application  
**Performance Goals**: Initial load and date switching must show the selected day after the corresponding local read/transaction; no network round trip or full-page reload is introduced  
**Constraints**: Task data remains origin-local; no accounts, backend, sync, runtime packages, build step, task text over 200 Unicode code points, or horizontal overflow at 360 px  
**Scale/Scope**: One user's history of day-keyed ordered task arrays per browser profile and origin; no named multiple lists within one day  

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Gate | Result |
|---|---|---|
| Keep the task flow small | Date navigation is a compact control group; add, complete, remove remain on one page | PASS |
| Keep personal data local | IndexedDB and legacy localStorage are same-origin browser storage; no task-content requests | PASS |
| Make every action accessible | Native date input, labeled buttons, form separation, visible focus, live announcements, non-color completion cue | PASS |
| Verify behavior before implementation | Unit tests for dates/records and browser tests for real IndexedDB, migration, keyboard, reload and failure paths are planned RED before implementation | PASS |
| Prefer the platform | Native IndexedDB, `input[type=date]`, `Intl.DateTimeFormat`, browser APIs and Node test runner; no wrapper library | PASS |
| Product boundaries | Constitution 1.1.0 now permits one local task list per calendar day while excluding named lists, sync and collaboration | PASS |

No gate violation or complexity exception is required.

## Phase 0: Research

See [research.md](research.md) for decisions, alternatives, evidence links, and
the verification affordance. The resolved choices are:

1. Use `todo-list` IndexedDB with `days` keyed by canonical date and `meta` for
   the one-time legacy migration marker.
2. Treat `transaction.complete` as the write success boundary; preserve memory
   state and show a session-only warning on access, transaction, blocked, or
   close failures.
3. Keep `YYYY-MM-DD` as a calendar key, derive local “today” from local date
   components, and never recalculate saved keys from timestamps.
4. Load only the selected day. Apply each mutation to the latest record for that
   date inside one `readwrite` transaction, so independent actions from two tabs
   can both survive. Retain visited lists and unsaved edits in memory for fallback.
5. Verify calendar and validation logic in Node and use Chromium for real
   database transactions, concurrency and fault injection.

## Phase 1: Design and Contracts

- [Data model](data-model.md): canonical date keys, task/day records, IndexedDB
  stores, migration transaction, derived UI state, and validation boundaries.
- [UI contract](contracts/ui.md): date controls, date labels, draft/focus rules,
  persistence feedback, keyboard behavior, and privacy boundary.
- [Quickstart](quickstart.md): commands and runnable acceptance scenarios for
  navigation, migration, failures, midnight, accessibility, and privacy.
- [Research](research.md): native API and calendar decisions used by this plan.

## Project Structure

### Spec Kit artifacts

```text
specs/002-daily-task-lists/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/ui.md
├── checklists/requirements.md
└── tasks.md                  # Phase 2 output of /speckit.tasks
```

### Application files

```text
index.html                    # date navigation and existing task landmarks
styles.css                    # date controls, date label, responsive/focus states
src/dates.mjs                 # validated date keys, local today, calendar arithmetic, labels
src/tasks.mjs                 # existing pure task transitions and validation
src/storage.mjs               # existing legacy localStorage validator/adapter
src/day-storage.mjs           # IndexedDB open/read/write, migration, normalization
src/app.js                    # async store bootstrap, selected date, rendering and events
tests/dates.test.mjs          # date parsing, leap/year boundaries and labels
tests/tasks.test.mjs          # existing task transition suite, unchanged semantics
tests/storage.test.mjs        # legacy envelope and storage failure suite
tests/day-storage.test.mjs    # pure day-record validation
tests/browser/test_todo.py    # existing and new end-to-end date/IndexedDB/UI scenarios
```

**Structure Decision**: Keep the small static site at repository root. Add one
pure calendar module and one persistence module so `app.js` coordinates the
selected day without owning schema validation or date arithmetic. Keep the old
`storage.mjs` adapter because it is the compatibility boundary for the existing
localStorage envelope. Export the existing task-array normalizer from that
module and use it in both the version-1 reader and the IndexedDB adapter.

## Interfaces

### `src/dates.mjs`

```text
export const MIN_DATE_KEY = '0001-01-01';
export const MAX_DATE_KEY = '9999-12-31';
export function parseDateKey(value); // -> { year, month, day }, throws TypeError
export function formatDateKey(year, month, day); // -> string, throws TypeError
export function getLocalDateKey(now = new Date()); // -> YYYY-MM-DD
export function addDays(dateKey, amount); // -> YYYY-MM-DD, throws at range edge
export function formatDateLabel(dateKey, locale = 'ru-RU'); // -> Russian label
```

`parseDateKey` accepts only the canonical four-digit form and a real calendar
date. `addDays` uses calendar components and handles leap days and year/month
boundaries without adding a local 24-hour timestamp. Formatting a saved date uses
UTC only as a display/arithmetic intermediary, never as the source of “today”.

### `src/day-storage.mjs`

```text
export const DATABASE_NAME = 'todo-list';
export const DATABASE_VERSION = 1;
export const DAY_STORE = 'days';
export const META_STORE = 'meta';
export const MIGRATION_KEY = 'legacy-localstorage-v1';

openDayStore({ getIndexedDB, getLegacyStorage, openedDate })
  -> Promise<{ db, warning }>
normalizeDayRecord(record) -> { date, tasks } or throws TypeError
readDay(db, dateKey) -> Promise<{ tasks, warning }>
changeDay(db, dateKey, change) -> Promise<{ tasks, warning }>
```

`warning` is `null`, `corrupt-data` or `storage-unavailable`. `db` is an
`IDBDatabase` or `null`. Failed initialization closes the connection and
uses page-wide session-only mode until reload; no user edits write partial days
that could suppress an otherwise retryable import.
The [data model](data-model.md) defines migration and recovery. A corrupt day
does not affect reading other days. Observe `versionchange` and unexpected
connection closure so subsequent actions can use the session fallback.

`change` has one of three shapes: `{ type: 'add', task }`,
`{ type: 'set-completed', id, completed }`, or `{ type: 'remove', id }`.
For each change, read and validate the latest list for the requested date in
the same transaction as the write. Append by stable ID, set the intended
completion state, or remove by ID. An already applied change is a no-op.
Reuse the existing pure toggle only when completion needs to change. A
non-empty list uses `put({ date, tasks })`; an empty list uses `delete(date)`.
Never overwrite a corrupt record. `tasks` is the resulting array on commit or
`null` when the mutation fails. A durable success requires `complete`.

### `src/app.js`

The controller owns:

- `selectedDate`, a cache of day arrays returned by `readDay`, and the
  session-only arrays described in the [data model](data-model.md);
- initial local-date selection on every page load and fresh local-date calculation
  for the «Сегодня» action;
- three day-navigation button handlers and one task-form handler;
- rendering via `textContent`, date labels, selected-day count/empty state, and
  one polite status region;
- a pending mutation for the captured date and intended action. Disable other
  mutations until it settles while leaving navigation available. Use a read
  sequence counter to ignore late results for superseded date selections;
- clear the submitted draft and set focus synchronously with the accepted action.
  Later transaction results update only their captured day; preserve any new
  draft and navigation focus. If that day has been reselected, render the settled
  result rather than an earlier read. Refresh on focus/visibility/pageshow unless
  local session-only edits take priority;
- focus restoration after date changes, toggle, remove, final deletion, and
  keyboard-only navigation;
- session-only fallback when the database cannot be used, without replacing a
  corrupt new store with the legacy localStorage value.

## Implementation Sequence

The `/speckit.tasks` phase will turn these slices into checked tasks. Each slice
must add its behavioral test and observe the expected failure before its
production code, as required by the constitution.

### Slice 1 — Calendar primitives

Add `src/dates.mjs` and `tests/dates.test.mjs`. Cover exact key validation,
whitespace/format rejection, invalid month/day, 31 December → 1 January,
non-leap and leap February, minimum/maximum year boundaries, local component
extraction, Russian labels, and no fixed-24-hour arithmetic across DST.

### Slice 2 — IndexedDB records and migration

Write `tests/day-storage.test.mjs` for record validation, duplicate IDs and
invalid dates. Add browser tests for empty-day deletion, denied/blocked opens,
write aborts, authority of new records, successful and interrupted migration, and
concurrent tabs before implementing those behaviors in `src/day-storage.mjs`.
Keep `tests/storage.test.mjs` covering the old `todo-list:v1` validator.

### Slice 3 — Page shell and date controls

Extend `index.html` with a labeled navigation group, dynamic full-date label,
previous/next/Today buttons, a separate date form, and loading/error landmarks.
Extend `styles.css` without removing existing task-row cues, visible focus,
reduced-motion handling, or mobile stacking. Extend the browser harness with
semantic control and 360/1280 overflow checks before wiring behavior.

### Slice 4 — Async app controller and per-day behavior

Write browser tests for two-day isolation, previous/next navigation, Today, draft
preservation, keyboard focus, empty-day copy, and storage warnings first. Then
update `src/app.js` to await `openDayStore` and `readDay`, render the selected day,
handle date navigation, preserve drafts, and route add/toggle/remove through the
selected date. Prevent overlapping writes in one page, keep in-memory changes
after failed writes, announce date changes, and preserve existing task behavior.

### Slice 5 — Migration, time changes, and release verification

Add browser scenarios for a ten-task legacy envelope, repeat reloads without
duplicates, valid day data taking priority, corrupted day data not falling back,
blocked IndexedDB, interrupted writes, midnight/date-boundary cases, timezone
change, request privacy, and no page errors. Update the old browser expectations
for the dynamic date heading. Run the full unit suite and browser suite through
the quickstart server, then review every FR/SC against the specification and
scenarios in the quickstart.

## Verification Strategy and Budget

| Claim | Evidence owner | Minimum evidence |
|---|---|---|
| Date keys and neighboring-day arithmetic are correct | `tests/dates.test.mjs` | Unit cases for canonical validation, leap/year edges, local “today”, DST-safe transitions |
| Day records preserve isolation, order, and task semantics | `tests/day-storage.test.mjs` + browser suite | Normalization cases, 30 days with 10 tasks each, reload comparison, and two tabs mutating the same day |
| Legacy migration happens once and cannot duplicate or lose tasks on retry | Playwright | Ten legacy tasks, two reloads, two simultaneous first opens, interruption/retry, marker and old-key assertions |
| New storage failures keep the current session usable | Playwright | Open/read/write/abort/blocked failures, two-day return, stale read after navigation, visible warning |
| The UI is understandable and accessible | browser suite + manual quickstart note | Named controls, keyboard flow, focus, live announcements, 360/1280 overflow |
| Data stays local | browser request capture | No task content in outgoing requests; no backend or runtime dependency |

Chromium tests use actual IndexedDB, including a forced abort after request
success. Manual verification covers native date-picker presentation and
assistive-technology speech. See the [quickstart](quickstart.md) for setup.

## Risks and Mitigations

- **IndexedDB unavailable or denied**: use a session-only list and a persistent
  warning. Use legacy tasks in memory only after confirming an eligible fresh
  store, reading valid legacy data and attempting the import.
- **Transaction request succeeds then transaction aborts**: announce success only
  after `complete`; keep the in-memory snapshot and report the write failure.
- **Two tabs import legacy data concurrently**: recheck the migration marker in
  the same `readwrite` transaction as the day count, imported tasks and marker;
  persist adoption of existing days even when the marker is missing. Handle
  `blocked` and `versionchange` by closing/reporting the connection.
- **Corrupt new day data**: validate the selected record, warn and let that date
  work in memory while preserving its stored record and access to other dates.
- **Midnight or timezone transition**: keep the selected key stable while the
  page is open, recompute the “Today” marker on interaction or return to the page,
  and use calendar arithmetic for adjacent dates.
- **Async writes race with navigation**: capture the date at the action boundary;
  settle the original day without overwriting another date's list, draft or focus.

## Post-design Constitution Check

| Principle | Design review | Result |
|---|---|---|
| Keep the task flow small | One page, one selected day, compact navigation; no named sublists | PASS |
| Keep personal data local | IndexedDB/localStorage only; Playwright request assertions retained | PASS |
| Make every action accessible | Separate labeled forms, native controls, focus restoration, live date/error status, reduced motion | PASS |
| Verify behavior before implementation | Date/storage unit red-green slices precede app integration; browser tests cover real database | PASS |
| Prefer the platform | Native IndexedDB and date input; no wrapper, server, or production dependency | PASS |
| Product boundaries and governance | Constitution 1.1.0 records the daily-list expansion and feature-specific artifacts | PASS |

No unresolved `NEEDS CLARIFICATION` items remain and no constitution exception is
recorded.

## Complexity Tracking

No violations. The additional date module, IndexedDB adapter, and migration marker
are the smallest boundaries that keep date arithmetic, persistence, and DOM
coordination independently testable; a server, database wrapper, or framework is
not needed.
