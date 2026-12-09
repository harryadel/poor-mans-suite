// Encode / decode transforms for the selected text of the request editor.
// Shared by the context menu and the keyboard shortcuts in keymap.js.
import { decodeJWT } from '../core/utils/misc.js';

const percentEncode = (code) => '%' + code.toString(16).toUpperCase().padStart(2, '0');

// Each transform throws when the text cannot be converted.
export const TRANSFORMS = {
    'base64-encode': (text) => btoa(unescape(encodeURIComponent(text))),
    'base64-decode': (text) => decodeURIComponent(escape(atob(text))),
    'url-decode': (text) => decodeURIComponent(text),
    // encodeURIComponent leaves . ! ~ * ' ( ) alone; encode them too so `../` becomes `%2E%2E%2F`.
    'url-encode-key': (text) => encodeURIComponent(text)
        .replace(/[.!~*'()]/g, (char) => percentEncode(char.charCodeAt(0))),
    'url-encode-all': (text) => text.split('').map((char) => percentEncode(char.charCodeAt(0))).join(''),
    'url-encode-unicode': (text) => text.split('').map((char) => {
        const code = char.charCodeAt(0);
        return code > 127 ? encodeURIComponent(char) : percentEncode(code);
    }).join(''),
    'jwt-decode': (text) => decodeJWT(text)
};

/**
 * Applies a transform to a string.
 * @returns {string|null} The transformed text, or null when the text cannot be transformed
 * (for example a malformed escape sequence passed to URL decode).
 */
export function transformText(action, text) {
    const transform = TRANSFORMS[action];
    if (!transform || !text) return null;
    try {
        return transform(text);
    } catch (e) {
        return null;
    }
}

/**
 * Replaces the selected text of a textarea and keeps the replacement selected.
 * @returns {boolean} Whether the content changed
 */
export function applyTransformToTextarea(textarea, action) {
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    if (start === end) return false;

    const selected = textarea.value.substring(start, end);
    const transformed = transformText(action, selected);
    if (transformed === null || transformed === selected) return false;

    // execCommand keeps the edit on the textarea's native undo stack and fires `input`.
    let inserted = false;
    if (typeof document.execCommand === 'function') {
        try {
            inserted = document.execCommand('insertText', false, transformed);
        } catch (e) {
            inserted = false;
        }
    }
    if (!inserted) {
        textarea.setRangeText(transformed, start, end, 'select');
        textarea.dispatchEvent(new Event('input', { bubbles: true }));
    }
    textarea.setSelectionRange(start, start + transformed.length);
    return true;
}

/**
 * Replaces the selected text of a contenteditable editor and keeps the replacement selected.
 * @param {HTMLElement} editor
 * @param {string} action
 * @param {Function} [beforeChange] Called once just before the DOM is modified
 * @returns {boolean} Whether the content changed
 */
export function applyTransformToEditable(editor, action, beforeChange) {
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return false;

    const range = selection.getRangeAt(0);
    if (!editor.contains(range.commonAncestorContainer)) return false;

    // Selection.toString() keeps line breaks that Range.toString() drops for <br>/<div> lines.
    const selected = selection.toString() || range.toString();
    const transformed = transformText(action, selected);
    if (transformed === null || transformed === selected) return false;

    if (beforeChange) beforeChange();

    range.deleteContents();
    const textNode = document.createTextNode(transformed);
    range.insertNode(textNode);

    const newRange = document.createRange();
    newRange.selectNodeContents(textNode);
    selection.removeAllRanges();
    selection.addRange(newRange);
    return true;
}
