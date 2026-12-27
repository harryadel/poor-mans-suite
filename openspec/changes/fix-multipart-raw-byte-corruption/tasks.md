## 1. Stop Double-Processing Raw Captured Bodies

- [x] 1.1 Change `toWireMultipartBody` to return `{ text, raw }`, so callers can tell a substituted raw capture apart from the editor's own text.
- [x] 1.2 Give `parseRequest` an optional `{ rawMultipartBody }` flag that skips the CRLF-restore regex for a raw captured body.

## 2. Send Raw Captured Bytes Literally

- [x] 2.1 Add `js/core/utils/byte-string.js` with `byteStringToBytes`, converting a latin1 byte-per-character string into its literal `Uint8Array`.
- [x] 2.2 In `parseRequest`, send a raw captured multipart body as that byte array instead of a UTF-8-encodable string.
- [x] 2.3 Apply the same byte-array substitution in Bulk Replay's own send path.

## 3. Verification

- [x] 3.1 Add tests for `byteStringToBytes`, for `parseRequest` skipping CRLF-restore and sending a byte array when `rawMultipartBody` is set, and update `toWireMultipartBody`'s tests for its new return shape.
- [ ] 3.2 Check in the unpacked extension that replaying a captured file-upload request (with the `webRequest` permission granted) now delivers the file's original bytes intact, for both Send and Bulk Replay.
- [x] 3.3 Run `npm test` and `openspec validate fix-multipart-raw-byte-corruption --strict`.
