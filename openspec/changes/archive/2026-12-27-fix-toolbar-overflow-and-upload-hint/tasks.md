## 1. Fixes

- [x] 1.1 Refresh header overflow when badges, the Diff View toggle, or a header's width change.
- [x] 1.2 Match the upload bar's message to whether any file is missing.

## 2. Verification

- [x] 2.1 Add focused tests for both.
- [x] 2.2 Check in Chromium that every response action stays reachable after a Send and while dragging the divider.
- [x] 2.3 Run `npm test` and `openspec validate fix-toolbar-overflow-and-upload-hint --strict`.
