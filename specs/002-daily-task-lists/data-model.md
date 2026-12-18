# Data Model: Списки задач по дням

## Календарная дата

`date` is the stable key of a day list and is not a timestamp or a task deadline.

| Field | Type | Required | Constraint |
|---|---|---:|---|
| `date` | string | yes | Canonical `YYYY-MM-DD`; year `0001`–`9999`, valid month and day for that year |

The key is compared lexically, so `2026-12-18` sorts before `2026-12-19`.
The date displayed as “today” is built from the device's local calendar
components. A saved key is never recomputed from a timestamp after a timezone
change.

### Date operations

- `formatDateKey(year, month, day)` returns a zero-padded key or throws for an
  impossible date.
- `parseDateKey(value)` returns `{ year, month, day }` only for the exact format
  and a real calendar date; it rejects overflow such as `2026-02-30`.
- `getLocalDateKey(now = new Date())` uses local year/month/day components.
- `addDays(dateKey, amount)` advances by calendar day and handles month, year,
  leap-day, and year-boundary changes without adding a fixed local timestamp.
- `formatDateLabel(dateKey, locale = 'ru-RU')` formats the calendar components
  in UTC only for deterministic text, for example `18 декабря 2026 г.`. The
  selected key, not the formatted label, is authoritative.

The implementation may use a UTC intermediate date for calendar arithmetic, but
the persisted value and all validation remain the date key. The supported range
keeps arithmetic within years `0001`–`9999`.

## Task

One plain-text item in exactly one day list.

| Field | Type | Required | Constraint |
|---|---|---:|---|
| `id` | string | yes | Stable, non-empty, unique within the day list |
| `text` | string | yes | Trimmed, non-empty, at most 200 Unicode code points |
| `completed` | boolean | yes | Starts `false`; toggles without removing the task |

The same text and the same task ID may appear on different dates because each
task belongs to one day record. Within one day, IDs remain unique. Existing
`createTask`, `toggleTask`, `removeTask`, and `countRemaining` semantics remain
unchanged.

### Task transitions

```text
absent --create valid text--> incomplete --toggle--> complete
                                      ^                 |
                                      └-----toggle------┘
incomplete or complete --remove--> absent
```

- A valid task appends to the end of the selected day's array.
- Toggle and remove preserve the order and records of every other task.
- Empty or whitespace-only text and text over 200 Unicode code points are
  rejected before a write is attempted.

## Day list

| Field | Type | Required | Constraint |
|---|---|---:|---|
| `date` | `CalendarDate` | yes | Same as the object-store key |
| `tasks` | `Task[]` | yes | Ordered; each ID unique within this date; may be empty in memory |

An empty day is represented by an absent persisted record. Deleting the last
task removes the day record; this does not affect neighboring dates or the
migration marker.

## Persisted IndexedDB records

The browser database is `todo-list`, schema version `1`.

### `days` object store

Key path: `date`.

```json
{
  "date": "2026-12-18",
  "tasks": [
    { "id": "opaque-id", "text": "Позвонить врачу", "completed": false }
  ]
}
```

Only records passing the complete date, task, code-point, and unique-ID checks
reach the UI. Unknown fields are ignored when a record is normalized.

### `meta` object store

Key path: `key`.

```json
{
  "key": "legacy-localstorage-v1",
  "status": "completed",
  "source": "legacy"
}
```

The marker is written only in the same successful transaction as a valid legacy
import or an explicit empty/no-legacy decision. `source` is one of `legacy`,
`empty`, or `existing-days`. A failed migration does not write the marker, so a
later load may retry it. The old `todo-list:v1` record is not deleted. An unknown
or malformed marker is a corruption warning, not permission to import again.

## Transition from the existing `localStorage` list

The previous format is:

```json
{
  "version": 1,
  "tasks": [
    { "id": "opaque-id", "text": "Позвонить врачу", "completed": false }
  ]
}
```

1. Open the new database. A rejected open does not prove that the database is
   fresh; do not read, show, or overwrite the legacy list as an authoritative
   fallback.
2. In one `readonly` transaction, read the migration marker and count day records.
   If the marker is `completed` or any day exists, the new store is authoritative:
   never import the old key again. Validate a day record when it is read; warn
   and omit corrupt content without falling back to the old list.
3. Only when the successfully-read database has no day records and no marker,
   read the old key through the existing validator. A missing old key is a valid
   empty decision. Valid old tasks target the local date captured at page load.
   A denied legacy read or malformed old data produces a warning and leaves the
   marker absent. Keep that page in session-only mode without writing day records,
   so a later reload can retry the old data instead of accidentally suppressing it.
4. In one `readwrite` transaction spanning `days` and `meta`, recheck the marker
   and count records. If either indicates an existing decision or day data, skip
   legacy import and write a `completed` marker with `source: existing-days` if
   one is not already present. Also preserve a decision to adopt existing days
   observed in step 2, even if they were deleted meanwhile. Otherwise, write the
   imported day if non-empty and the marker with `source: legacy` or `empty`.
   Concurrent first opens are serialized; only the first sees an empty database
   and imports the old tasks. Queue dependent requests from IDB callbacks without
   awaiting unrelated work inside an active transaction.
5. Resolve migration only when its transaction commits. On abort, re-read the
   authoritative database and use the committed outcome if available. If it is
   still empty with no marker, show the already-validated legacy tasks on the
   captured date in memory and keep the whole page in session-only mode. If the
   database cannot be opened or read, its authority is unknown: show an empty
   session-only list with a warning, preserving the old key for a later retry.

The assigned date is the local date captured when the page load that successfully
commits the transition began. A failed attempt leaves no partial marker or day;
a retry on a later page load uses that page's captured local date.

## Atomic per-day mutation

Each user change is a pure reducer over a task array. One `readwrite` transaction
reads the current record for the selected date, validates it, applies the
reducer, then writes the resulting record or deletes the day when no tasks remain.
Do not derive the persisted replacement from a stale UI snapshot. If the current
record is corrupt, reject the mutation without replacing it. Treat add-by-existing-
ID, setting the already-current completion state, and removing a missing ID as
no-ops. Resolve durable success only from `transaction.complete`. This prevents
concurrent tabs from losing unrelated mutations made to the same date.

Reload the selected record when the user revisits the date or returns to the
page so another tab's committed changes become visible without a background
sync service.

## Session fallback and corruption

Cache each successfully read date for this page. After a failed mutation retain
the intended change in that date's in-memory array; it must survive navigation.
An unavailable connection or failed write switches the page to session-only
mode for its remaining lifetime. Visited days use their cached arrays, new dates
start empty, and the warning explains that saved history could not be read.
Never save these fallback snapshots over the database or refresh them over local
edits. Reload is the retry boundary; it loads the last committed history.

A corrupt day record instead puts only that date into session-only mode with
an empty initial array and warning. Users may add and change tasks there in
memory, while its stored bytes remain intact and other valid dates remain
available. Unknown schema versions or invalid migration metadata require
page-wide session-only mode; do not repair them by importing legacy data.

## Derived UI state

- `selectedDate`: current in-memory `dateKey`; initialized from local date on
  every page load and recalculated by the «Сегодня» action.
- `tasksForSelectedDate`: the day record or an empty array while no record exists.
- `remainingCount`: incomplete tasks in the selected day only.
- `isToday`: `selectedDate === getLocalDateKey()` at render/visibility updates.
- `persistenceWarning`: session UI state, never part of a day record.
- `cache`: visited date arrays; session-only arrays take priority over new reads.
- `readSequence`: ignore asynchronous reads for superseded date selections;
  a completed mutation refreshes its captured date only if it is still selected.
- `loading`: prevents task mutation until the initial store open or a date read
  has resolved; date navigation remains available.
