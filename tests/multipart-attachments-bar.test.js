import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { events, EVENT_NAMES } from '../js/core/events.js';
import {
    renderMultipartAttachmentsBar,
    initMultipartAttachmentsBar
} from '../js/ui/multipart-attachments-bar.js';
import {
    getMultipartFileAttachments,
    clearMultipartFileAttachments
} from '../js/network/multipart-attachments.js';
import {
    recordUploadCapture,
    clearUploadCaptureCache
} from '../js/network/upload-captures.js';

const EMPTY_UPLOAD_BODY =
    '------BOUNDARY\r\n' +
    'Content-Disposition: form-data; name="csrf"\r\n\r\n' +
    'abc123\r\n' +
    '------BOUNDARY\r\n' +
    'Content-Disposition: form-data; name="avatar"; filename="shell.php"\r\n' +
    'Content-Type: application/octet-stream\r\n\r\n\r\n' +
    '------BOUNDARY--';

const RAW_REQUEST =
    'POST /my-account/avatar HTTP/1.1\n' +
    'Host: example.com\n' +
    'Content-Type: multipart/form-data; boundary=----BOUNDARY\n\n' +
    EMPTY_UPLOAD_BODY.replace(/\r\n/g, '\n');

const FILE_BYTES = '\x00\xff\xd8\x0a\x0d\x80PHP';

function makeFile(bytes, name = 'shell.php') {
    const array = Uint8Array.from(bytes, ch => ch.charCodeAt(0));
    return {
        name,
        async arrayBuffer() {
            return array.buffer.slice(array.byteOffset, array.byteOffset + array.byteLength);
        }
    };
}

function makeOwner(overrides = {}) {
    return {
        capturedAt: Date.now(),
        tabId: 4,
        request: {
            method: 'POST',
            url: 'https://example.com/my-account/avatar',
            headers: [{ name: 'Content-Type', value: 'multipart/form-data; boundary=----BOUNDARY' }]
        },
        ...overrides
    };
}

const tick = async () => {
    await Promise.resolve();
    await Promise.resolve();
};

describe('multipart attachments bar', () => {
    let container;
    let owner;

    beforeEach(() => {
        clearUploadCaptureCache();
        vi.useFakeTimers();
        vi.setSystemTime(1_000_000);
        document.body.innerHTML = '';
        events.removeAllListeners();
        container = document.createElement('div');
        document.body.appendChild(container);
        owner = makeOwner();
    });

    afterEach(() => {
        vi.useRealTimers();
        clearMultipartFileAttachments(owner);
        clearUploadCaptureCache();
    });

    it('shows missing file parts and a send-without-files action', () => {
        const result = renderMultipartAttachmentsBar({
            container,
            requestText: RAW_REQUEST,
            ownerRequest: owner,
            highlightMissing: true
        });

        expect(result.visible).toBe(true);
        expect(result.missingParts).toHaveLength(1);
        expect(container.hidden).toBe(false);
        expect(container.classList.contains('attention')).toBe(true);
        expect(container.dataset.multipartAttachmentState).toBe('missing');

        const row = container.querySelector('.multipart-attachment-row');
        expect(row.dataset.filePartIndex).toBe('0');
        expect(row.classList.contains('missing')).toBe(true);
        expect(row.querySelector('.multipart-attachment-name').textContent).toBe('shell.php');
        expect(row.querySelector('.multipart-attachment-status').textContent).toContain('Missing');
        expect(row.querySelector('.multipart-attachment-input').type).toBe('file');
        expect(container.querySelector('.multipart-attachments-hint').textContent).toContain('missing file contents');
        expect(container.querySelector('.multipart-send-without-files').textContent).toBe('Send without files');
    });

    it('hides itself for non-multipart requests and requests with no empty file part', () => {
        renderMultipartAttachmentsBar({ container, requestText: RAW_REQUEST, ownerRequest: owner });
        expect(container.hidden).toBe(false);

        renderMultipartAttachmentsBar({
            container,
            requestText: 'POST /api HTTP/1.1\nHost: example.com\nContent-Type: application/json\n\n{}',
            ownerRequest: owner
        });
        expect(container.hidden).toBe(true);
        expect(container.children).toHaveLength(0);

        const filled = RAW_REQUEST.replace(
            'filename="shell.php"\nContent-Type: application/octet-stream\n\n\n------BOUNDARY--',
            'filename="shell.php"\nContent-Type: application/octet-stream\n\ncontent\n------BOUNDARY--'
        );
        renderMultipartAttachmentsBar({ container, requestText: filled, ownerRequest: owner });
        expect(container.hidden).toBe(true);
    });

    it('attaches a chosen file and shows its manual status and byte count', async () => {
        renderMultipartAttachmentsBar({ container, requestText: RAW_REQUEST, ownerRequest: owner });
        const input = container.querySelector('.multipart-attachment-input');
        Object.defineProperty(input, 'files', { configurable: true, value: [makeFile(FILE_BYTES)] });

        input.dispatchEvent(new Event('change'));
        await tick();

        expect(getMultipartFileAttachments(owner)).toEqual([
            { index: 0, filename: 'shell.php', bytes: FILE_BYTES }
        ]);
        const hint = container.querySelector('.multipart-attachments-hint').textContent;
        expect(hint).toContain('will be sent');
        expect(hint).not.toContain('missing');
        const row = container.querySelector('.multipart-attachment-row');
        expect(row.classList.contains('attached')).toBe(true);
        expect(row.dataset.attachmentSource).toBe('user');
        expect(row.querySelector('.multipart-attachment-status').textContent)
            .toBe(`Attached manually (${FILE_BYTES.length} bytes)`);
        expect(container.querySelector('.multipart-send-without-files')).toBeNull();
        expect(container.dataset.multipartAttachmentState).toBe('ready');
    });

    it('shows automatically captured status without prompting for a file', () => {
        recordUploadCapture({
            method: 'POST',
            url: 'https://example.com/my-account/avatar',
            timeStamp: Date.now(),
            parts: [{
                index: 0,
                fieldName: 'avatar',
                filename: 'shell.php',
                size: FILE_BYTES.length,
                bytes: btoa(FILE_BYTES)
            }]
        }, 4);

        renderMultipartAttachmentsBar({ container, requestText: RAW_REQUEST, ownerRequest: owner });

        const row = container.querySelector('.multipart-attachment-row');
        expect(row.classList.contains('captured')).toBe(true);
        expect(row.dataset.attachmentSource).toBe('captured');
        expect(row.querySelector('.multipart-attachment-status').textContent)
            .toBe(`Captured automatically (${FILE_BYTES.length} bytes)`);
        expect(container.querySelector('.multipart-send-without-files')).toBeNull();
    });

    it('lists multiple file parts and tracks attachments independently', async () => {
        const twoFilesBody =
            '------BOUNDARY\r\n' +
            'Content-Disposition: form-data; name="a"; filename="a.txt"\r\n\r\n\r\n' +
            '------BOUNDARY\r\n' +
            'Content-Disposition: form-data; name="b"; filename="b.bin"\r\n\r\n\r\n' +
            '------BOUNDARY--';
        const requestText =
            'POST /upload HTTP/1.1\nHost: example.com\n' +
            'Content-Type: multipart/form-data; boundary=----BOUNDARY\n\n' +
            twoFilesBody.replace(/\r\n/g, '\n');

        renderMultipartAttachmentsBar({ container, requestText, ownerRequest: owner });
        expect(container.querySelectorAll('.multipart-attachment-row')).toHaveLength(2);

        const secondInput = container.querySelector('.multipart-attachment-input[data-file-part-index="1"]');
        Object.defineProperty(secondInput, 'files', { configurable: true, value: [makeFile('B', 'b.bin')] });
        secondInput.dispatchEvent(new Event('change'));
        await tick();

        expect(getMultipartFileAttachments(owner)).toEqual([
            { index: 1, filename: 'b.bin', bytes: 'B' }
        ]);
        const rows = container.querySelectorAll('.multipart-attachment-row');
        expect(rows[0].classList.contains('missing')).toBe(true);
        expect(rows[1].classList.contains('attached')).toBe(true);
        expect(container.querySelector('.multipart-send-without-files')).not.toBeNull();
    });

    it('invokes the explicit send-without-files action', () => {
        const onSendWithoutFiles = vi.fn();
        renderMultipartAttachmentsBar({
            container,
            requestText: RAW_REQUEST,
            ownerRequest: owner,
            onSendWithoutFiles
        });

        container.querySelector('.multipart-send-without-files').click();

        expect(onSendWithoutFiles).toHaveBeenCalledWith({ ownerRequest: owner });
    });

    it('refreshes on editor input and request selection events', () => {
        const rawInput = document.createElement('div');
        rawInput.textContent = '';
        const bar = initMultipartAttachmentsBar({
            container,
            rawRequestInput: rawInput,
            rawRequestTextarea: document.createElement('textarea')
        });
        expect(container.hidden).toBe(true);

        rawInput.textContent = RAW_REQUEST;
        rawInput.dispatchEvent(new Event('input'));
        expect(container.hidden).toBe(false);

        events.emit(EVENT_NAMES.UI_CLEAR_ALL);
        expect(container.hidden).toBe(true);

        rawInput.textContent = RAW_REQUEST;
        events.emit(EVENT_NAMES.UI_REQUEST_SELECTED, { index: 0, request: owner });
        expect(container.hidden).toBe(false);

        events.emit(EVENT_NAMES.UI_CLEAR_ALL);
        expect(container.hidden).toBe(true);

        bar.destroy();
        rawInput.textContent = RAW_REQUEST;
        rawInput.dispatchEvent(new Event('input'));
        expect(container.hidden).toBe(true);
    });
});
