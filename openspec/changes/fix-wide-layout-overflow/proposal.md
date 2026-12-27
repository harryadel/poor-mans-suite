## Why

The request and response pane headers manage their own overflow, moving actions into a "More actions" menu when they do not fit — but that protection only runs in the compact layout. In the wide layout the header actions wrap onto a second row instead, and a short or bottom-docked DevTools panel clips that wrapped row out of view.

The layout-mode button that switches away from the wide layout sits in that same row. A user who forces the wide layout on a small panel can lose sight of it entirely, with no way back to the compact layout short of clearing `localStorage` from a separate DevTools window.

## What Changes

- Keep the request and response pane headers' actions on a single line in every layout, not just compact, so a squeezed header always overflows predictably instead of wrapping.
- Run the existing header-overflow collapse (moving actions into the "More actions" menu) for both panes in the wide layout too, the same way it already runs for the active pane in compact mode.

Non-goals:

- Changing the compact layout's existing overflow behavior.
- Adding overflow protection to the chat or Bulk Replay pane headers, which do not currently participate in this mechanism.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `panel-layout`: The "every action reachable in one header row" guarantee, previously scoped to the compact layout, now also covers the wide layout.

## Impact

- Affects `css/panel.css` (header-actions no longer wraps for the request/response panes) and `js/ui/layout-mode.js` (`refreshOverflow` now runs for both panes in wide mode, not just the active tab in compact mode), with focused tests in `tests/panel-layout.test.js`.
- No new permissions, storage, dependencies, licensing, NOTICE, or production-package changes.
