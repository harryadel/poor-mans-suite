## Why

Replaying a captured multipart/form-data file upload always produced a warning even when the `webRequest` permission and host access had been granted. The premise of `add-multipart-replay-fidelity` was wrong: Chrome does not expose uploaded file contents to extensions through either capture API. `chrome.devtools.network`'s HAR `postData.text` omits file bytes, and `chrome.webRequest.onBeforeRequest`'s `requestBody.raw` splits the body around the file content without including it (`UploadData.file` carries a path, not contents; for Blob/File FormData the bytes are simply absent). Empirically, a 9-byte file upload captured through `webRequest` yielded 299 raw body bytes for a 308-byte request: the file content was missing between two byte chunks.

So the earlier fidelity path can recover multipart text fields and exact CRLF line endings, but it can never recover an uploaded file automatically. The warning's wording ("no other capture of it was available") implied a retry or permission change could capture it, and there was no way for the user to replay the actual file.

## What Changes

- Capture the real root cause accurately: file contents must come from the user choosing the local file to replay.
- Replace the warning with an accurate explanation and an inline file picker for each empty file part (showing its filename).
- Remember the selected file's bytes (binary-safe latin1 string) per request object and file-part index, shared by Send and Bulk Replay, without mutating captured HAR entries.
- When sending, insert attached file bytes into the matching file part (matched by part index and filename) before serialization, while preserving the existing raw-capture substitution and edited-body behavior. The resulting body is sent as literal bytes through the existing `Uint8Array` path.
- In Bulk Replay, use the same stored attachments and show the same missing-file warning on a result that still went out with an empty file part.
- Add `bytesToByteString` (inverse of `byteStringToBytes`) and tests for part listing, byte injection, attachment storage, and the end-to-end Send → picker → resend flow.

Non-goals:

- Automatically reading local files or uploaded file bytes from Chrome APIs; Chrome does not expose them.
- Persisting attached file bytes across extension/panel reloads.
- Changing non-multipart replay or the existing raw-capture byte-exact transmission fixes.

## Capabilities

### Modified Capabilities

- `request-replay-fidelity`: A missing file part is explained accurately and can be filled by a user-selected local file for Send and Bulk Replay, transmitted byte-for-byte.

## Impact

- `js/core/utils/multipart-body.js`: `listMultipartFileParts`, `listEmptyFileParts`, `applyMultipartFileContents`, and `toWireMultipartBody` optional file attachments.
- `js/core/utils/byte-string.js`: add `bytesToByteString`.
- New `js/network/multipart-attachments.js`: per-request attachment store.
- New `js/ui/multipart-file-warning.js`: interactive warning and file picker UI.
- `js/network/handler.js` and `js/features/bulk-replay/index.js`: pass stored attachments, render warning.
- No new permissions, storage, dependencies, licensing, or production-package changes.
