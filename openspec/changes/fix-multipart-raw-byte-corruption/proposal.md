## Why

Replaying a captured multipart/form-data request with a file upload sends nothing useful: the file arrives corrupted or truncated, so the server effectively receives no file at all. Two bugs compound:

1. `parseRequest()` in `js/network/capture.js` always restores `\r\n` line endings throughout a multipart body (added to fix contenteditable's `\n`-collapse), even when the body it is given is the raw bytes already substituted by the multipart-fidelity feature (`toWireMultipartBody`). That substitution already has real `\r\n`, and the file content inside it routinely contains lone `0x0A`/`0x0D` bytes that are not line endings at all. The blanket regex rewrites them anyway, inserting bytes and corrupting the file.
2. Both `js/network/capture.js`'s `executeRequest` and `js/features/bulk-replay/index.js`'s send path pass the body to `fetch` as a plain JS string. The raw-captured body is a latin1 "byte-per-character" string (so arbitrary binary survives as a JS string at all), but `fetch` always UTF-8-encodes a string body — re-encoding, and corrupting, every byte 0x80 and above, which is most of a real binary file's content.

Both bugs are specific to the raw-captured-bytes path added by `add-multipart-replay-fidelity`; ordinary text and JSON bodies are unaffected.

## What Changes

- `toWireMultipartBody` now returns `{ text, raw }` instead of a bare string, so callers know whether the body is a substituted raw capture.
- `parseRequest` takes an optional `{ rawMultipartBody }` flag. When set, it skips the CRLF-restore regex (the captured body already has real `\r\n`) and sends the body as a literal byte array instead of a UTF-8 string.
- `js/features/bulk-replay/index.js`'s own send path applies the same byte-array substitution when its body is a raw capture.
- Add `js/core/utils/byte-string.js` with `byteStringToBytes`, converting a latin1 byte-per-character string into the `Uint8Array` of literal bytes it represents.

Non-goals:

- Changing how the raw body is captured or matched (`background-capture.js`, `raw-body-cache.js`); those already preserve bytes correctly up to this point.
- Any change to non-multipart or edited-multipart bodies, which never go through the raw-byte path.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `request-replay-fidelity`: "A matching captured body is transmitted exactly as captured" now also covers that the transmission itself - not just the text handed to it - preserves every byte.

## Impact

- Affects `js/network/capture.js`, `js/core/utils/multipart-body.js`, `js/features/bulk-replay/index.js`, and adds `js/core/utils/byte-string.js`, with focused tests in `tests/network-parsing.test.js`, `tests/multipart-body.test.js`, and a new `tests/byte-string.test.js`.
- No new permissions, storage, dependencies, licensing, NOTICE, or production-package changes.
