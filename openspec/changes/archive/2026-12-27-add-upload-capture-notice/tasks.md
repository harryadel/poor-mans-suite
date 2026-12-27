## 1. Notice

- [x] 1.1 Add the notice dialog with the capture switch, on by default.
- [x] 1.2 Show it before every all-sites request until a choice is stored, and on panel open when access already exists.
- [x] 1.3 Keep upload capture off until a choice is stored.
- [x] 1.4 Keep the Settings switch in sync, and update `PRIVACY.md` and the README.

## 2. Verification

- [x] 2.1 Add focused tests for the notice, the permission flow, and the unset state.
- [x] 2.2 Check in Chromium that the notice appears once, that Chrome accepts the permission request after it, and that capture starts only after Continue.
- [x] 2.3 Run `npm test` and `openspec validate add-upload-capture-notice --strict`.
