## 1. Resolve Site URLs

- [x] 1.1 Give a previewed HTML response a base URL derived from the request in the editor, placed so the page keeps its doctype and standards mode.
- [x] 1.2 Fold a base URL the page declares itself into the inserted one, ignoring bases that are not `http` or `https`.
- [x] 1.3 Render the page unchanged when the editor has no usable request target, and leave non-HTML bodies as escaped text.

## 2. Follow The Current Response

- [x] 2.1 Re-render the Preview tab after a sent request succeeds or fails while that tab is showing.
- [x] 2.2 Leave the preview alone when a late response belongs to a request that is no longer on screen.

## 3. Verification

- [x] 3.1 Add focused tests for base insertion, the page's own base, the HTTPS toggle, missing targets, non-HTML bodies, and the refresh after a send.
- [x] 3.2 Check in the unpacked extension that relative images and stylesheets load for a captured page and for a sent request, and that scripts stay blocked by default.
- [x] 3.3 Run `npm test` and `openspec validate fix-response-preview-relative-urls --strict`.
