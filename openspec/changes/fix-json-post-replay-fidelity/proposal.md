## Why

Replaying a captured JSON `POST` does not send the request that was captured, in two ways.

The body is rewritten. When a request is opened in the editor, its JSON body is indented for readability by parsing it into JavaScript values and serializing it again, and that rewritten text is what Send and Bulk Replay transmit. The round trip changes the data, not just the layout:

- Integers beyond 2^53 lose digits (`12345678901234567890` is sent as `12345678901234567000`), so large IDs, snowflakes, and amounts point at a different record.
- Numbers are renormalized (`1.0` becomes `1`, `1e400` becomes `null`, `-0` becomes `0`).
- Duplicate keys are dropped and integer-like keys are reordered, which removes exactly the inputs a parser-differential test depends on.
- String escapes are decoded (`é` becomes `é`, `\/` becomes `/`).
- Even with ordinary values the body is sent indented, so its bytes and `Content-Length` differ from the original and any signature or digest computed over the body no longer matches.

The `Origin` header is replaced. Send removes the request's `Origin` header before sending, so the browser fills in the extension's own origin (`chrome-extension://…`). Browsers attach `Origin` to every `POST`, so servers that check it for CSRF protection or against an allowlist reject the replay even though the original request succeeded. Chromium honors an `Origin` header supplied by an extension that has host access to the target, and Bulk Replay already relies on that, so the two replay paths also disagree with each other.

A replay tool has to send what was captured unless the user changes it.

## What Changes

- Indent JSON request bodies in the editor by re-spacing the original text, so every number, string, key, and their order appear exactly as captured.
- Send the captured body byte for byte when the body in the editor has not been edited, from both Send and Bulk Replay. Editing headers or the request line does not count as editing the body.
- Send an edited body exactly as it appears in the editor.
- Send the `Origin` header written in the editor from Send, as Bulk Replay already does, so a replay carries the page's origin and an edited `Origin` reaches the server.

Non-goals:

- Changing how response bodies are displayed. Responses are indented through the same lossy round trip and are left for a separate change, because showing string escapes verbatim there is a readability trade-off that needs its own decision.
- Making the Raw and Hex request tabs show the captured bytes instead of the indented text.
- Sending the `Referer` and `Cookie` headers written in the editor. The browser discards both for extension requests and sends its own cookies for the site; overriding them needs a new permission.
- Removing the remaining header differences between Send and Bulk Replay.
- Reformatting bodies that are not valid JSON.

## Capabilities

### New Capabilities

- `request-replay-fidelity`: Defines how a captured request body is shown in the request editor, and which body and `Origin` header a replay transmits.

### Modified Capabilities

None.

## Impact

- Adds `js/core/utils/request-body.js` and uses it from `js/ui/request-editor.js` (editor text), `js/network/handler.js` (Send), and `js/features/bulk-replay/index.js` (Bulk Replay). `js/network/capture.js` stops discarding `Origin`. Focused tests cover both.
- Unedited JSON replays now transmit the compact captured body rather than an indented one, and replayed requests carry the page's `Origin` rather than the extension's. A server that treated the replay differently because of the rewritten values or the foreign origin will now respond as it did to the original request; that is the intended correction.
- The `Origin` header only takes effect once the user has granted the optional `<all_urls>` host access. Without it the browser keeps supplying the extension's origin, as before.
- No new permissions, storage, network destinations, dependencies, licensing, NOTICE, or production-package changes.
