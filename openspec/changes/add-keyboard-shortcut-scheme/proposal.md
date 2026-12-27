## Why

Encoding part of a request takes a right-click and two levels of context menu, although it is done constantly while editing a payload. Adding keys for it exposed a wider gap: each shortcut in the panel is a separate `keydown` listener with its own modifier logic, nothing lists the keys in use, and nothing stops a new shortcut from colliding with DevTools, the browser, or another feature. Burp Suite's scheme cannot simply be copied either, because the panel runs inside DevTools: `Ctrl+R` reloads the inspected page, `Ctrl+Shift+I` closes DevTools, and `Ctrl+Shift+U` is taken by Linux input methods.

## What Changes

- Add one keyboard shortcut scheme for the panel: every shortcut is declared in a single keymap, dispatched from one place, and checked against a list of reserved keys.
- Add leader-key shortcuts: a first key opens a hint popup listing the second keys, so a family of related actions costs one key combination.
- Add selection transforms to the request editor: `Ctrl/Cmd+U` URL-encodes the selection, and `Ctrl/Cmd+E` followed by a key URL-encodes, URL-decodes, Base64-encodes, Base64-decodes, or JWT-decodes it. They work in the Pretty and Raw views.
- Move the existing shortcuts (send, undo, redo, and the compact layout's list and tab keys) onto the scheme without changing their keys.
- Document the conventions for choosing future shortcuts in `Agent.md`.
- Non-goals: user-configurable key bindings, a full shortcut reference dialog, shortcuts in the read-only response view, and changes to the context menu's contents.

## Capabilities

### New Capabilities

- `keyboard-shortcuts`: Defines how panel shortcuts behave in general: precedence over browser and DevTools actions, leader keys and their hint popup, reserved keys, and layout independence.
- `request-editor-selection-transforms`: Defines the keyboard shortcuts that encode and decode the selected text in the request editor.

### Modified Capabilities

None. Existing shortcuts keep their keys and behavior.

## Impact

- New modules `js/core/shortcuts.js`, `js/ui/keymap.js`, `js/ui/shortcut-hints.js`, and `js/ui/selection-transforms.js`; the context menu's encode and decode actions now use the shared transforms.
- `js/ui/ui-utils.js`, `js/ui/request-editor.js`, and `js/ui/layout-mode.js` register their shortcuts instead of matching key events themselves. On macOS the compact layout keys now require `Cmd`, like every other shortcut, where `Ctrl` was previously accepted as well.
- No new permissions, storage, network calls, dependencies, licensing, NOTICE, or production-package changes. Transforms run locally on text already in the editor.
