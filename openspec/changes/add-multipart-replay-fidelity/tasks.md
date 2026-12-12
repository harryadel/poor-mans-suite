## 1. Binary-Safe Raw Capture

- [x] 1.1 Add `"type": "module"` to the background service worker in `manifest.json`.
- [x] 1.2 Add `js/network/background-capture.js` with a pure `decodeRawBody(requestBody)` that reconstructs the full raw body as a binary-safe (Latin-1) string from `requestBody.raw`, keeping the existing `formData` fallback unchanged, and a pure `buildCapturedRequestRecord(details)` used to populate the request map.
- [x] 1.3 Update `background.js` to import and use these instead of the inline UTF-8 decode.

## 2. Cache the Inspected Tab's Captured Body

- [x] 2.1 Add `js/network/raw-body-cache.js`: `recordRawCapture(entry)` stores a captured body keyed by method/URL/tab with a timestamp, pruning entries past an age/count bound; `matchRawCapture({method, url, tabId, capturedAt})` returns the best match within a time window without consuming it.
- [x] 2.2 In `js/network/multi-tab.js`, call `recordRawCapture` for every tab's captured message, including the inspected tab's, before the existing check that skips adding the inspected tab's request to the list.

## 3. Multipart Body Fidelity

- [x] 3.1 Add `js/core/utils/multipart-body.js`: `getCapturedMultipartBody(request)` returns the cached raw body for a request's method/URL/the inspected tab, or null when the request's own `Content-Type` is not `multipart/form-data` or no cache entry matches.
- [x] 3.2 Add `toWireMultipartBody(requestText, capturedBody)`: when the editor's body, with line endings normalized, matches the captured body similarly normalized, substitute the pristine captured body (real `\r\n` and all bytes) in place of the editor's text; otherwise return the editor's text unchanged.
- [x] 3.3 Call both from `js/network/handler.js`'s `handleSendRequest`, alongside the existing JSON-fidelity calls.
- [x] 3.4 Call both from `js/features/bulk-replay/index.js`'s request-generation path, alongside the existing JSON-fidelity calls.

## 4. Missing-File Warning

- [x] 4.1 Detect a multipart body whose file part (a `Content-Disposition` with `filename=`) has empty content between its headers and the next boundary.
- [x] 4.2 When detected and no raw-captured substitution was available, show a clear warning in the panel instead of silently sending an empty file.

## 5. Verification

- [x] 5.1 Add focused tests for `decodeRawBody`: a byte sequence that is not valid UTF-8 (e.g. a JPEG header) round-trips losslessly; the `formData` fallback is unchanged.
- [x] 5.2 Add focused tests for `raw-body-cache`: a recorded entry is matched within the time window and not matched outside it; multiple lookups do not consume the entry; the cache prunes by age and by count.
- [x] 5.3 Add focused tests for `multipart-body.js`: an unedited body (including one where line endings were collapsed, simulating the editor's `innerText` round trip) is sent as the pristine captured bytes; an edited body is sent as shown; a non-multipart `Content-Type` is left untouched; no cached body available leaves the request unchanged.
- [x] 5.4 Add a focused test for the missing-file-part warning: shown when the body has an empty file part and no raw capture was available; not shown otherwise. (Covered at the `hasEmptyFilePart` detection level; the banner markup itself is not separately unit tested, matching how the existing "Permission Required" banner in `handler.js` isn't either.)
- [ ] 5.5 Check in the unpacked extension that replaying a captured file-upload request (with the `webRequest` + host permission already granted) transmits the original file's bytes, and that without that permission the existing warning appears instead of a silent empty send. (Not run from this environment - attempting to load the unpacked extension in an isolated headless Chromium here hit repeated environment flakiness; `node --input-type=module --check` confirms `background.js` is valid as an ES module, and all pure logic is covered by 5.1-5.4, but this step needs Harry's real browser to confirm end to end.)
- [x] 5.6 Run `npm test` and `openspec validate add-multipart-replay-fidelity --strict`. `npm test`: 544 passed, same 14 pre-existing failures present on a clean `develop` (unrelated `localStorage`/import-timeout issues) - no regressions.
