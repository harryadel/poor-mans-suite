// Multipart body fidelity: recover a multipart/form-data body's true captured
// bytes - file content included - when chrome.devtools.network's HAR-based
// capture could not deliver them, but the extension's webRequest-based raw
// capture did. Mirrors request-body.js's JSON fidelity (show a readable form,
// substitute the true captured bytes at send time when unedited), but for
// multipart bodies there is no reformatting step: the body shown and the body
// captured are the same text, modulo line endings the contenteditable editor
// may have collapsed.
import { matchRawCapture } from '../../network/raw-body-cache.js';
import { splitRequestText } from './request-body.js';

function getHeaderValue(headers, name) {
    if (!Array.isArray(headers)) return null;
    const lowerName = name.toLowerCase();
    const header = headers.find(h => h?.name?.toLowerCase() === lowerName);
    return header ? header.value : null;
}

/**
 * @param {string|null|undefined} contentType - A Content-Type header value
 * @returns {boolean} Whether it names a multipart/form-data body
 */
export function isMultipartContentType(contentType) {
    return typeof contentType === 'string' && /^\s*multipart\/form-data/i.test(contentType);
}

function inspectedTabId() {
    try {
        return typeof chrome !== 'undefined' && chrome.devtools && chrome.devtools.inspectedWindow
            ? chrome.devtools.inspectedWindow.tabId
            : undefined;
    } catch {
        return undefined;
    }
}

/**
 * Looks up the raw-captured body for a request, when its Content-Type is
 * multipart/form-data and a webRequest-based capture matches it.
 * @param {Object} request - Captured request entry
 * @returns {string|null} The binary-safe captured body, or null
 */
export function getCapturedMultipartBody(request) {
    const contentType = getHeaderValue(request?.request?.headers, 'content-type');
    if (!isMultipartContentType(contentType)) return null;

    return matchRawCapture({
        method: request?.request?.method,
        url: request?.request?.url,
        tabId: inspectedTabId(),
        capturedAt: request?.capturedAt
    });
}

function normalizeLineEndings(text) {
    return text.replace(/\r\n|\r/g, '\n');
}

/**
 * Detects a multipart body whose file part (a Content-Disposition with
 * filename=) has no content between its headers and the next boundary -
 * what an empty, uncaptured file upload looks like once chrome.devtools.network's
 * HAR-based capture has dropped its bytes.
 * @param {string} bodyText - The multipart body (editor text, before any substitution)
 * @param {string|null|undefined} contentType - The request's Content-Type header value
 * @returns {boolean} Whether a file part with no content was found
 */
export function hasEmptyFilePart(bodyText, contentType) {
    if (!isMultipartContentType(contentType) || typeof bodyText !== 'string') return false;

    const boundaryMatch = contentType.match(/boundary=("?)([^;"]+)\1/i);
    if (!boundaryMatch) return false;

    const segments = bodyText.split(`--${boundaryMatch[2]}`);

    for (const segment of segments) {
        if (!/filename=/i.test(segment)) continue;

        const separator = segment.match(/\r?\n\r?\n/);
        if (!separator) continue;

        const content = segment
            .slice(separator.index + separator[0].length)
            .replace(/\r?\n$/, '');

        if (content === '') return true;
    }

    return false;
}

/**
 * Turns the editor's multipart request text into the text to transmit. When
 * the editor's body matches the raw-captured body with line endings
 * normalized - the only difference a contenteditable round trip is expected
 * to introduce - the captured body is substituted exactly as captured,
 * recovering bytes (file content, real \r\n) the editor's text cannot carry.
 * An edited body, and everything outside the body, is returned as written.
 *
 * The captured body is a byte-per-character (latin1) string, not text: a
 * substituted body must reach the wire as the literal bytes it represents,
 * not be treated as further editable or UTF-8-encodable text. `raw` tells the
 * caller a substitution happened, so it can skip any text-oriented line-ending
 * normalization and send the body as literal bytes instead of a UTF-8 string.
 * @param {string} requestText - Raw request text from the editor
 * @param {string|null} capturedBody - Raw-captured body for this request, or null
 * @returns {{ text: string, raw: boolean }} The request text with the body to
 *   send, and whether that body is the substituted raw captured bytes
 */
export function toWireMultipartBody(requestText, capturedBody) {
    if (typeof requestText !== 'string' || !capturedBody) return { text: requestText, raw: false };

    const parts = splitRequestText(requestText);
    if (!parts) return { text: requestText, raw: false };

    if (normalizeLineEndings(parts.body) !== normalizeLineEndings(capturedBody)) {
        return { text: requestText, raw: false };
    }

    return { text: parts.head + capturedBody, raw: true };
}
