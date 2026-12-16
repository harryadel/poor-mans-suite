## 1. Page-Level Upload Capture

- [x] 1.1 Add a MAIN-world `document_start` hook that captures file parts from `fetch(FormData)`, `XMLHttpRequest.send(FormData)`, and multipart `<form>` submissions without delaying fetch/XHR requests.
- [x] 1.2 Convert captured file bytes to base64 with a total-size and part-count limit, and post them to an isolated-world bridge.
- [x] 1.3 Validate bridge messages and forward them to the panel with `chrome.runtime.sendMessage`.
- [x] 1.4 Register the isolated bridge and MAIN-world hook via `chrome.scripting.registerContentScripts` only while the optional `<all_urls>` host permission is granted; unregister when removed and inject into the inspected tab when the panel opens.

## 2. Panel Capture Cache and Automatic Replay

- [x] 2.1 Add a panel-side upload capture cache keyed by method, URL, tab, and timestamp, storing decoded binary-safe file-part bytes.
- [x] 2.2 Add `attachCapturedUploadToRequest` matching method/URL/tab/timestamp and storing automatic attachments per request without mutating HAR entries.
- [x] 2.3 Merge automatic and user attachments by file-part index so user choices override automatic bytes, and support resolving attachment source for the UI.
- [x] 2.4 Wire automatic attachment resolution into Send and Bulk Replay, preserving exact file bytes and existing raw-capture behavior.

## 3. Pre-Send Attachment Bar and Send Guard

- [x] 3.1 Add an inline attachment bar at the top of the request editor that appears before sending whenever the request has an empty multipart file part.
- [x] 3.2 Show each file part's filename, automatic/user attachment status, byte count, and a file picker; store selected bytes per request and part.
- [x] 3.3 Block Send when empty file parts have no matching attachment, highlight the bar, and offer explicit "Send without files".
- [x] 3.4 Keep the post-send warning/file picker fallback for requests explicitly sent without files and for Bulk Replay results.

## 4. Verification

- [x] 4.1 Add tests for page upload hook extraction (fetch/XHR/form, binary bytes, size limits), bridge validation, and capture cache matching.
- [x] 4.2 Add tests for automatic attachment merge/replay and pre-send bar behavior.
- [x] 4.3 Add integration tests for Send blocked before empty upload, manual attach then exact-byte send, explicit send-without-files, and automatic captured upload send.
- [x] 4.4 Run `npm test` and confirm no new failures.
- [x] 4.5 Validate with `openspec validate add-upload-capture-and-pre-send-picker --strict`.
- [x] 4.6 Manually confirm in the unpacked extension: reload after granting permission, upload a file via fetch/XHR, replay it and verify exact bytes automatically; then verify a missing-file request blocks before Send, allows manual attach or explicit empty send.
