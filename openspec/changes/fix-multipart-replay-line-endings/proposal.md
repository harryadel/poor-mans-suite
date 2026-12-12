## Why

Replaying a captured `multipart/form-data` request (file uploads, multi-field forms) corrupts its body and the server cannot parse it at all.

The request editor is a `contenteditable` element. Every place that reads its text back — Send (`handleSendRequest`) and the original-request reconstruction used to seed the undo stack — reads it with `.innerText`, and `.innerText` normalizes every `\r\n` line break to a bare `\n`. A multipart body's part boundaries are only recognized when preceded by `\r\n` (RFC 2046 §5.1.1): a parser scans for `\r\n--<boundary>`, not `\n--<boundary>`. With the line breaks collapsed, that sequence never occurs anywhere in the sent body, so a strict multipart parser finds zero parts — not the uploaded file, not any form field, nothing.

In practice this surfaces as a confusing, field-specific-looking error. A captured avatar-upload request with fields `avatar`, `user`, and `csrf` replays as a body a strict parser cannot split into parts, so the server reports whichever field it checks first as missing (for example `Missing parameter 'csrf'`), even though the token in the editor is correct and unedited. The user has no way to tell from that error that the real fault is the line endings, not the token.

Other body types (JSON, form-urlencoded) do not depend on `\r\n` between fields, so they replay correctly today; this is specific to `multipart/form-data`.

## What Changes

- When the request being sent has a `Content-Type: multipart/form-data` header, restore `\r\n` line endings in the body before it is transmitted, so the part boundaries the server expects are present on the wire.
- Leave headers, the request line, and non-multipart bodies exactly as produced today; only the multipart body's internal line breaks are affected.
- An edited multipart body is normalized the same way as an unedited one — the fix operates on whatever text is in the editor at send time.

Non-goals:

- Changing how multipart bodies are displayed in the editor; this only affects what is transmitted.
- Preserving a body that was already using `\r\n` apart from stray bare `\n` (mixed line endings are normalized to `\r\n` throughout, since that is what the format requires).
- Fixing the unrelated `Origin`/body-fidelity issues already addressed by `fix-json-post-replay-fidelity`.

## Capabilities

### Modified Capabilities

- `request-replay-fidelity`: Adds a requirement that a multipart body is sent with the line endings its boundaries require, alongside the existing JSON-body and `Origin` fidelity requirements.

## Impact

- `js/network/capture.js`: `parseRequest` normalizes the body to `\r\n` line endings when the request's `Content-Type` is `multipart/form-data`, before building `options.body`.
- Focused tests added covering a multipart body with bare `\n` line breaks, a mixed-ending body, and confirmation that non-multipart bodies (JSON, urlencoded) are left untouched.
- No new permissions, storage, network destinations, dependencies, licensing, NOTICE, or production-package changes.
