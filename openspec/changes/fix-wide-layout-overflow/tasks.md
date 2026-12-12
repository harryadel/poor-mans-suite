## 1. Keep Headers Single-Line

- [x] 1.1 Make the request and response pane headers' `.header-actions` row `flex-wrap: nowrap` in every layout, not only compact, so a squeezed header overflows instead of wrapping onto a clipped second line.

## 2. Extend Overflow Collapse to Wide Mode

- [x] 2.1 Run the existing header-overflow collapse for both the request and response pane headers while in the wide layout, mirroring the protection already applied to the active pane in compact mode.
- [x] 2.2 Keep the compact layout's existing behavior (only the active tab's header is processed) unchanged.

## 3. Verification

- [x] 3.1 Add focused tests covering: the header-actions CSS stays nowrap outside compact mode, and the overflow collapse now also runs in the wide layout.
- [ ] 3.2 Check in the unpacked extension that forcing the wide layout on a short, bottom-docked DevTools panel moves overflowing actions (including the layout-mode button) into the "More actions" menu instead of clipping them.
- [x] 3.3 Run `npm test` and `openspec validate fix-wide-layout-overflow --strict`.
