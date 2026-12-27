## 1. Diagnose the Real Capture Capability

- [x] 1.1 Reproduce a multipart file upload in Chromium with a webRequest probe and confirm `requestBody.raw` omits the uploaded file content (bytes split around the file).
- [x] 1.2 Confirm both HAR and webRequest capture APIs lack the file bytes, so automatic recovery is impossible and the warning must not imply otherwise.

## 2. User-Attached File Bytes

- [x] 2.1 Add `bytesToByteString` as the inverse of `byteStringToBytes`.
- [x] 2.2 Add multipart helpers to list file parts, list empty file parts, and inject attached bytes by part index/filename.
- [x] 2.3 Extend `toWireMultipartBody` to accept user attachments and produce raw byte bodies that preserve arbitrary file bytes.
- [x] 2.4 Add `js/network/multipart-attachments.js` storing attachments per request object and part index.

## 3. UI and Replay Integration

- [x] 3.1 Replace the old warning with an accurate explanation and a file input for each empty file part, updating status after selection.
- [x] 3.2 Pass stored attachments through Send and Bulk Replay, and surface the warning on Bulk Replay results with empty parts.

## 4. Verification

- [x] 4.1 Add tests for `bytesToByteString`, multipart part listing/injection, attachment store, and `toWireMultipartBody` attachments.
- [x] 4.2 Add an integration test for Send → warning/picker → attach → Send again delivering exact file bytes with no warning.
- [x] 4.3 Run `npm test`: 571 passed, same 14 pre-existing unrelated failures, no regressions.
- [x] 4.4 Validate with `openspec validate fix-multipart-file-replay --strict`.
- [ ] 4.5 Manually confirm in the unpacked extension: send an empty file upload, pick the file in the warning, press Send again, and confirm the server receives the exact file bytes (and the same after Bulk Replay).
