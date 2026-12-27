// Request body fidelity: show a JSON body indented without altering it, and map
// the editor's text back to the captured body when that body is unedited.

const JSON_WHITESPACE = new Set([' ', '\t', '\n', '\r']);

/**
 * Indents a JSON document by re-spacing its original text. Unlike a
 * JSON.parse/JSON.stringify round trip, no token is rewritten: large integers,
 * number spellings, string escapes, duplicate keys and key order all survive.
 * @param {string} text - Body text
 * @returns {string} The indented body, or the text unchanged when it is not valid JSON
 */
export function formatJsonBody(text) {
    if (typeof text !== 'string' || text === '') return text;

    try {
        JSON.parse(text);
    } catch {
        return text;
    }

    // The text is known to be well formed from here on, so the scan only has to
    // tell strings, structural characters and whitespace apart.
    const parts = [];
    let depth = 0;
    const lineBreak = () => '\n' + '  '.repeat(depth);

    for (let i = 0; i < text.length; i++) {
        const ch = text[i];

        if (ch === '"') {
            const start = i;
            i++;
            while (text[i] !== '"') {
                if (text[i] === '\\') i++;
                i++;
            }
            parts.push(text.slice(start, i + 1));
        } else if (ch === '{' || ch === '[') {
            let next = i + 1;
            while (JSON_WHITESPACE.has(text[next])) next++;

            if (text[next] === '}' || text[next] === ']') {
                parts.push(ch + text[next]);
                i = next;
            } else {
                depth++;
                parts.push(ch + lineBreak());
            }
        } else if (ch === '}' || ch === ']') {
            depth--;
            parts.push(lineBreak() + ch);
        } else if (ch === ',') {
            parts.push(',' + lineBreak());
        } else if (ch === ':') {
            parts.push(': ');
        } else if (!JSON_WHITESPACE.has(ch)) {
            parts.push(ch);
        }
    }

    return parts.join('');
}

/**
 * @param {Object} request - Captured request entry
 * @returns {string} The body as captured, or '' when there is none
 */
export function getCapturedBody(request) {
    const text = request?.request?.postData?.text;
    return typeof text === 'string' ? text : '';
}

// Bulk Replay maps thousands of requests that share one captured body.
let lastCapturedBody = null;
let lastDisplayBody = null;

function getDisplayBody(capturedBody) {
    if (capturedBody !== lastCapturedBody) {
        lastDisplayBody = formatJsonBody(capturedBody);
        lastCapturedBody = capturedBody;
    }
    return lastDisplayBody;
}

// Splits raw request text where the request parsers do: at the first blank line
// after the request line. Exported for reuse by multipart-body.js, which needs
// the same split to compare and substitute a multipart body.
export function splitRequestText(text) {
    let lineStart = text.indexOf('\n') + 1;
    if (lineStart === 0) return null;

    while (lineStart < text.length) {
        let lineEnd = text.indexOf('\n', lineStart);
        if (lineEnd === -1) lineEnd = text.length;

        if (text.slice(lineStart, lineEnd).trim() === '') {
            if (lineEnd === text.length) return null;
            return { head: text.slice(0, lineEnd + 1), body: text.slice(lineEnd + 1) };
        }
        lineStart = lineEnd + 1;
    }

    return null;
}

/**
 * Turns the editor's request text into the text to transmit. A body that is
 * still the indented form of the captured body is replaced by the captured
 * body itself, so an unedited replay is byte for byte what was captured.
 * An edited body, and everything outside the body, is returned as written.
 * @param {string} requestText - Raw request text from the editor
 * @param {string} capturedBody - Body of the captured request the text belongs to
 * @returns {string} Raw request text with the body to send
 */
export function toWireRequestText(requestText, capturedBody) {
    if (typeof requestText !== 'string' || !capturedBody) return requestText;

    const displayBody = getDisplayBody(capturedBody);
    if (displayBody === capturedBody) return requestText;

    const parts = splitRequestText(requestText);
    if (!parts || parts.body !== displayBody) return requestText;

    return parts.head + capturedBody;
}
