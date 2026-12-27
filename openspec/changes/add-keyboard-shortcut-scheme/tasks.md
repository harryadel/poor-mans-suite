## 1. Shortcut Scheme

- [x] 1.1 Add the shortcut registry: key parsing, a single capture-phase dispatcher with element scope and conditions, leader keys, the reserved-key list, and keymap validation.
- [x] 1.2 Add the panel keymap as the single declaration of every shortcut.
- [x] 1.3 Add the leader-key hint popup and its styling.
- [x] 1.4 Document the shortcut conventions in `Agent.md`.

## 2. Selection Transforms

- [x] 2.1 Move the encode and decode transforms into a shared module and use it from the context menu.
- [x] 2.2 Register `Mod+U` and the `Mod+E` transforms for the Pretty request editor with undo and redo support.
- [x] 2.3 Register the same shortcuts for the Raw request textarea so the Pretty view stays in sync.
- [x] 2.4 Make "URL Encode (Key Char)" encode every character except letters, digits, `-`, and `_`, so `../` becomes `%2E%2E%2F`.

## 3. Existing Shortcuts

- [x] 3.1 Move send, undo, and redo onto the registry.
- [x] 3.2 Move the compact layout's request-list and tab shortcuts onto the registry.

## 4. Verification

- [x] 4.1 Add focused tests for key parsing, dispatch, scope, leader keys, the hint popup, keymap validation of the real keymap, and the transforms in both editor kinds.
- [x] 4.2 Run the focused tests, `npm test`, and `openspec validate add-keyboard-shortcut-scheme --strict`.
- [x] 4.3 Exercise every shortcut against the real panel in Chromium.
