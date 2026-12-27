## 1. Form Submissions

- [x] 1.1 Observe `submit` events and `form.submit()` without cancelling or repeating them, reading files before the page can unload.
- [x] 1.2 Resolve method, encoding, and URL from the form and its submitter, unaffected by fields named `action` or `method`.

## 2. Upload Capture Switch

- [x] 2.1 Store the setting, default it to on, and gate script registration and injection on it.
- [x] 2.2 Stop and resume capture in open pages when the setting changes.
- [x] 2.3 Add the switch to Settings and mention upload capture where all-sites access is requested.
- [x] 2.4 Update `PRIVACY.md` and the README.

## 3. Verification

- [x] 3.1 Add focused tests for the hook, bridge, registration, and Settings switch.
- [x] 3.2 Check in Chromium that submit buttons and `formaction` survive, uploads are still captured, and the switch works in open and new pages.
- [x] 3.3 Run `npm test` and `openspec validate add-upload-capture-switch --strict`.
