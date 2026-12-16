import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    recordUploadCapture,
    matchUploadCapture,
    attachCapturedUploadToRequest,
    attachCapturedUploadsToRequests,
    setupUploadCaptureListener,
    clearUploadCaptureCache
} from '../js/network/upload-captures.js';
import {
    setMultipartFileAttachment,
    getMultipartFileAttachments,
    getMultipartFileAttachmentDetails,
    getMultipartFileAttachmentForPart,
    clearCapturedMultipartFileAttachments,
    clearMultipartFileAttachments
} from '../js/network/multipart-attachments.js';

const BINARY = '\x00\x0a\x0d\x80\xff\x41';
const BINARY_BASE64 = btoa(BINARY);

function capture(overrides = {}) {
    return {
        method: 'POST',
        url: 'https://example.com/upload',
        timeStamp: 1_000_000,
        parts: [{
            index: 0,
            fieldName: 'avatar',
            filename: 'photo.bin',
            size: BINARY.length,
            bytes: BINARY_BASE64
        }],
        ...overrides
    };
}

function multipartRequest(overrides = {}) {
    return {
        capturedAt: 1_000_000,
        ...overrides,
        request: {
            method: 'POST',
            url: 'https://example.com/upload',
            headers: [{ name: 'Content-Type', value: 'multipart/form-data; boundary=X' }],
            ...(overrides.request || {})
        }
    };
}

describe('upload capture cache', () => {
    beforeEach(() => {
        clearUploadCaptureCache();
        vi.useFakeTimers();
        vi.setSystemTime(1_000_000);
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('decodes captured base64 bytes into a binary-safe latin1 string and matches by method, url and tab', () => {
        const entry = recordUploadCapture(capture(), 7);
        expect(entry.parts[0].bytes).toBe(BINARY);
        expect(entry.method).toBe('POST');

        const match = matchUploadCapture({
            method: 'post',
            url: 'https://example.com/upload',
            tabId: 7,
            capturedAt: 1_000_000
        });
        expect(match).not.toBeNull();
        expect(match.parts[0].bytes).toBe(BINARY);
        expect(match.parts[0].filename).toBe('photo.bin');
        expect(match.parts[0].fieldName).toBe('avatar');
    });

    it('does not match a different method, url or tab', () => {
        recordUploadCapture(capture(), 7);
        const base = { method: 'POST', url: 'https://example.com/upload', tabId: 7, capturedAt: 1_000_000 };
        expect(matchUploadCapture({ ...base, method: 'PUT' })).toBeNull();
        expect(matchUploadCapture({ ...base, url: 'https://example.com/other' })).toBeNull();
        expect(matchUploadCapture({ ...base, tabId: 8 })).toBeNull();
    });

    it('uses the closest timestamp within the match window and prunes old captures', () => {
        recordUploadCapture(capture({ timeStamp: 1_000_000, parts: [{ ...capture().parts[0], bytes: btoa('first') }] }), 7);
        recordUploadCapture(capture({ timeStamp: 1_002_000, parts: [{ ...capture().parts[0], bytes: btoa('second') }] }), 7);

        const match = matchUploadCapture({
            method: 'POST', url: 'https://example.com/upload', tabId: 7, startedAt: 1_001_800
        });
        expect(match.parts[0].bytes).toBe('second');

        vi.advanceTimersByTime(11 * 60 * 1000);
        expect(matchUploadCapture({
            method: 'POST', url: 'https://example.com/upload', tabId: 7, startedAt: Date.now()
        })).toBeNull();

        vi.advanceTimersByTime(5 * 60 * 1000);
        expect(matchUploadCapture({
            method: 'POST', url: 'https://example.com/upload', tabId: 7, startedAt: 1_002_000
        })).toBeNull();
    });

    it('rejects invalid captures, bad base64, and oversized payloads', () => {
        expect(recordUploadCapture(capture({ method: '' }), 7)).toBeNull();
        expect(recordUploadCapture(capture({ url: 'ftp://example.com/x' }), 7)).toBeNull();
        expect(recordUploadCapture(capture({ timeStamp: Number.NaN }), 7)).toBeNull();
        expect(recordUploadCapture(capture({ parts: [] }), 7)).toBeNull();
        expect(recordUploadCapture(capture({
            parts: [{ ...capture().parts[0], bytes: 'not base64 !!!' }]
        }), 7)).toBeNull();
        expect(recordUploadCapture(capture({
            parts: Array.from({ length: 51 }, (_, index) => ({ ...capture().parts[0], index }))
        }), 7)).toBeNull();
        expect(matchUploadCapture({ method: 'POST', url: 'https://example.com/upload', tabId: 7, capturedAt: 1_000_000 })).toBeNull();
    });

    it('prefers the HAR start time and falls back to capturedAt', () => {
        const started = new Date(1_000_500).toISOString();
        recordUploadCapture(capture({ timeStamp: 1_000_500 }), 7);
        const request = multipartRequest({ tabId: 7, startedDateTime: started, capturedAt: 2_000_000 });
        expect(attachCapturedUploadToRequest(request)).toHaveLength(1);

        const fallback = multipartRequest({ tabId: 7, capturedAt: 1_000_500 });
        const fresh = recordUploadCapture(capture({ timeStamp: 1_000_500 }), 7);
        expect(fresh).not.toBeNull();
        expect(attachCapturedUploadToRequest(fallback)).toHaveLength(1);
    });
});

describe('attaching uploads to requests', () => {
    beforeEach(() => {
        clearUploadCaptureCache();
        vi.useFakeTimers();
        vi.setSystemTime(1_000_000);
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('stores decoded bytes as automatic attachments without mutating the request entry', () => {
        const owner = multipartRequest({ tabId: 3 });
        recordUploadCapture(capture(), 3);
        const before = JSON.stringify(owner);

        const attached = attachCapturedUploadToRequest(owner);

        expect(attached).toEqual([{ index: 0, filename: 'photo.bin', bytes: BINARY }]);
        expect(JSON.stringify(owner)).toBe(before);
        expect(getMultipartFileAttachments(owner)).toEqual([{ index: 0, filename: 'photo.bin', bytes: BINARY }]);
        expect(getMultipartFileAttachmentDetails(owner)).toEqual([
            { index: 0, filename: 'photo.bin', bytes: BINARY, source: 'captured' }
        ]);
        expect(getMultipartFileAttachmentForPart(owner, { index: 0, filename: 'photo.bin' })).toEqual({
            attachment: { index: 0, filename: 'photo.bin', bytes: BINARY },
            source: 'captured'
        });
        expect(getMultipartFileAttachmentForPart(owner, { index: 0, filename: 'other.bin' })).toBeNull();
    });

    it('ignores non-multipart requests and requests with no matching capture', () => {
        const json = multipartRequest({ tabId: 3 });
        json.request.headers = [{ name: 'Content-Type', value: 'application/json' }];
        recordUploadCapture(capture(), 3);
        expect(attachCapturedUploadToRequest(json)).toEqual([]);

        const otherUrl = multipartRequest({ tabId: 3 });
        otherUrl.request.url = 'https://example.com/other';
        expect(attachCapturedUploadToRequest(otherUrl)).toEqual([]);
    });

    it('merges user attachments over captured bytes by part index', () => {
        const owner = multipartRequest({ tabId: 3 });
        recordUploadCapture(capture({
            parts: [
                { ...capture().parts[0], index: 0, filename: 'a.bin', bytes: btoa('auto-a') },
                { ...capture().parts[0], index: 1, filename: 'b.bin', bytes: btoa('auto-b') }
            ]
        }), 3);
        attachCapturedUploadToRequest(owner);
        setMultipartFileAttachment(owner, { index: 0, filename: 'a.bin', bytes: 'user-a' });

        expect(getMultipartFileAttachments(owner)).toEqual([
            { index: 0, filename: 'a.bin', bytes: 'user-a' },
            { index: 1, filename: 'b.bin', bytes: 'auto-b' }
        ]);
        expect(getMultipartFileAttachmentDetails(owner).map(part => part.source)).toEqual(['user', 'captured']);

        clearCapturedMultipartFileAttachments(owner);
        expect(getMultipartFileAttachments(owner)).toEqual([
            { index: 0, filename: 'a.bin', bytes: 'user-a' }
        ]);
        clearMultipartFileAttachments(owner);
        expect(getMultipartFileAttachments(owner)).toEqual([]);
    });

    it('attaches a capture to requests that were listed before it arrived', () => {
        const first = multipartRequest({ tabId: 3 });
        const other = multipartRequest({ tabId: 3, request: { method: 'POST', url: 'https://example.com/other', headers: first.request.headers } });
        recordUploadCapture(capture(), 3);

        expect(attachCapturedUploadsToRequests([first, other])).toBe(1);
        expect(getMultipartFileAttachments(first)).toHaveLength(1);
        expect(getMultipartFileAttachments(other)).toEqual([]);
    });
});

describe('upload capture runtime listener', () => {
    it('records captures forwarded by the bridge with the sender tab id', () => {
        clearUploadCaptureCache();
        const listeners = new Set();
        const chromeApi = {
            runtime: {
                onMessage: {
                    addListener: listener => listeners.add(listener),
                    removeListener: listener => listeners.delete(listener)
                }
            }
        };
        const onCapture = vi.fn();
        const off = setupUploadCaptureListener(onCapture, chromeApi);
        const listener = Array.from(listeners)[0];

        listener({ type: 'other-message' }, { tab: { id: 9 } });
        listener({ type: 'pms-upload-capture', capture: capture({ timeStamp: Date.now() }) }, { tab: { id: 9 } });

        expect(onCapture).toHaveBeenCalledTimes(1);
        expect(onCapture.mock.calls[0][0].tabId).toBe(9);
        expect(matchUploadCapture({
            method: 'POST', url: 'https://example.com/upload', tabId: 9, capturedAt: Date.now()
        })).not.toBeNull();

        off();
        expect(listeners.size).toBe(0);
    });
});
