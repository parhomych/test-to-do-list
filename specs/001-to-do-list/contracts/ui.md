# UI Contract: To-Do List

The site has no network API. This browser page is the user-facing contract.

## Page Semantics and Copy

- One primary heading: `Сегодня`.
- One form with a visible `Новая задача` label, a single-line task field, and a
  submit button named `Добавить задачу`.
- One ordered list of tasks.
- A remaining-task count and an empty-state prompt when there are no tasks.
- One polite live region for validation, saved-state recovery, and persistence
  warnings.

## Task Row

- Task text is rendered literally as text, including markup-looking input.
- A native checkbox toggles completion and has an accessible name identifying
  its task.
- A separate remove button has an accessible name identifying its task.
- Completed tasks remain in place and are distinguishable without color alone.
- Focus is visible on every actionable control.

## User Actions

| Action | Expected result | Saved effect |
|---|---|---|
| Add valid task | Trim text; append an incomplete row; clear input; update count | Persist the new envelope |
| Submit invalid text | Explain empty/length error; create no row | None |
| Toggle checkbox | Change only that task's completion state; keep row visible | Persist the new envelope |
| Remove task | Remove only that task; update count or empty prompt | Persist the new envelope |
| Reload | Restore valid saved order, IDs, and completion states | No mutation |

## Failure Behavior

- Missing storage key: show the normal empty state without an error.
- Corrupt or unsupported saved value: show a usable empty list and explain that
  the saved list could not be read.
- Storage access or write denied: preserve current-session operation and show
  that changes may not survive reload.
- Invalid task text: keep the form usable, state the length/required rule, and
  leave the list unchanged.

## Keyboard and Responsive Behavior

- Tab and Shift+Tab reach the input, add button, checkboxes, and remove buttons
  in visual order; Enter submits the form.
- No action depends on hover, pointer, or color perception.
- At 360 px width, all task text and controls remain usable without horizontal
  page scrolling. The desktop title/progress rail stacks above the task area.
- Respect `prefers-reduced-motion` for any action feedback.

## Privacy

Task content remains in browser storage and is never sent to a remote service.
