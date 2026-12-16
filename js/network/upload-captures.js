// Panel-side cache of multipart file uploads observed by the page upload hook.
// Chrome's HAR and webRequest capture APIs omit uploaded file contents; the
// page-world hook reports the File/Blob bytes separately, keyed by method, URL,
// tab and send timestamp, so Send and Bulk Replay can inject them exactly.
import { base64ToByteString } from '../core/utils/byte-string.js';
import { isMultipartContentType } from '../core/utils/multipart-body.js';
import { setCapturedMultipartFileAttachments } from './multipart-attachments.js';

const MAX_AGE_MS = 15 * 60 * 1000;
const MATCH_WINDOW_MS = 10 * 60 * 1000;
const MAX_TOTAL_BYTES = 10 * 1024 * 1024;
const MAX_PARTS = 50;
const MAX_ENTRIES = 100;

// Each entry: { method, url, tabId, timeStamp, parts: [{ index, fieldName, filename, bytes }] }
let entries = [];

function prune(now) {
    entries = entries.filter(entry => now - entry.timeStamp <= MAX_AGE_MS);
    if (entries.length > MAX_ENTRIES) {
        entries = entries.slice(entries.length - MAX_ENTRIES);
    }
}

function decodeParts(parts) {
    if (!Array.isArray(parts) || parts.length === 0 || parts.length > MAX_PARTS) return null;

    const decoded = [];
    const seenIndices = new Set();
    let totalBytes = 0;
    for (const part of parts) {
        if (!part || typeof part !== 'object') return null;
        if (!Number.isInteger(part.index) || part.index < 0) return null;
        if (seenIndices.has(part.index)) return null;
        seenIndices.add(part.index);
        if (typeof part.filename !== 'string') return null;
        if (part.fieldName !== undefined && typeof part.fieldName !== 'string') return null;
        if (typeof part.bytes !== 'string') return null;

        let bytes;
        try {
            bytes = base64ToByteString(part.bytes);
        } catch {
            return null;
        }
        totalBytes += bytes.length;
        if (totalBytes > MAX_TOTAL_BYTES) return null;

        decoded.push({
            index: part.index,
            fieldName: part.fieldName || '',
            filename: part.filename,
            bytes
        });
    }
    return decoded;
}

/**
 * Records an upload captured by the page hook, decoding its base64 file bytes
 * into the binary-safe latin1 strings used by the multipart helpers.
 * @param {Object} capture - { method, url, timeStamp, parts }
 * @param {number|undefined} [tabId] - Tab the upload came from
 * @returns {Object|null} The stored entry, or null when invalid
 */
export function recordUploadCapture(capture, tabId = capture?.tabId) {
    if (!capture || typeof capture !== 'object') return null;
    if (typeof capture.method !== 'string' || !capture.method.trim()) return null;
    if (typeof capture.url !== 'string' || !/^https?:/i.test(capture.url)) return null;
    if (typeof capture.timeStamp !== 'number' || !Number.isFinite(capture.timeStamp)) return null;

    const parts = decodeParts(capture.parts);
    if (!parts) return null;

    const entry = {
        method: capture.method.trim().toUpperCase(),
        url: capture.url,
        tabId: typeof tabId === 'number' ? tabId : undefined,
        timeStamp: capture.timeStamp,
        parts
    };
    const now = Date.now();
    entries.push(entry);
    prune(now);
    return entry;
}

/**
 * Finds the best-matching cached upload for a request. Lookups do not consume
 * the entry, so the same captured request can be opened, replayed or inspected
 * repeatedly.
 * @param {Object} query - { method, url, tabId, startedAt, capturedAt }
 * @returns {Object|null} Matching capture entry with decoded parts
 */
export function matchUploadCapture({ method, url, tabId, startedAt, capturedAt } = {}) {
    if (typeof method !== 'string' || !method || typeof url !== 'string' || !url) return null;

    const upperMethod = method.toUpperCase();
    const reference = Number.isFinite(startedAt)
        ? startedAt
        : Number.isFinite(capturedAt)
            ? capturedAt
            : Date.now();
    prune(Date.now());

    let best = null;
    let bestDelta = Infinity;
    for (const entry of entries) {
        if (entry.method !== upperMethod || entry.url !== url) continue;
        if (tabId !== undefined && entry.tabId !== tabId) continue;

        const delta = Math.abs(entry.timeStamp - reference);
        if (delta > MATCH_WINDOW_MS) continue;

        if (
            delta < bestDelta ||
            (delta === bestDelta && best && entry.timeStamp <= reference && best.timeStamp > reference)
        ) {
            best = entry;
            bestDelta = delta;
        }
    }
    return best;
}

/**
 * Timestamp used to align a HAR-style request entry with a page send capture.
 * Prefer the HAR start time, falling back to the panel capture time when a
 * source (such as another tab's background capture) only records that.
 * @param {Object} request - Captured request entry
 * @returns {number|undefined}
 */
export function getRequestUploadCaptureTime(request) {
    if (!request || typeof request !== 'object') return undefined;
    if (typeof request.startedAt === 'number' && Number.isFinite(request.startedAt)) {
        return request.startedAt;
    }
    if (typeof request.startedDateTime === 'string') {
        const parsed = Date.parse(request.startedDateTime);
        if (Number.isFinite(parsed)) return parsed;
    }
    if (typeof request.capturedAt === 'number' && Number.isFinite(request.capturedAt)) {
        return request.capturedAt;
    }
    return undefined;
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

function getHeaderValue(headers, name) {
    if (!Array.isArray(headers)) return null;
    const lowerName = name.toLowerCase();
    const header = headers.find(h => h?.name?.toLowerCase() === lowerName);
    return header ? header.value : null;
}

/**
 * Matches a captured upload to a request and stores its file parts as the
 * request's automatic attachments. Does not mutate the request entry itself.
 * @param {Object} request - Captured request entry
 * @returns {Array<{index: number, filename: string, bytes: string}>} Attached parts
 */
export function attachCapturedUploadToRequest(request) {
    if (!request || typeof request !== 'object' || !request.request) return [];

    const contentType = getHeaderValue(request.request.headers, 'content-type');
    if (!isMultipartContentType(contentType)) return [];

    const tabId = typeof request.tabId === 'number' ? request.tabId : inspectedTabId();
    const reference = getRequestUploadCaptureTime(request);
    const match = matchUploadCapture({
        method: request.request.method,
        url: request.request.url,
        tabId,
        startedAt: reference,
        capturedAt: reference
    });
    if (!match) return [];

    const attachments = match.parts.map(part => ({
        index: part.index,
        filename: part.filename,
        bytes: part.bytes
    }));
    setCapturedMultipartFileAttachments(request, attachments);
    return attachments;
}

/**
 * Attaches any matching cached upload to every multipart request in a list.
 * Used when a capture arrives after its HAR request was already listed.
 * @param {Array<Object>} requests
 * @returns {number} Number of captures attached during this call
 */
export function attachCapturedUploadsToRequests(requests) {
    if (!Array.isArray(requests)) return 0;
    let attached = 0;
    for (const request of requests) {
        if (attachCapturedUploadToRequest(request).length > 0) attached += 1;
    }
    return attached;
}

/**
 * Listens for upload captures forwarded by the isolated-world bridge. The
 * bridge uses chrome.runtime.sendMessage, which reaches the panel directly;
 * sender.tab identifies the source tab.
 * @param {(entry: Object) => void} [onCapture]
 * @param {Object} [chromeApi]
 * @returns {Function} Unsubscribe function
 */
export function setupUploadCaptureListener(onCapture, chromeApi = globalThis.chrome) {
    const runtime = chromeApi?.runtime;
    if (!runtime?.onMessage) return () => {};

    const listener = (message, sender) => {
        if (!message || message.type !== 'pms-upload-capture' || !message.capture) return;
        const entry = recordUploadCapture(message.capture, sender?.tab?.id);
        if (!entry) return;
        if (typeof onCapture === 'function') {
            try {
                onCapture(entry);
            } catch (error) {
                console.error('Error handling upload capture:', error);
            }
        }
    };
    runtime.onMessage.addListener(listener);
    return () => {
        runtime.onMessage.removeListener?.(listener);
    };
}

/**
 * Test-only: clears every cached upload capture.
 */
export function clearUploadCaptureCache() {
    entries = [];
}
