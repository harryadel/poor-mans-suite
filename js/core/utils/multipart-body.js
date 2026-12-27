// Multipart body fidelity: recover a multipart/form-data body's true captured
// bytes - when chrome.devtools.network's HAR-based capture dropped them, and
// allow the user to supply file bytes Chrome's capture APIs never expose.
// Mirrors request-body.js's JSON fidelity (show a readable form, substitute the
// true captured bytes at send time when unedited), but for multipart bodies
// there is no reformatting step: the body shown and the body captured are the
// same text, modulo line endings the contenteditable editor may have collapsed.
import { matchRawCapture } from '../../network/raw-body-cache.js';
import { splitRequestText } from './request-body.js';
import { bytesToByteString } from './byte-string.js';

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

    const tabId = typeof request?.tabId === 'number' ? request.tabId : inspectedTabId();
    return matchRawCapture({
        method: request?.request?.method,
        url: request?.request?.url,
        tabId,
        capturedAt: request?.capturedAt
    });
}

function normalizeLineEndings(text) {
    return text.replace(/\r\n|\r/g, '\n');
}

function getBoundary(contentType) {
    if (!isMultipartContentType(contentType)) return null;
    const boundaryMatch = contentType.match(/boundary=("?)([^;"]+)\1/i);
    return boundaryMatch ? boundaryMatch[2] : null;
}

function getRequestContentType(requestText) {
    const parts = splitRequestText(requestText);
    if (!parts) return null;
    const match = parts.head.match(/^content-type\s*:\s*(.*)$/im);
    return match ? match[1].trim() : null;
}

/**
 * Locates every part in a multipart body, returning file parts (any part whose
 * headers contain filename=) with their ordinal among file parts and whether
 * their content is empty currently. Content offsets are exact string indices
 * into bodyText, whose characters may represent raw bytes.
 */
function parseMultipartFileParts(bodyText, contentType) {
    const boundary = getBoundary(contentType);
    if (!boundary || typeof bodyText !== 'string') return [];

    const delimiter = `--${boundary}`;
    const markers = [];
    let searchFrom = 0;
    while (searchFrom <= bodyText.length) {
        const start = bodyText.indexOf(delimiter, searchFrom);
        if (start === -1) break;
        searchFrom = start + delimiter.length;

        // A boundary is only a delimiter at the start of a line (RFC 2046).
        if (start > 0 && bodyText[start - 1] !== '\n') continue;

        const after = start + delimiter.length;
        const closing = bodyText.startsWith('--', after);
        let contentStart = after;
        if (!closing) {
            if (bodyText.startsWith('\r\n', after)) contentStart = after + 2;
            else if (bodyText.startsWith('\n', after)) contentStart = after + 1;
            else continue;
        }
        markers.push({ start, contentStart, closing });
    }

    const fileParts = [];
    let fileIndex = 0;
    for (let i = 0; i < markers.length; i++) {
        const marker = markers[i];
        if (marker.closing) continue;
        const next = markers[i + 1];
        if (!next) continue;

        const partStart = marker.contentStart;
        const partEnd = next.start;
        const partText = bodyText.slice(partStart, partEnd);

        let separatorIndex = partText.indexOf('\r\n\r\n');
        let separatorLength = 4;
        if (separatorIndex === -1) {
            separatorIndex = partText.indexOf('\n\n');
            separatorLength = 2;
        }
        if (separatorIndex === -1) continue;

        const headerText = partText.slice(0, separatorIndex);
        const filenameMatch = headerText.match(/filename\s*=\s*(?:"([^"]*)"|([^;\r\n]*))/i);
        if (!filenameMatch) continue;

        const filename = (filenameMatch[1] !== undefined ? filenameMatch[1] : filenameMatch[2]).trim();
        const separatorEnd = separatorIndex + separatorLength;
        let trailingNewline = 0;
        if (partText.length - 2 >= separatorEnd && partText.endsWith('\r\n')) trailingNewline = 2;
        else if (partText.length - 1 >= separatorEnd && partText.endsWith('\n')) trailingNewline = 1;

        const contentStart = partStart + separatorEnd;
        const contentEnd = partEnd - trailingNewline;
        const content = bodyText.slice(contentStart, contentEnd);
        fileParts.push({
            index: fileIndex++,
            filename,
            contentStart,
            contentEnd,
            hasContent: content.length > 0
        });
    }
    return fileParts;
}

/**
 * Lists every file part in a multipart body, including whether Chrome's
 * capture left its content empty.
 * @param {string} bodyText - Multipart body text
 * @param {string|null|undefined} contentType - Content-Type header value
 * @returns {Array<{index: number, filename: string, hasContent: boolean}>}
 */
export function listMultipartFileParts(bodyText, contentType) {
    return parseMultipartFileParts(bodyText, contentType).map(({ index, filename, hasContent }) => ({
        index,
        filename,
        hasContent
    }));
}

/**
 * Returns only the file parts whose content is empty - what an uncaptured file
 * upload looks like once chrome.devtools.network's HAR capture (and Chrome's
 * webRequest capture, which omits uploaded file bytes too) dropped them.
 */
export function listEmptyFileParts(bodyText, contentType) {
    return listMultipartFileParts(bodyText, contentType).filter(part => !part.hasContent);
}

/**
 * Snapshot of the request text's multipart file parts, used by the pre-send
 * attachment bar and Send guard to decide what still needs file bytes.
 * @param {string} requestText - Raw request text from the editor
 * @returns {{contentType: string|null, fileParts: Array, emptyFileParts: Array}}
 */
export function getMultipartRequestParts(requestText) {
    const contentType = getRequestContentType(requestText);
    if (!isMultipartContentType(contentType)) {
        return { contentType, fileParts: [], emptyFileParts: [] };
    }
    const parts = splitRequestText(requestText);
    if (!parts) return { contentType, fileParts: [], emptyFileParts: [] };
    const fileParts = listMultipartFileParts(parts.body, contentType);
    return {
        contentType,
        fileParts,
        emptyFileParts: fileParts.filter(part => !part.hasContent)
    };
}

/**
 * Detects a multipart body whose file part (a Content-Disposition with
 * filename=) has no content between its headers and the next boundary.
 * @param {string} bodyText - The multipart body (editor text, before any substitution)
 * @param {string|null|undefined} contentType - The request's Content-Type header value
 * @returns {boolean} Whether a file part with no content was found
 */
export function hasEmptyFilePart(bodyText, contentType) {
    return listEmptyFileParts(bodyText, contentType).length > 0;
}

/**
 * Inserts user-supplied file bytes into matching file parts of a multipart
 * body. Both bodyText and attachment bytes are binary-safe latin1 strings, so
 * arbitrary file bytes survive verbatim. An attachment whose recorded filename
 * no longer matches the part is skipped, so editing a filename in the editor
 * cannot silently attach the wrong file.
 * @param {string} bodyText - Multipart body (latin1 byte string or plain text)
 * @param {string} contentType - Content-Type header value with boundary
 * @param {Array<{index: number, filename?: string, bytes: string}>} attachments
 * @returns {string} The body with matching file parts' content replaced
 */
export function applyMultipartFileContents(bodyText, contentType, attachments) {
    if (!isMultipartContentType(contentType) || typeof bodyText !== 'string') return bodyText;
    if (!Array.isArray(attachments) || attachments.length === 0) return bodyText;

    const byIndex = new Map();
    for (const attachment of attachments) {
        if (!attachment || typeof attachment.index !== 'number' || typeof attachment.bytes !== 'string') continue;
        byIndex.set(attachment.index, attachment);
    }
    if (byIndex.size === 0) return bodyText;

    const parts = parseMultipartFileParts(bodyText, contentType);
    const replacements = [];
    for (const part of parts) {
        const attachment = byIndex.get(part.index);
        if (!attachment) continue;
        if (typeof attachment.filename === 'string' && attachment.filename !== part.filename) continue;
        replacements.push({ ...part, bytes: attachment.bytes });
    }
    if (replacements.length === 0) return bodyText;

    let result = bodyText;
    for (const replacement of replacements.sort((a, b) => b.contentStart - a.contentStart)) {
        result = result.slice(0, replacement.contentStart) + replacement.bytes + result.slice(replacement.contentEnd);
    }
    return result;
}

/**
 * Turns the editor's multipart request text into the text to transmit. When
 * the editor's body matches the raw-captured body with line endings
 * normalized - the only difference a contenteditable round trip is expected
 * to introduce - the captured body is substituted exactly as captured. The
 * captured body is a byte-per-character (latin1) string, not text: a
 * substituted body must reach the wire as the literal bytes it represents,
 * not be treated as further editable or UTF-8-encodable text. `raw` tells the
 * caller a substitution happened, so it can skip any text-oriented line-ending
 * normalization and send the body as literal bytes instead of a UTF-8 string.
 *
 * Chrome never exposes an uploaded file's contents to extensions (both HAR and
 * webRequest captures omit them), so the user can attach replacement file bytes
 * through `fileContents`; they are inserted into the matching file parts at
 * send time and likewise force the raw-byte path.
 * @param {string} requestText - Raw request text from the editor
 * @param {string|null} capturedBody - Raw-captured body for this request, or null
 * @param {Array<{index: number, filename?: string, bytes: string}>} [fileContents]
 *   User-attached file bytes (binary-safe latin1 strings) to place in file parts
 * @returns {{ text: string, raw: boolean }} The request text with the body to
 *   send, and whether that body is a literal byte string
 */
export function toWireMultipartBody(requestText, capturedBody, fileContents = []) {
    let result = { text: requestText, raw: false };
    if (typeof requestText !== 'string') return result;

    if (capturedBody) {
        const parts = splitRequestText(requestText);
        if (parts && normalizeLineEndings(parts.body) === normalizeLineEndings(capturedBody)) {
            result = { text: parts.head + capturedBody, raw: true };
        }
    }

    if (!Array.isArray(fileContents) || fileContents.length === 0) return result;

    const wireParts = splitRequestText(result.text);
    if (!wireParts) return result;
    const contentType = getRequestContentType(result.text);
    if (!isMultipartContentType(contentType)) return result;

    // A non-raw editor body is JS text, so its UTF-8 bytes are what would have
    // gone on the wire; work in that byte space before injecting file bytes.
    const bodyBytes = result.raw
        ? wireParts.body
        : bytesToByteString(new TextEncoder().encode(wireParts.body.replace(/\r\n|\r|\n/g, '\r\n')));
    const withFiles = applyMultipartFileContents(bodyBytes, contentType, fileContents);
    if (withFiles === bodyBytes) return result;

    return { text: wireParts.head + withFiles, raw: true };
}
