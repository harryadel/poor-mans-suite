// Background Capture Module - Pure logic for the background service worker's
// webRequest-based capture, kept separate from background.js so it can be
// unit tested without a chrome.* environment.

/**
 * Reconstructs a webRequest-captured request body as a binary-safe string:
 * one JS character per captured byte, via a Latin-1 (ISO-8859-1) mapping.
 *
 * chrome.webRequest's requestBody.raw carries the literal bytes placed on the
 * wire, file content included - but those bytes are arbitrary binary data,
 * not text. Decoding them as UTF-8 (the natural-looking choice) silently
 * replaces every byte that isn't part of a valid UTF-8 sequence with U+FFFD,
 * which is nearly every byte in an image, a PDF, or any other non-text
 * upload. Latin-1 maps byte values 0x00-0xFF directly to code points
 * 0x00-0xFF, so no byte is ever lost; the string this returns is a byte
 * array in disguise, meant to be mapped back the same way, not displayed
 * as-is or re-encoded with TextEncoder.
 *
 * @param {Object} requestBody - chrome.webRequest's details.requestBody
 * @returns {string|null} A binary-safe string of the captured body, or null
 *   when no body could be reconstructed
 */
export function decodeRawBody(requestBody) {
    if (!requestBody) return null;

    if (requestBody.raw && requestBody.raw.length > 0) {
        try {
            let result = '';
            for (const chunk of requestBody.raw) {
                if (!chunk.bytes) continue;
                const bytes = new Uint8Array(chunk.bytes);
                // String.fromCharCode in bounded batches avoids a call-stack
                // blowup from spreading a very large byte array as arguments.
                const BATCH = 0x8000;
                for (let i = 0; i < bytes.length; i += BATCH) {
                    result += String.fromCharCode.apply(null, bytes.subarray(i, i + BATCH));
                }
            }
            return result;
        } catch (e) {
            console.error('Error decoding request body:', e);
            return null;
        }
    }

    if (requestBody.formData) {
        const params = new URLSearchParams();
        for (const [key, values] of Object.entries(requestBody.formData)) {
            values.forEach(value => params.append(key, value));
        }
        return params.toString();
    }

    return null;
}

/**
 * Builds the request-map record stored for a webRequest onBeforeRequest
 * event. Pure aside from reading Date.now(), so its shape stays easy to
 * assert on in tests independent of the service worker's own state.
 * @param {Object} details - chrome.webRequest's onBeforeRequest details
 * @returns {Object} The record to store, keyed by details.requestId by the caller
 */
export function buildCapturedRequestRecord(details) {
    return {
        requestId: details.requestId,
        url: details.url,
        method: details.method,
        type: details.type,
        timeStamp: Date.now(),
        requestBody: decodeRawBody(details.requestBody),
        tabId: details.tabId,
        initiator: details.initiator
    };
}
