// Shows the keys available after a leader shortcut (for example Ctrl/Cmd+E) until one is pressed.
import { formatKeys } from '../core/shortcuts.js';
import { shortcuts } from './keymap.js';

/**
 * @param {{ registry?: object, container?: HTMLElement }} [options]
 * @returns {Function} Removes the hint popup and its subscription
 */
export function setupShortcutHints({ registry = shortcuts, container = document.body } = {}) {
    const popup = document.createElement('div');
    popup.className = 'shortcut-hints';
    popup.setAttribute('role', 'status');
    popup.hidden = true;
    container.appendChild(popup);

    const unsubscribe = registry.onPendingChange((pending) => {
        popup.replaceChildren();
        if (!pending) {
            popup.hidden = true;
            return;
        }

        const title = document.createElement('div');
        title.className = 'shortcut-hints-title';
        title.textContent = `${formatKeys(pending.keys)}, then`;
        popup.appendChild(title);

        for (const option of pending.options) {
            const row = document.createElement('div');
            row.className = 'shortcut-hints-row';
            const keys = document.createElement('kbd');
            keys.textContent = formatKeys(option.keys);
            const label = document.createElement('span');
            label.textContent = option.description;
            row.append(keys, label);
            popup.appendChild(row);
        }

        // Sit in the bottom-left corner of the element the leader key was pressed in.
        popup.hidden = false;
        const anchor = pending.anchor instanceof Element ? pending.anchor.getBoundingClientRect() : null;
        if (anchor && anchor.width > 0) {
            const height = popup.offsetHeight;
            popup.style.left = `${Math.max(8, anchor.left + 8)}px`;
            popup.style.top = `${Math.max(8, anchor.bottom - height - 8)}px`;
        }
    });

    return () => {
        unsubscribe();
        popup.remove();
    };
}
