// Captured JSON request -> request editor -> Send: the body must survive unchanged.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ elements: {}, sendRequest: vi.fn() }));

vi.mock('../js/ui/main-ui.js', () => ({ elements: mocks.elements }));
vi.mock('../js/network/request-sender.js', () => ({ sendRequest: mocks.sendRequest }));
vi.mock('../js/ui/json-view.js', () => ({
    generateJsonView: () => document.createTextNode('response')
}));

import { events, EVENT_NAMES } from '../js/core/events.js';
import { state } from '../js/core/state.js';
import { clearRepeaterContext } from '../js/features/repeater-context.js';
import { handleSendRequest } from '../js/network/handler.js';
import { selectRequest } from '../js/ui/request-editor.js';

const CAPTURED_BODY = '{"id":12345678901234567890,"price":1.0,"note":"caf\\u00e9","role":"user","role":"admin"}';

function capturedPost(body) {
    return {
        request: {
            method: 'POST',
            url: 'https://api.example.test/items',
            httpVersion: 'HTTP/1.1',
            headers: [
                { name: 'Host', value: 'api.example.test' },
                { name: 'Content-Type', value: 'application/json' }
            ],
            postData: { mimeType: 'application/json', text: body }
        }
    };
}

function sentBody() {
    return mocks.sendRequest.mock.calls.at(-1)[1].body;
}

describe('replaying a captured JSON request', () => {
    let editor;

    beforeEach(() => {
        events.removeAllListeners();
        clearRepeaterContext();
        mocks.sendRequest.mockReset();
        mocks.sendRequest.mockResolvedValue({
            duration: 1, size: 2, status: 200, statusText: 'OK', headers: new Headers(), body: 'ok'
        });

        // jsdom has no innerText; the editor's text nodes carry its line breaks.
        editor = document.createElement('div');
        Object.defineProperty(editor, 'innerText', {
            configurable: true,
            get() { return this.textContent; }
        });

        Object.assign(mocks.elements, {
            rawRequestInput: editor,
            rawRequestTextarea: document.createElement('textarea'),
            useHttpsCheckbox: document.createElement('input'),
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

        events.on(EVENT_NAMES.UI_REQUEST_SELECTED, ({ rawText, useHttps }) => {
            editor.innerHTML = rawText;
            mocks.elements.useHttpsCheckbox.checked = useHttps;
        });

        state.requests = [capturedPost(CAPTURED_BODY)];
        state.selectedRequest = null;
        state.undoStack = [];
        state.redoStack = [];
        state.requestHistory = [];
        state.historyIndex = -1;
        state.currentResponse = null;
        state.regularRequestBaseline = null;
    });

    it('shows the body indented with every value as captured', () => {
        selectRequest(0);

        expect(editor.textContent).toContain([
            '{',
            '  "id": 12345678901234567890,',
            '  "price": 1.0,',
            '  "note": "caf\\u00e9",',
            '  "role": "user",',
            '  "role": "admin"',
            '}'
        ].join('\n'));
        expect(state.undoStack[0]).toBe(editor.textContent);
    });

    it('sends the captured body byte for byte when nothing was edited', async () => {
        selectRequest(0);

        await handleSendRequest();

        expect(sentBody()).toBe(CAPTURED_BODY);
    });

    it('sends the captured body when only a header was edited', async () => {
        selectRequest(0);
        editor.textContent = editor.textContent.replace('Content-Type: application/json', 'Content-Type: application/json\nX-Role: admin');

        await handleSendRequest();

        const [, options] = mocks.sendRequest.mock.calls.at(-1);
        expect(options.headers['X-Role']).toBe('admin');
        expect(options.body).toBe(CAPTURED_BODY);
    });

    it('sends an edited body exactly as the editor shows it', async () => {
        selectRequest(0);
        editor.textContent = editor.textContent.replace('"price": 1.0', '"price": 0.00');

        await handleSendRequest();

        expect(sentBody()).toBe(editor.textContent.split('\n\n')[1]);
        expect(sentBody()).toContain('"id": 12345678901234567890');
        expect(sentBody()).toContain('"price": 0.00');
    });

    it('sends a non-JSON body as captured', async () => {
        state.requests = [capturedPost('{"unterminated":')];
        selectRequest(0);

        await handleSendRequest();

        expect(sentBody()).toBe('{"unterminated":');
    });
});
