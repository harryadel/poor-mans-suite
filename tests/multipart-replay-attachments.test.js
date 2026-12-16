// Captured multipart upload -> Send -> warning + file picker -> Send again:
// the selected file's literal bytes must reach the request options.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ elements: {}, sendRequest: vi.fn(), saveEditorState: vi.fn(), refreshActivePreview: vi.fn() }));

vi.mock('../js/ui/main-ui.js', () => ({ elements: mocks.elements }));
vi.mock('../js/network/request-sender.js', () => ({ sendRequest: mocks.sendRequest }));
vi.mock('../js/ui/request-editor.js', () => ({
    saveEditorState: mocks.saveEditorState,
    refreshActivePreview: mocks.refreshActivePreview
}));
vi.mock('../js/ui/json-view.js', () => ({ generateJsonView: () => document.createTextNode('response') }));

import { events } from '../js/core/events.js';
import { state } from '../js/core/state.js';
import { clearRepeaterContext } from '../js/features/repeater-context.js';
import { handleSendRequest } from '../js/network/handler.js';
import { getMultipartFileAttachments, clearMultipartFileAttachments } from '../js/network/multipart-attachments.js';
import { parseRequest } from '../js/network/capture.js';

const EMPTY_UPLOAD_BODY =
    '------BOUNDARY\n' +
    'Content-Disposition: form-data; name="csrf"\n\n' +
    'abc123\n' +
    '------BOUNDARY\n' +
    'Content-Disposition: form-data; name="avatar"; filename="shell.php"\n' +
    'Content-Type: application/octet-stream\n\n\n' +
    '------BOUNDARY--';

const RAW_REQUEST =
    'POST /my-account/avatar HTTP/1.1\n' +
    'Host: example.com\n' +
    'Content-Type: multipart/form-data; boundary=----BOUNDARY\n\n' +
    EMPTY_UPLOAD_BODY;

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

function mockResponse() {
    return {
        duration: 4,
        size: 2,
        status: 200,
        statusText: 'OK',
        headers: new Headers(),
        body: 'ok'
    };
}

describe('replaying a multipart file upload with a user-attached file', () => {
    let editor;
    let owner;

    beforeEach(() => {
        events.removeAllListeners();
        clearRepeaterContext();
        mocks.sendRequest.mockReset();
        mocks.sendRequest.mockResolvedValue(mockResponse());

        editor = document.createElement('div');
        Object.defineProperty(editor, 'innerText', {
            configurable: true,
            value: RAW_REQUEST
        });

        Object.assign(mocks.elements, {
            rawRequestInput: editor,
            rawRequestTextarea: document.createElement('textarea'),
            useHttpsCheckbox: Object.assign(document.createElement('input'), { checked: false }),
            resStatus: document.createElement('span'),
            resTime: document.createElement('span'),
            resSize: document.createElement('span'),
            diffToggle: document.createElement('div'),
            showDiffCheckbox: Object.assign(document.createElement('input'), { checked: false }),
            rawResponseDisplay: document.createElement('div'),
            rawResponseText: document.createElement('pre'),
            hexResponseDisplay: document.createElement('pre'),
            jsonResponseDisplay: document.createElement('div')
        });

        owner = {
            capturedAt: Date.now(),
            request: {
                method: 'POST',
                url: 'https://example.com/my-account/avatar',
                httpVersion: 'HTTP/1.1',
                headers: [
                    { name: 'Host', value: 'example.com' },
                    { name: 'Content-Type', value: 'multipart/form-data; boundary=----BOUNDARY' }
                ],
                postData: { mimeType: 'multipart/form-data; boundary=----BOUNDARY', text: EMPTY_UPLOAD_BODY }
            }
        };
        state.requests = [owner];
        state.selectedRequest = owner;
        state.requestHistory = [];
        state.historyIndex = -1;
        state.currentResponse = null;
        state.regularRequestBaseline = null;
    });

    it('explains the missing file, lets the user attach it, and sends its exact bytes next time', async () => {
        await handleSendRequest();

        // First send: sent empty, warning shown with a file picker per empty file part.
        const firstOptions = mocks.sendRequest.mock.calls[0][1];
        expect(typeof firstOptions.body).toBe('string');
        expect(firstOptions.body).toContain('filename="shell.php"\r\nContent-Type: application/octet-stream\r\n\r\n\r\n------BOUNDARY--');
        const warning = mocks.elements.rawResponseDisplay.querySelector('.multipart-missing-files-warning');
        expect(warning).not.toBeNull();
        expect(warning.textContent).toContain('Chrome does not let extensions read the contents of an uploaded file');
        const input = warning.querySelector('.multipart-missing-file-input');
        expect(input).not.toBeNull();
        expect(Array.from(warning.querySelectorAll('.multipart-missing-file-input'))).toHaveLength(1);

        // Select the file in the picker.
        const file = makeFile(FILE_BYTES);
        Object.defineProperty(input, 'files', { configurable: true, value: [file] });
        input.dispatchEvent(new Event('change'));
        await new Promise(resolve => setTimeout(resolve, 0));

        expect(getMultipartFileAttachments(owner)).toEqual([
            { index: 0, filename: 'shell.php', bytes: FILE_BYTES }
        ]);
        expect(warning.querySelector('.multipart-missing-file-status').textContent).toContain('Attached shell.php');

        // Send again: the exact selected bytes are in the multipart body and no warning is shown.
        mocks.sendRequest.mockClear();
        await handleSendRequest();

        const secondOptions = mocks.sendRequest.mock.calls[0][1];
        expect(secondOptions.body).toBeInstanceOf(Uint8Array);
        const sent = Array.from(secondOptions.body).map(b => String.fromCharCode(b)).join('');
        expect(sent).toContain('filename="shell.php"\r\nContent-Type: application/octet-stream\r\n\r\n' + FILE_BYTES + '\r\n------BOUNDARY--');
        expect(mocks.elements.rawResponseDisplay.querySelector('.multipart-missing-files-warning')).toBeNull();

        // Sanity: the parser saw a valid file part with content.
        const reparsed = parseRequest(RAW_REQUEST.replace(EMPTY_UPLOAD_BODY, sent), false, { rawMultipartBody: true });
        expect(reparsed.options.body).toBeInstanceOf(Uint8Array);
        clearMultipartFileAttachments(owner);
    });
});
