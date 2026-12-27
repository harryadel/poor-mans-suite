// The panel's keyboard shortcuts, all in one place.
//
// Conventions (see "Keyboard Shortcuts" in Agent.md):
//   Mod+Key          frequent actions inside a focused editor.
//   Mod+Shift+Key    panel layout and navigation. Use sparingly: DevTools lives here too.
//   Mod+E, then key  transforms of the selected text. A letter encodes, Shift+letter decodes.
// A key has one meaning across the whole panel, and nothing in RESERVED_STROKES may be bound.
// tests/shortcuts.test.js checks this table against those rules.
import { createShortcutRegistry } from '../core/shortcuts.js';

export const KEYMAP = {
    'editor.send': { keys: 'Mod+Enter', description: 'Send request' },
    'editor.undo': { keys: 'Mod+Z', description: 'Undo' },
    'editor.redo': { keys: 'Mod+Y', description: 'Redo' },
    'editor.redo-alt': { keys: 'Mod+Shift+Z', description: 'Redo' },

    'transform.url-encode': { keys: 'Mod+U', description: 'URL-encode selection' },
    'transform.menu.url-encode': { keys: 'Mod+E U', description: 'URL encode' },
    'transform.menu.url-decode': { keys: 'Mod+E Shift+U', description: 'URL decode' },
    'transform.menu.base64-encode': { keys: 'Mod+E B', description: 'Base64 encode' },
    'transform.menu.base64-decode': { keys: 'Mod+E Shift+B', description: 'Base64 decode' },
    'transform.menu.jwt-decode': { keys: 'Mod+E J', description: 'JWT decode' },

    'layout.toggle-request-list': { keys: 'Mod+Shift+L', description: 'Toggle the request list (compact layout)' },
    'layout.next-tab': { keys: 'Mod+Shift+Period', description: 'Next tab (compact layout)' },
    'layout.previous-tab': { keys: 'Mod+Shift+Comma', description: 'Previous tab (compact layout)' }
};

// Which selection transform each shortcut applies (keys of TRANSFORMS in selection-transforms.js).
export const TRANSFORM_SHORTCUTS = {
    'transform.url-encode': 'url-encode-key',
    'transform.menu.url-encode': 'url-encode-key',
    'transform.menu.url-decode': 'url-decode',
    'transform.menu.base64-encode': 'base64-encode',
    'transform.menu.base64-decode': 'base64-decode',
    'transform.menu.jwt-decode': 'jwt-decode'
};

export const shortcuts = createShortcutRegistry(KEYMAP);
