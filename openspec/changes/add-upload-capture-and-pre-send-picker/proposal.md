## Why

Chrome's HAR and `webRequest` capture APIs never expose uploaded file contents, so replaying a captured multipart upload required the user to notice a post-send warning and pick the file afterwards. That meant the first Send or Bulk Replay went out with an empty file part, and the file picker only appeared after the mistake.

The file bytes do exist in the page before the browser sends them. Hooking the page's fetch/XHR/form upload APIs at `document_start` lets the extension record the exact bytes of future uploads and inject them automatically on replay. For uploads the hook cannot see (already loaded pages without capture, oversized files, or hand-built multipart streams), an inline attachment bar in the request editor asks for the file before the first Send instead of after an empty request.

## What Changes

- Add a page-world upload hook and an isolated-world message bridge, registered only while the optional `<all_urls>` host permission is granted. The hook observes `fetch`, `XMLHttpRequest.send`, and multipart form submissions, reads `File`/`Blob` bytes asynchronously without delaying the real request, and reports them over a length-limited, base64-safe channel.
- Add a panel-side upload capture cache keyed by method, URL, tab, timestamp, and file-part index/filename/field name. Matches are attached to the captured request object (without mutating the HAR entry) and merged with user attachments, so both Send and Bulk Replay substitute the captured bytes exactly.
- Add an inline multipart attachment bar at the top of the request editor, shown before sending whenever the current body has an empty file part. It lists each file part, shows whether its bytes were captured automatically or chosen by the user, and offers a file picker per missing part.
- Block Send when an empty file part still has no bytes, highlight the missing parts, and offer an explicit "Send without files" action instead of silently sending an empty upload.
- Keep the existing manual attachment store and post-send warning/picker as a fallback for requests sent without files (for example an explicit "Send without files" choice or a Bulk Replay result).
- Add the required `scripting` permission and register/unregister the content scripts when the optional host permission changes; inject into the inspected tab when the panel opens so the current page gets hooked without waiting for a reload.

Non-goals:

- Recovering uploaded file bytes through Chrome extension capture APIs after the request has been sent; they do not expose file contents.
- Capturing uploads built as raw multipart byte streams, or uploads originating from dedicated workers/service workers that bypass the hooked page APIs.
- Persisting captured or attached file bytes across extension/panel reloads.
- Changing replay behavior for non-multipart requests.

## Capabilities

### Modified Capabilities

- `request-replay-fidelity`: Future uploads are captured from the page and replayed automatically; requests with uncaptured file parts are completed before sending through an inline attachment bar, with an explicit option to send without files.

## Impact

- `manifest.json`: add required `scripting` permission.
- `js/content/upload-hook.js`, `js/content/upload-bridge.js`: page-world upload hook and isolated-world bridge.
- `js/network/upload-captures.js`, `js/network/upload-capture-registration.js`: capture cache/matching and content-script registration.
- `background.js`: register/unregister upload capture scripts with the optional host permission.
- `js/core/utils/multipart-body.js`, `js/network/multipart-attachments.js`: request-text part inspection and merged automatic/user attachments.
- `js/ui/multipart-attachments-bar.js`, `css/multipart-attachments.css`, `panel.html`: pre-send inline attachment bar and explicit send-without-files action.
- `js/network/handler.js`, `js/features/bulk-replay/index.js`, `js/main.js`: wire automatic captures, block missing-file sends, refresh the bar.
- `tests/`: unit and integration tests for page hooks, message bridge, capture matching, pre-send bar, Send blocking, and exact-byte replay.
- No new storage, dependencies, or licensing changes.
