import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import vm from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

const hookSource = readFileSync(resolve(process.cwd(), 'js/content/upload-hook.js'), 'utf8');

function createHookEnv({ syncReads = false } = {}) {
    const messages = [];
    const events = [];
    const blobs = new Map();
    const listeners = {};
    const native = {
        fetchCalls: [],
        xhrSendCalls: [],
        formSubmitCalls: []
    };

    class FakeBlob {
        constructor(parts = [], options = {}) {
            const bytes = [];
            for (const part of parts) {
                if (part instanceof Uint8Array) bytes.push(...part);
                else if (part instanceof ArrayBuffer) bytes.push(...new Uint8Array(part));
                else if (ArrayBuffer.isView(part)) bytes.push(...new Uint8Array(part.buffer, part.byteOffset, part.byteLength));
                else if (part instanceof FakeBlob) bytes.push(...part._bytes);
                else if (typeof part === 'string') bytes.push(...new TextEncoder().encode(part));
            }
            this._bytes = bytes;
            this.size = bytes.length;
            this.type = options.type || '';
        }

        async arrayBuffer() {
            const bytes = Uint8Array.from(this._bytes);
            return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
        }
    }

    class FakeFile extends FakeBlob {
        constructor(parts, name, options = {}) {
            super(parts, options);
            this.name = name;
        }
    }

    class FakeFormData {
        constructor(form) {
            this._entries = [];
            if (form && Array.isArray(form._entries)) {
                this._entries.push(...form._entries);
            }
        }

        append(name, value) {
            this._entries.push([name, value]);
        }

        set(name, value) {
            this._entries = this._entries.filter(([key]) => key !== name);
            this._entries.push([name, value]);
        }

        entries() {
            return this._entries.values();
        }
    }

    class FakeRequest {
        constructor(url, init = {}) {
            this.url = new URL(url, 'https://example.com/page').href;
            this.method = init.method || 'GET';
            this.body = init.body;
        }
    }

    class FakeXMLHttpRequest {
        open(method, url) {
            this._method = method;
            this._url = url;
        }

        overrideMimeType() {}

        send(body) {
            if (this._url.startsWith('blob:')) {
                this.responseText = String.fromCharCode(...blobs.get(this._url)._bytes.map(b => (b < 0x80 ? b : 0xf700 + b)));
                return;
            }
            native.xhrSendCalls.push({ xhr: this, body });
        }
    }

    function FakeHTMLFormElement() {}

    FakeHTMLFormElement.prototype.submit = function nativeSubmit() {
        native.formSubmitCalls.push(this);
    };

    class FakeElement {
        getAttribute(name) {
            return this._attributes?.[name] ?? null;
        }
    }

    const document = { URL: 'https://example.com/page', baseURI: 'https://example.com/page' };
    const window = {
        Element: FakeElement,
        location: { href: 'https://example.com/page' },
        FormData: FakeFormData,
        Blob: FakeBlob,
        File: FakeFile,
        Request: FakeRequest,
        XMLHttpRequest: FakeXMLHttpRequest,
        HTMLFormElement: FakeHTMLFormElement,
        fetch(...args) {
            native.fetchCalls.push(args);
            return Promise.resolve('native-response');
        },
        addEventListener(type, listener) {
            (listeners[type] ||= []).push(listener);
        },
        dispatchEvent(event) {
            events.push(event);
        },
        postMessage(message, targetOrigin) {
            messages.push({ message, targetOrigin });
        }
    };

    const context = {
        window,
        document,
        Blob: FakeBlob,
        File: FakeFile,
        FormData: FakeFormData,
        Request: FakeRequest,
        XMLHttpRequest: FakeXMLHttpRequest,
        HTMLFormElement: FakeHTMLFormElement,
        URL: class extends URL {
            static createObjectURL(blob) {
                if (!syncReads) throw new Error('blocked by page policy');
                const url = `blob:${blobs.size}`;
                blobs.set(url, blob);
                return url;
            }

            static revokeObjectURL(url) {
                blobs.delete(url);
            }
        },
        CustomEvent: class {
            constructor(type, init) {
                this.type = type;
                this.detail = init.detail;
            }
        },
        btoa,
        setTimeout,
        clearTimeout,
        console,
        Uint8Array,
        Uint8ClampedArray,
        ArrayBuffer,
        DataView,
        TextEncoder
    };
    vm.createContext(context);
    vm.runInContext(hookSource, context);

    return { window, context, messages, events, blobs, listeners, native, Blob: FakeBlob, File: FakeFile, FormData: FakeFormData, HTMLFormElement: FakeHTMLFormElement };
}

const BINARY_BYTES = [0x00, 0x0a, 0x0d, 0x80, 0xff, 0x41];

function decodeCapture(part) {
    return atob(part.bytes);
}

async function flush() {
    await new Promise(resolve => setTimeout(resolve, 0));
    await new Promise(resolve => setTimeout(resolve, 0));
}

describe('page upload hook', () => {
    it('captures binary file parts from fetch(FormData) without delaying the native fetch', async () => {
        const env = createHookEnv();
        const file = new env.File([Uint8Array.from(BINARY_BYTES)], 'avatar.bin', { type: 'application/octet-stream' });
        const form = new env.FormData();
        form.append('csrf', 'abc123');
        form.append('avatar', file);

        const responsePromise = env.window.fetch('/upload', { method: 'post', body: form });

        // The native fetch is called synchronously; reading the file bytes is off the request path.
        expect(env.native.fetchCalls).toHaveLength(1);
        await expect(responsePromise).resolves.toBe('native-response');
        await flush();

        expect(env.messages).toHaveLength(1);
        const { message, targetOrigin } = env.messages[0];
        expect(targetOrigin).toBe('*');
        expect(message.channel).toBe('poor-mans-suite-upload');
        expect(message.type).toBe('capture');
        expect(message.capture.method).toBe('POST');
        expect(message.capture.url).toBe('https://example.com/upload');
        expect(typeof message.capture.timeStamp).toBe('number');
        expect(message.capture.parts).toHaveLength(1);
        expect(message.capture.parts[0]).toMatchObject({
            index: 0,
            fieldName: 'avatar',
            filename: 'avatar.bin',
            size: BINARY_BYTES.length
        });
        expect(decodeCapture(message.capture.parts[0])).toBe(String.fromCharCode(...BINARY_BYTES));
    });

    it('captures a FormData Request passed to fetch', async () => {
        const env = createHookEnv();
        const file = new env.File([Uint8Array.from([0x41, 0x42])], 'a.txt');
        const form = new env.FormData();
        form.append('file', file);
        const request = new env.window.Request('https://example.com/direct', { method: 'PUT', body: form });

        await env.window.fetch(request);
        await flush();

        expect(env.messages).toHaveLength(1);
        expect(env.messages[0].message.capture.method).toBe('PUT');
        expect(env.messages[0].message.capture.url).toBe('https://example.com/direct');
        expect(decodeCapture(env.messages[0].message.capture.parts[0])).toBe('AB');
    });

    it('captures file parts from XMLHttpRequest.send(FormData)', async () => {
        const env = createHookEnv();
        const file = new env.File([Uint8Array.from(BINARY_BYTES)], 'photo.png');
        const form = new env.FormData();
        form.append('file', file);
        const xhr = new env.window.XMLHttpRequest();
        xhr.open('post', '/api/upload');

        xhr.send(form);

        expect(env.native.xhrSendCalls).toHaveLength(1);
        await flush();

        expect(env.messages).toHaveLength(1);
        const capture = env.messages[0].message.capture;
        expect(capture.method).toBe('POST');
        expect(capture.url).toBe('https://example.com/api/upload');
        expect(capture.parts[0].filename).toBe('photo.png');
        expect(decodeCapture(capture.parts[0])).toBe(String.fromCharCode(...BINARY_BYTES));
    });

    function createForm(env, attributes, entries) {
        const form = new env.HTMLFormElement();
        form._attributes = attributes;
        form._entries = entries;
        return form;
    }

    function submitEvent(target, submitter = null) {
        return { target, submitter, defaultPrevented: false, preventDefault: vi.fn() };
    }

    it('reports submitted files before returning so an unloading page cannot lose them', () => {
        const env = createHookEnv({ syncReads: true });
        const file = new env.File([Uint8Array.from([0xef, 0xbb, 0xbf, ...BINARY_BYTES])], 'doc.bin');
        const attributes = { method: 'post', enctype: 'multipart/form-data', action: '/submit' };
        const event = submitEvent(createForm(env, attributes, [['doc', file]]));

        env.listeners.submit[0](event);

        expect(event.preventDefault).not.toHaveBeenCalled();
        expect(env.events).toHaveLength(1);
        expect(env.events[0].type).toBe('poor-mans-suite-upload');
        const capture = JSON.parse(env.events[0].detail);
        expect(capture).toMatchObject({ method: 'POST', url: 'https://example.com/submit' });
        expect(decodeCapture(capture.parts[0])).toBe(String.fromCharCode(0xef, 0xbb, 0xbf, ...BINARY_BYTES));
        expect(env.native.xhrSendCalls).toHaveLength(0);
        expect(env.blobs.size).toBe(0);
    });

    it('observes multipart form submissions without cancelling or repeating them', async () => {
        const env = createHookEnv();
        const file = new env.File([Uint8Array.from([0x00, 0xff])], 'doc.bin');
        const form = createForm(env, { method: 'post', enctype: 'multipart/form-data', action: '/submit' }, [['note', 'hello'], ['doc', file]]);
        const event = submitEvent(form);

        expect(env.listeners.submit).toHaveLength(1);
        env.listeners.submit[0](event);
        await flush();

        expect(event.preventDefault).not.toHaveBeenCalled();
        expect(env.native.formSubmitCalls).toHaveLength(0);
        expect(env.messages).toHaveLength(1);
        expect(env.messages[0].message.capture.url).toBe('https://example.com/submit');
        expect(decodeCapture(env.messages[0].message.capture.parts[0])).toBe('\x00\xff');
    });

    it('records the destination set by the submit button', async () => {
        const env = createHookEnv();
        const file = new env.File([Uint8Array.from([0x61])], 'a.txt');
        const form = createForm(env, { action: '/draft' }, [['file', file]]);
        const submitter = { _attributes: { formaction: '/publish', formmethod: 'POST', formenctype: 'multipart/form-data' } };

        env.listeners.submit[0](submitEvent(form, submitter));
        await flush();

        expect(env.messages[0].message.capture.url).toBe('https://example.com/publish');
    });

    it('is not confused by fields named action or method, and defaults to the document URL', async () => {
        const env = createHookEnv();
        const file = new env.File([Uint8Array.from([0x61])], 'a.txt');
        const form = createForm(env, { method: 'post', enctype: 'multipart/form-data' }, [['file', file]]);
        form.action = { name: 'action' };
        form.method = { name: 'method' };

        env.listeners.submit[0](submitEvent(form));
        await flush();

        expect(env.messages[0].message.capture.url).toBe('https://example.com/page');
    });

    it('ignores submissions the page cancelled and forms that are not multipart POSTs', async () => {
        const env = createHookEnv();
        const entries = [['file', new env.File([Uint8Array.from([0x61])], 'a.txt')]];
        const multipart = { method: 'post', enctype: 'multipart/form-data' };

        env.listeners.submit[0]({ ...submitEvent(createForm(env, multipart, entries)), defaultPrevented: true });
        env.listeners.submit[0](submitEvent(createForm(env, { method: 'post' }, entries)));
        env.listeners.submit[0](submitEvent(createForm(env, { ...multipart, method: 'get' }, entries)));
        await flush();

        expect(env.messages).toHaveLength(0);
    });

    it('captures form.submit() calls without delaying them', async () => {
        const env = createHookEnv();
        const file = new env.File([Uint8Array.from([0x61])], 'a.txt');
        const form = createForm(env, { method: 'post', enctype: 'multipart/form-data', action: 'https://other.example/upload' }, [['file', file]]);

        env.window.HTMLFormElement.prototype.submit.call(form);
        expect(env.native.formSubmitCalls).toEqual([form]);
        await flush();

        expect(env.messages).toHaveLength(1);
        expect(env.messages[0].message.capture.parts[0].filename).toBe('a.txt');
        expect(env.native.formSubmitCalls).toEqual([form]);
    });

    it('stops and resumes when the Settings switch changes', async () => {
        const env = createHookEnv();
        const upload = async () => {
            const body = new env.FormData();
            body.append('file', new env.File([Uint8Array.from([0x61])], 'a.txt'));
            env.window.fetch('/upload', { method: 'POST', body });
            await flush();
        };
        const setEnabled = (enabled, source = env.window) => env.listeners.message[0]({
            source, data: { channel: 'poor-mans-suite-upload', type: 'set-enabled', enabled }
        });

        setEnabled(false);
        await upload();
        expect(env.native.fetchCalls).toHaveLength(1);
        expect(env.messages).toHaveLength(0);

        setEnabled(true, {});
        await upload();
        expect(env.messages).toHaveLength(0);

        setEnabled(true);
        await upload();
        expect(env.messages).toHaveLength(1);
    });

    it('skips oversized uploads and requests with too many parts instead of truncating', async () => {
        const env = createHookEnv();

        const bigFile = new env.File([], 'big.bin');
        Object.defineProperty(bigFile, 'size', { value: 10 * 1024 * 1024 + 1 });
        const bigForm = new env.FormData();
        bigForm.append('file', bigFile);
        env.window.fetch('/big', { method: 'POST', body: bigForm });
        await flush();
        expect(env.messages).toHaveLength(0);

        const manyForm = new env.FormData();
        for (let i = 0; i < 51; i++) {
            manyForm.append(`f${i}`, new env.File([Uint8Array.from([1])], `f${i}.txt`));
        }
        env.window.fetch('/many', { method: 'POST', body: manyForm });
        await flush();
        expect(env.messages).toHaveLength(0);
    });

    it('ignores non-File fields, GET bodies and non-FormData bodies', async () => {
        const env = createHookEnv();
        const textForm = new env.FormData();
        textForm.append('name', 'value');
        env.window.fetch('/text', { method: 'POST', body: textForm });

        const fileForm = new env.FormData();
        fileForm.append('file', new env.File([Uint8Array.from([1])], 'a.txt'));
        env.window.fetch('/get', { method: 'GET', body: fileForm });
        env.window.fetch('/raw', { method: 'POST', body: 'plain' });
        await flush();

        expect(env.messages).toHaveLength(0);
        expect(env.native.fetchCalls).toHaveLength(3);
    });

    it('keeps unnamed empty file inputs in part order when another file is uploaded', async () => {
        const env = createHookEnv();
        const empty = new env.File([], '', { type: 'application/octet-stream' });
        const selected = new env.File([Uint8Array.from([0x41, 0x42])], 'real.txt');
        const form = new env.FormData();
        form.append('optional', empty);
        form.append('document', selected);

        env.window.fetch('/ordered', { method: 'POST', body: form });
        await flush();

        expect(env.messages).toHaveLength(1);
        const parts = env.messages[0].message.capture.parts;
        expect(parts).toHaveLength(2);
        expect(parts[0]).toMatchObject({ index: 0, fieldName: 'optional', filename: '', size: 0 });
        expect(parts[1]).toMatchObject({ index: 1, fieldName: 'document', filename: 'real.txt', size: 2 });
        expect(decodeCapture(parts[1])).toBe('AB');
    });

    it('does not report a capture when every file input is an unselected empty input', async () => {
        const env = createHookEnv();
        const form = new env.FormData();
        form.append('optional', new env.File([], ''));

        env.window.fetch('/empty-input', { method: 'POST', body: form });
        await flush();

        expect(env.messages).toHaveLength(0);
    });

    it('is idempotent when loaded more than once', async () => {
        const env = createHookEnv();
        vm.runInContext(hookSource, env.context);
        const form = new env.FormData();
        form.append('file', new env.File([Uint8Array.from([1, 2])], 'a.txt'));

        env.window.fetch('/once', { method: 'POST', body: form });
        await flush();

        expect(env.messages).toHaveLength(1);
    });
});
