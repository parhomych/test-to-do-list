# Research: To-Do List

**Date**: 2026-12-18  
**Feature**: [spec.md](spec.md)

## Decisions

### Use a versioned origin-local record

- **Decision**: Save `{ "version": 1, "tasks": [...] }` under `todo-list:v1`
  using `localStorage`.
- **Rationale**: Reload persistence for the same browser profile is required,
  and one small task list does not need a server or database. Browser-local
  storage also satisfies the privacy boundary.
- **Alternatives**: `sessionStorage` ends with the browsing session; a server
  would add infrastructure and transmit personal text; IndexedDB is unnecessary
  for this small collection.
- **Caveat**: Storage may be unavailable or throw; parsed data must be validated
  before it reaches the UI.
- **Source**: [MDN: `Window.localStorage`](https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage)

### Serve from an HTTP origin

- **Decision**: Use localhost for development and browser acceptance.
- **Rationale**: Storage is origin-scoped and browsers do not guarantee
  consistent `file:` URL behavior.
- **Alternatives**: Opening the HTML file directly is simple but is not a
  portable way to verify reload persistence; a full server framework adds no
  value to a static page.
- **Source**: MDN local storage documentation above.

### Use native JavaScript modules and `node:test`

- **Decision**: Implement without runtime packages; test pure task and storage
  logic with Node's built-in test runner and browser behavior with Python
  Playwright.
- **Rationale**: This is a static single-page app. A native runner is sufficient
  for deterministic validation and state transition tests; Playwright covers
  keyboard, reload, and responsive behavior.
- **Alternatives**: A UI framework, bundler, or separate test framework would
  add dependencies and build steps without serving a requirement.
- **Sources**: [Node.js test runner](https://nodejs.org/api/test.html),
  [Playwright Python library](https://playwright.dev/python/docs/library).

## Resolved Questions

- There is no remote API; the browser-facing interaction contract is documented
  in [contracts/ui.md](contracts/ui.md).
- The saved format is versioned and validated; malformed or unknown formats
  cannot crash rendering.
- Persistence applies only to the same browser profile and origin. Private
  sessions, cleared data, quotas, or privacy settings may remove or block it.
- The UI language is Russian, per the design brief.

## Open Questions

None block implementation. The support target is current desktop and mobile
browsers; no formal legacy-browser matrix was requested.
