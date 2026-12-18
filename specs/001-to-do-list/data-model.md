# Data Model: To-Do List

## Task

One plain-text item in the user's list.

| Field | Type | Required | Constraint |
|---|---|---:|---|
| `id` | string | yes | Stable, non-empty, unique within the task list; generated when created |
| `text` | string | yes | Trimmed, non-empty, at most 200 Unicode code points |
| `completed` | boolean | yes | Starts `false`; toggles without removing the task |

### Operations and transitions

```text
absent --create valid text--> incomplete --toggle--> complete
                                      ^                 |
                                      └-----toggle------┘
incomplete or complete --remove--> absent
```

- Create rejects text that is empty after trimming or longer than 200 Unicode
  code points; valid tasks append to the end.
- Toggle and remove find a task by ID. If the ID does not exist, return an
  unchanged collection.
- A successful operation returns a new array; it does not mutate the input
  array or its unrelated task records.
- Remaining count is derived as the number of tasks with `completed === false`.

## Task List

An ordered array for one browser profile and origin. New tasks append. Toggle
and removal preserve the relative order of all remaining tasks.

## Persisted Envelope

Storage key: `todo-list:v1`

```json
{
  "version": 1,
  "tasks": [
    { "id": "opaque-id", "text": "Позвонить врачу", "completed": false }
  ]
}
```

- Missing key is a normal empty list.
- Version must be the integer `1` and tasks must be an array.
- Each task must have a string ID, valid trimmed text, and boolean completion.
- IDs must be unique. Extra properties are ignored when normalizing a valid
  record; required properties are never inferred.
- Malformed JSON, unsupported versions, malformed task fields, and duplicate
  IDs recover to an empty in-memory list and a visible warning.
- Storage access/read/write exceptions do not stop the current page session.
  Failed writes keep the in-memory change and report that it may not survive a
  reload.

## Derived UI State

- Remaining count: number of incomplete tasks; not stored separately.
- Empty state: shown when the task array is empty; not stored separately.
- Persistence warning: set when storage read or write cannot be trusted; it is
  session UI state, not part of the task envelope.
