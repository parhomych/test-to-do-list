# Implementation Review Checklist: To-Do List

**Purpose**: Release review against the feature contract and measurable outcomes  
**Feature**: [spec.md](../spec.md)  
**Run guide**: [quickstart.md](../quickstart.md)

## Task behavior

- [ ] A first-time user can add one task in under 10 seconds without instructions.
- [x] A valid task is trimmed, appended once, shown incomplete, and the entry field clears.
- [x] Empty and whitespace-only input creates no task and announces a useful message.
- [x] The 200-Unicode-code-point boundary is enforced consistently, including Unicode input.
- [x] Enter and the visible add control submit the same form.
- [x] Completion can be toggled both directions while the row remains visible.
- [x] Removing one task leaves every other task's text, order, and completion state unchanged.
- [x] In a 10-task list, completing or removing one selected item leaves the other nine unchanged.
- [x] Removing the final task restores the empty prompt.
- [x] Task text that resembles markup is displayed literally.

## Persistence and recovery

- [x] Add, toggle, and remove changes are restored after reload at the same origin/profile.
- [x] Stable IDs, task order, text, and completion state are restored.
- [x] Missing storage shows the normal empty state.
- [x] Malformed JSON, incompatible version, invalid fields, and duplicate IDs do not crash the page.
- [x] Blocked reads or writes leave the page usable and communicate the persistence limitation.

## Accessibility and responsive layout

- [x] Form label, checkbox names, and remove button names identify their purpose and task.
- [x] Keyboard-only flow reaches and activates every action with visible focus.
- [x] Completion is distinguishable without color alone.
- [x] Live feedback is announced politely; reduced-motion preference is respected.
- [x] At 360 px and 1280 px, primary controls remain usable with no horizontal page overflow.

## Privacy and runtime

- [x] No task content is sent in any outgoing request.
- [x] No uncaught browser errors occur in primary flows.
- [x] `node --test` exits with zero failures.
- [x] `python tests/browser/test_todo.py` exits with code 0 against the documented local server.

## Notes

All automated checks above were observed in the final Node and Playwright runs.
SC-001's 10-second outcome has not been measured with an actual first-time user;
the form is a single, labeled action, but this remains a manual usability check.
