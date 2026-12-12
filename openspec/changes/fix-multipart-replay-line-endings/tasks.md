## 1. Restore CRLF in Multipart Bodies

- [x] 1.1 In `parseRequest`, detect a `multipart/form-data` `Content-Type` (case-insensitive, parameters after `;` ignored) and normalize the body's line endings to `\r\n` before it is sent.
- [x] 1.2 Leave the body untouched for every other `Content-Type`.

## 2. Verification

- [x] 2.1 Add a focused test: a multipart body captured/edited with bare `\n` line breaks is sent with `\r\n` between the boundary, headers, and field content.
- [x] 2.2 Add a focused test: a multipart body with mixed `\n` and `\r\n` is normalized consistently to `\r\n` throughout.
- [x] 2.3 Add a focused test: JSON and form-urlencoded bodies are sent with their line endings unchanged.
- [ ] 2.4 Check in the unpacked extension that a captured file-upload request (e.g. a PortSwigger Academy avatar upload) replays successfully from Send, where it previously failed with a missing-field error from the server. (Needs a live lab session — not run from this environment; left for Harry to confirm.)
- [x] 2.5 Run `npm test` and `openspec validate fix-multipart-replay-line-endings --strict`. `npm test` shows the same 14 pre-existing Export/Import and state.test.js failures present on a clean `develop` (unrelated `localStorage`/timeout issues); all new tests pass.
