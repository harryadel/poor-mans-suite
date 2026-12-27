## Context

The panel is an extension page hosted inside Chrome DevTools, so three parties want the same key presses:

- **The browser.** A few combinations (`Ctrl+N/T/W` and their Shift variants) are handled before the page and cannot be intercepted. Everything else, such as `Ctrl+U` (view source), is cancelled by `preventDefault()`.
- **DevTools.** DevTools injects a `keydown` listener on the panel document, in the bubble phase, that forwards its currently applicable shortcuts to the DevTools window (`forwardKeyboardEvent` in `front_end/models/extensions/ExtensionAPI.ts` of devtools-frontend). An event that stops propagating before it bubbles to the document is never forwarded.
- **The operating system.** Linux input methods (IBus, fcitx5, GTK) take `Ctrl+Shift+U` for Unicode entry before the page sees it.

Before this change the panel had five independent `keydown` listeners with slightly different modifier handling (`e.key === 'z'`, `event.code === 'KeyL'`, `ctrlKey || metaKey`), and no list of which keys were in use.

## Decisions

### One keymap, one dispatcher

`js/ui/keymap.js` holds every shortcut as `id → { keys, description }`. Features attach behavior with `shortcuts.register(id, { target, when, run })` and never look at key events themselves. `js/core/shortcuts.js` installs a single capture-phase `keydown` listener on the document; when it runs a shortcut it calls `preventDefault()` and `stopPropagation()`, which cancels the browser default and keeps the event away from the DevTools forwarder.

A handler may be registered several times for one id (for example once per editor). `target` limits a handler to events from inside an element, `when` adds a runtime condition, and a handler that returns `false` declines the key.

Alternative considered: keep per-element listeners and share only a `matches(event, 'Mod+U')` helper. Rejected because conflicts would stay invisible and each listener would still have to remember to stop propagation.

### Conventions for choosing keys

| Form | Use for |
| --- | --- |
| `Mod+Key` | Frequent actions inside a focused editor (send, undo, URL-encode). |
| `Mod+Shift+Key` | Panel layout and navigation. Used sparingly, because DevTools uses this space heavily. |
| `Mod+E`, then a key | Transforms of the selected text. A letter encodes, Shift plus the letter decodes. |

`Mod` is `Cmd` on macOS and `Ctrl` elsewhere. A key combination has one meaning across the whole panel. Letters, digits and punctuation match the physical key (`event.code`), so shortcuts keep their position on non-Latin layouts; named keys such as `Enter` match the produced key.

Burp Suite is the inspiration for `Mod+U`, but its pairing of `Ctrl+Shift+<letter>` for the reverse operation is not followed: that space collides with DevTools and, for `U`, with Linux Unicode entry. The reverse operation lives behind the leader key instead.

### Reserved keys are data, enforced by a test

`RESERVED_STROKES` lists combinations a shortcut may not use, each with its reason: keys the browser will not give up, the Linux Unicode key, the DevTools shortcuts people use while the panel has focus, and basic text editing. `validateKeymap()` reports reserved keys, duplicates, a key used both directly and as a leader, first steps without `Mod`, and missing descriptions. `tests/shortcuts.test.js` runs it over the real keymap, so a bad binding fails the suite instead of breaking the panel at load.

### Leader keys

A two-step binding such as `Mod+E Shift+U` makes its first step a leader. After the leader the registry waits for one more key with no timeout, and tells subscribers which continuations exist; `js/ui/shortcut-hints.js` renders them in a small popup at the bottom of the element that had focus. The next non-modifier key is always consumed: a match runs the action, anything else (including Escape) cancels. Pointer use or losing focus also cancels. Focus never leaves the editor, so its selection is still there when the transform runs.

### Selection transforms

`js/ui/selection-transforms.js` owns the transform table used by both the context menu and the shortcuts. The shortcut path replaces exactly the selected text (the context menu trims it), keeps the result selected, and silently does nothing when the text cannot be converted. In the Raw textarea it inserts through `execCommand('insertText')` so the edit joins the native undo stack and fires `input`, which keeps the Pretty view in sync; in the Pretty editor it records the content before and after on the existing undo stack.

## Risks

- The reserved list is curated by hand. DevTools decides at panel load which of its shortcuts to forward, so the list names the well-known ones instead of mirroring DevTools exactly. Because handled events stop propagating, a missed entry costs a shadowed DevTools shortcut while the panel has focus, never a double action.
- `Mod+E` is the browser's "search from the address bar" key on Linux and Windows. It is cancellable and only claimed while a request editor has focus.
