## Why

A captured `multipart/form-data` request whose body includes an uploaded file (an avatar, a document, a web shell PoC) cannot be faithfully replayed today. The file's content is not merely mangled — it is **absent**. `chrome.devtools.network.onRequestFinished`, which `setupNetworkListener` relies on, exposes the request body through the HAR `request.postData.text` field, and Chromium does not populate that field with a file input's bytes at all. The part's headers (`Content-Disposition`, `Content-Type`) are present; the content between them and the next boundary is empty.

This is a platform limitation in the DevTools Protocol's HAR-based body, not something fixable by changing how we read or re-encode `postData.text` — by the time our code sees it, the bytes are already gone. `fix-multipart-replay-line-endings` fixed the CRLF collapse that corrupts the *text* fields of a multipart body (`csrf`, form values), but it cannot recover a file field, because there is nothing there to normalize.

Chrome exposes a second, independent network API that does not have this gap: `chrome.webRequest.onBeforeRequest`, called with the `requestBody` extra info, delivers the literal bytes of the request body (`details.requestBody.raw[].bytes`, as `ArrayBuffer`s) before the request leaves the browser — including file content, for every request type, main-frame form submissions included.

This extension already captures exactly that data, today, for its "Multi-tab Capture" feature (`background.js`'s `handleBeforeRequest`/`parseRequestBody`, consumed by `js/network/multi-tab.js`). Two things stop it from closing this gap:

- `multi-tab.js` discards every message whose `tabId` matches the inspected tab (`if (req.tabId === chrome.devtools.inspectedWindow.tabId) return;`), on the reasoning that the inspected tab is "handled by `setupNetworkListener`" — which is true for everything except the file content that API cannot deliver.
- `parseRequestBody` decodes the raw bytes with `new TextDecoder('utf-8')`. Any byte that is not valid UTF-8 — the overwhelming majority of bytes in an image, a PDF, or any non-text upload — is replaced with U+FFFD. The existing Multi-tab Capture path is already lossy for the exact kind of file it would need to carry faithfully.

## What Changes

- Fix the lossy decode: reconstruct a captured raw body as a binary-safe string (one JS character per byte, via a Latin-1/`iso-8859-1` mapping) instead of UTF-8, so every byte value survives.
- Stop discarding the inspected tab's `webRequest`-captured body. Cache it (keyed by method, URL, and a short time window) instead of adding it as a second request-list entry, since `setupNetworkListener` already adds that request from the HAR path.
- When sending a request whose `Content-Type` is `multipart/form-data` and a cached raw-captured body is available for it: if the editor's body (after normalizing line endings) still matches the captured body, transmit the pristine captured bytes instead of whatever came back through the contenteditable editor's `innerText`. This mirrors the approach `fix-json-post-replay-fidelity` already established for JSON bodies (show a readable form, substitute the true captured bytes at send time when unedited) rather than trying to make the contenteditable editor itself byte-safe for arbitrary binary content.
- When no cached raw-captured body is available (permission not granted, or the request completed before the cache could record it) and the body looks like a file part with no content, show a clear warning instead of silently sending an empty file.
- An edited multipart body is sent exactly as shown, same as today — this change does not expand what editing a binary body guarantees.

Non-goals:

- Making the contenteditable request editor byte-safe for arbitrary binary content in general. The substitution happens only when the editor's body is judged unedited; an edited binary body keeps today's fidelity, improved only by the existing CRLF fix.
- Recovering a file upload's bytes without the `webRequest` + host permission already used by Multi-tab Capture and the Send permission-prompt flow. No new permission is introduced; this reuses what the manifest already declares as optional.
- Handling request bodies above Chromium's internal size limit for `webRequest`'s captured bytes. Typical web-shell/image proof-of-concept uploads are well under it; very large uploads fall back to today's behavior with the new warning shown.
- Any change to response-body handling, or to non-multipart content types.

## Capabilities

### Modified Capabilities

- `request-replay-fidelity`: Adds a requirement that a multipart body's true captured bytes are transmitted when the body is unedited and a raw capture is available, and that a missing file part is surfaced to the user rather than silently sent as empty.

## Impact

- `manifest.json`: the background service worker is declared `"type": "module"` so its capture logic can be factored into testable, importable modules (it currently cannot use `import`/`export` at all).
- `background.js`: `parseRequestBody`'s decode moves to a binary-safe (Latin-1) reconstruction via a new `js/network/background-capture.js`.
- New `js/network/raw-body-cache.js`: an in-memory, time-pruned cache of `webRequest`-captured bodies keyed by method/URL/tab, looked up (not consumed) by method/URL/tab/capture time.
- `js/network/multi-tab.js`: records every tab's captured body into the cache (including the inspected tab's, which it still does not add as a duplicate list entry).
- New `js/core/utils/multipart-body.js`: `getCapturedMultipartBody`/`toWireMultipartBody`, mirroring `js/core/utils/request-body.js`'s existing JSON-fidelity functions.
- `js/network/handler.js` and `js/features/bulk-replay/index.js`: call the new functions alongside the existing JSON-fidelity ones before `parseRequest`.
- A new warning surfaced in the editor/response area when a multipart file part is empty and no raw capture was available to fill it in.
- No new permissions, storage, network destinations, dependencies, licensing, NOTICE, or production-package changes. Behavior is unchanged for anyone who has never granted the `webRequest` + `<all_urls>` optional permission; the request-list contents and the already-shipped CRLF fix are unaffected either way.
