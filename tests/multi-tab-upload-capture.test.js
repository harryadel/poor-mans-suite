// Other-tab request entries must retain their source tab id so an upload
// capture from that tab can be matched to the request.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { state } from '../js/core/state.js';
import { initMultiTabCapture } from '../js/network/multi-tab.js';
import {
    recordUploadCapture,
    attachCapturedUploadToRequest,
    clearUploadCaptureCache
} from '../js/network/upload-captures.js';
import {
    getMultipartFileAttachments,
    clearMultipartFileAttachments
} from '../js/network/multipart-attachments.js';

function createPort() {
    const messageListeners = [];
    const disconnectListeners = [];
    return {
        onMessage: { addListener: listener => messageListeners.push(listener) },
        onDisconnect: { addListener: listener => disconnectListeners.push(listener) },
        postMessage: vi.fn(),
        disconnect: vi.fn(),
        emitMessage(message) {
            messageListeners.forEach(listener => listener(message));
        }
    };
}

describe('multi-tab capture and upload matching', () => {
    let port;

    beforeEach(() => {
        clearUploadCaptureCache();
        state.requests = [];
        state.selectedRequest = null;
        vi.stubGlobal('localStorage', {
            getItem: () => null,
            setItem: vi.fn(),
            removeItem: vi.fn(),
            clear: vi.fn()
        });
        document.body.innerHTML = '<button id="multi-tab-btn"></button>';
        port = createPort();
        global.chrome = {
            permissions: {
                contains: vi.fn((permissions, callback) => callback(true))
            },
            runtime: {
                connect: vi.fn(() => port)
            },
            devtools: {
                inspectedWindow: { tabId: 5 }
            }
        };
    });

    afterEach(() => {
        state.requests.forEach(request => clearMultipartFileAttachments(request));
        state.requests = [];
        clearUploadCaptureCache();
        delete global.chrome;
        vi.unstubAllGlobals();
        document.body.innerHTML = '';
    });

    it('keeps the source tab id so uploads from another tab match automatically', () => {
        initMultiTabCapture();
        expect(global.chrome.runtime.connect).toHaveBeenCalled();

        const timeStamp = Date.now();
        port.emitMessage({
            type: 'captured_request',
            data: {
                method: 'POST',
                url: 'https://example.com/upload',
                tabId: 7,
                timeStamp,
                requestHeaders: [{ name: 'Content-Type', value: 'multipart/form-data; boundary=X' }],
                requestBody: 'body',
                statusCode: 200,
                responseHeaders: []
            }
        });

        expect(state.requests).toHaveLength(1);
        const request = state.requests[0];
        expect(request.tabId).toBe(7);
        expect(request.fromOtherTab).toBe(true);

        recordUploadCapture({
            method: 'POST',
            url: 'https://example.com/upload',
            timeStamp,
            parts: [{
                index: 0,
                fieldName: 'avatar',
                filename: 'photo.bin',
                size: 3,
                bytes: btoa('\x00\xffA')
            }]
        }, 7);

        const attached = attachCapturedUploadToRequest(request);
        expect(attached).toEqual([{ index: 0, filename: 'photo.bin', bytes: '\x00\xffA' }]);
        expect(getMultipartFileAttachments(request)).toHaveLength(1);
    });
});
