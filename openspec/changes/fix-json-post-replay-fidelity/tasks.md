## 1. Show JSON Bodies Without Changing Them

- [x] 1.1 Add a formatter that indents a JSON body by re-spacing its original text and returns anything that is not valid JSON unchanged.
- [x] 1.2 Use it for the request editor's initial text and for the original-request entry of the undo history.

## 2. Send The Captured Body

- [x] 2.1 Send the captured body from Send when the editor's body is still the indented form of that capture, including after header or request-line edits.
- [x] 2.2 Do the same for every request a Bulk Replay run generates.
- [x] 2.3 Send an edited body exactly as shown.

## 3. Send The Request's Origin

- [x] 3.1 Stop discarding the `Origin` header in Send so the value in the editor is transmitted.
- [x] 3.2 Keep the replay working when the extension has no host access and the browser supplies its own origin.

## 4. Verification

- [x] 4.1 Add focused tests for large integers, number spellings, duplicate and reordered keys, string escapes, empty containers, non-JSON bodies, edited bodies, and header-only edits.
- [x] 4.2 Add focused tests for a kept, edited, and absent `Origin` header.
- [x] 4.3 Check in the unpacked extension that an unedited JSON replay reaches the server byte for byte with the page's `Origin`, from the Pretty and Raw tabs and from Bulk Replay, that an edited body is sent as shown, and that a replay without host access still completes.
- [x] 4.4 Run `npm test` and `openspec validate fix-json-post-replay-fidelity --strict`.
