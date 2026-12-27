## Why

In a narrow response pane, the status, time, and size badges that appear after a Send push the last toolbar icons out of view. The header only checks for overflow when the whole panel resizes, so changing badges or dragging the pane divider can cut icons off.

The upload bar also says the request "is missing file bytes" and asks for files even when every file was captured automatically, so users may think they still have to act.

## What Changes

- Check the request and response headers for overflow whenever their badges, the Diff View toggle, or their width changes.
- When no file is missing, say that the listed files will be sent.

Non-goals:

- Changing which actions move into the overflow menu, or their order.
- Changing when the upload bar appears.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `panel-layout`: Header overflow follows content and pane width, not only panel size.
- `upload-capture-control`: The upload bar's message matches the state of its files.

## Impact

- `js/ui/layout-mode.js` and `js/ui/multipart-attachments-bar.js`, with focused tests.
- No permission, privacy, storage, dependency, licensing, or packaging changes.
