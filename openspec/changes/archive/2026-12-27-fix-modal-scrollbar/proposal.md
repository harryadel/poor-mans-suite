## Why

Settings and other modals can be taller than a docked DevTools panel. On systems with auto-hiding overlay scrollbars nothing shows that the modal scrolls, so options below the fold are easy to miss. Where a scrollbar does show, it uses the browser's light default and clashes with dark themes.

## What Changes

- Always draw the scrollbar of a modal whose content overflows, coloured from the active theme.
- Reserve space for the scrollbar so content does not shift when it appears.

Non-goals:

- Restyling scrollbars outside modals.

## Capabilities

### New Capabilities

- `modal-scrolling`: How modals show that their content scrolls.

### Modified Capabilities

None.

## Impact

- Affects `css/panel.css`, with a focused test in `tests/panel-layout.test.js`.
- No permission, privacy, storage, dependency, licensing, or packaging changes.
