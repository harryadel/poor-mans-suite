// Raw Body Cache - Holds webRequest-captured bodies (binary-safe, including
// the inspected tab's) long enough for the request editor and Send/Bulk
// Replay to look one up by method, URL, and tab. chrome.devtools.network's
// HAR-based capture and chrome.webRequest's capture are two independent,
// asynchronous paths for the same real request, so this cache exists to let
// a later lookup (when the user opens or sends the request) find a webRequest
// capture that may have arrived after the HAR entry did, rather than forcing
// the two to race at capture time.

const MAX_AGE_MS = 60_000;
const MAX_ENTRIES = 200;
const MATCH_WINDOW_MS = 5_000;

// Each entry: { method, url, tabId, timeStamp, body }
let entries = [];

function prune(now) {
    entries = entries.filter(e => now - e.timeStamp <= MAX_AGE_MS);
    if (entries.length > MAX_ENTRIES) {
        entries = entries.slice(entries.length - MAX_ENTRIES);
    }
}

/**
 * Records a webRequest-captured body for later lookup.
 * @param {Object} capture - { method, url, tabId, timeStamp, requestBody }
 *   as delivered by the background port (see background-capture.js)
 */
export function recordRawCapture(capture) {
    if (!capture || typeof capture.requestBody !== 'string') return;

    const now = Date.now();
    entries.push({
        method: capture.method,
        url: capture.url,
        tabId: capture.tabId,
        timeStamp: capture.timeStamp || now,
        body: capture.requestBody
    });
    prune(now);
}

/**
 * Looks up the best-matching cached raw body for a request. Lookups do not
 * consume the entry: the same captured request may be opened, re-opened, or
 * read many times by Bulk Replay before the entry eventually ages out.
 * @param {Object} query - { method, url, tabId, capturedAt }
 * @returns {string|null} The cached binary-safe body, or null if none matches
 */
export function matchRawCapture({ method, url, tabId, capturedAt }) {
    if (!method || !url) return null;

    const reference = typeof capturedAt === 'number' ? capturedAt : Date.now();
    prune(Date.now());

    let best = null;
    let bestDelta = Infinity;

    for (const entry of entries) {
        if (entry.method !== method || entry.url !== url) continue;
        if (tabId !== undefined && entry.tabId !== tabId) continue;

        const delta = Math.abs(entry.timeStamp - reference);
        if (delta > MATCH_WINDOW_MS) continue;

        if (delta < bestDelta) {
            best = entry;
            bestDelta = delta;
        }
    }

    return best ? best.body : null;
}

/**
 * Test-only: clears every cached entry.
 */
export function clearRawCaptureCache() {
    entries = [];
}
