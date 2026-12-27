// Poor Man's Suite page-world upload capture hook.
// Runs in the MAIN world at document_start so it sees uploads before page code
// sends them. Chrome's extension capture APIs omit uploaded file bytes, but the
// File/Blob objects used to build a FormData upload are available here. This
// script only observes and reports file parts; it never delays or changes the
// page's own requests.
(function installPoorMansSuiteUploadHook() {
    if (window.__poorMansSuiteUploadHookInstalled) return;
    window.__poorMansSuiteUploadHookInstalled = true;

    const CHANNEL = 'poor-mans-suite-upload';
    const MAX_TOTAL_BYTES = 10 * 1024 * 1024;
    const MAX_PARTS = 50;

    const NativeFormData = window.FormData;
    const nativeFormDataEntries = NativeFormData?.prototype?.entries;
    const nativeFetch = window.fetch;
    const NativeXHR = window.XMLHttpRequest;
    const xhrProto = NativeXHR?.prototype;
    const nativeXhrOpen = xhrProto?.open;
    const nativeXhrSend = xhrProto?.send;
    const nativeFormSubmit = window.HTMLFormElement?.prototype?.submit;
    const nativeGetAttribute = window.Element?.prototype?.getAttribute;
    const requestBodies = new WeakMap();
    let enabled = true;

    function isFormData(value) {
        return Boolean(NativeFormData && value instanceof NativeFormData);
    }

    function isBlob(value) {
        return typeof Blob !== 'undefined' && value instanceof Blob;
    }

    function resolveUrl(input) {
        try {
            const href = typeof input === 'string'
                ? input
                : input && typeof input.url === 'string'
                    ? input.url
                    : String(input);
            return new URL(href, window.location.href).href;
        } catch {
            return null;
        }
    }

    function snapshotFormData(formData) {
        try {
            const parts = [];
            let fileIndex = 0;
            const entries = nativeFormDataEntries.call(formData);
            for (const entry of entries) {
                const name = entry[0];
                const value = entry[1];
                if (!isBlob(value)) continue;
                const filename = typeof value.name === 'string' ? value.name : 'blob';
                const size = typeof value.size === 'number' && Number.isFinite(value.size) ? value.size : 0;
                // Keep unselected <input type="file"> entries (unnamed, zero
                // bytes) in order so later file parts keep matching indices.
                parts.push({
                    index: fileIndex++,
                    fieldName: typeof name === 'string' ? name : String(name),
                    filename,
                    size,
                    blob: value
                });
            }
            if (parts.length > 0 && parts.every(part => !part.filename && part.size === 0)) {
                return [];
            }
            return parts;
        } catch {
            return [];
        }
    }

    function canCapture(parts) {
        if (!Array.isArray(parts) || parts.length === 0 || parts.length > MAX_PARTS) return false;
        let total = 0;
        for (const part of parts) {
            total += part.size;
            if (total > MAX_TOTAL_BYTES) return false;
        }
        return true;
    }

    function bytesToBase64(bytes) {
        let binary = '';
        const BATCH = 0x8000;
        for (let i = 0; i < bytes.length; i += BATCH) {
            binary += String.fromCharCode.apply(null, bytes.subarray(i, i + BATCH));
        }
        return btoa(binary);
    }

    // Reads a Blob before returning. Async reads lose the race against a page
    // unloading after a form submission. Throws where the page's policies forbid
    // it, and the caller falls back to an async read.
    function readBlobSync(blob) {
        // The extra first byte stops a byte order mark from changing the decoding.
        const url = URL.createObjectURL(new Blob(['x', blob]));
        try {
            const xhr = new NativeXHR();
            nativeXhrOpen.call(xhr, 'GET', url, false);
            // Maps every byte to one character whose low 8 bits are that byte.
            xhr.overrideMimeType('text/plain; charset=x-user-defined');
            nativeXhrSend.call(xhr);
            const text = xhr.responseText;
            if (text.length !== blob.size + 1) throw new Error('Incomplete read');
            const bytes = new Uint8Array(blob.size);
            for (let i = 0; i < bytes.length; i++) bytes[i] = text.charCodeAt(i + 1);
            return bytes;
        } finally {
            URL.revokeObjectURL(url);
        }
    }

    function captureBeforeUnload(method, url, parts, timeStamp) {
        try {
            if (!/^https?:/i.test(url) || !canCapture(parts)) return;
            const capture = {
                method,
                url,
                timeStamp,
                parts: parts.map(({ index, fieldName, filename, size, blob }) => ({
                    index, fieldName, filename, size, bytes: bytesToBase64(readBlobSync(blob))
                }))
            };
            // Events reach the bridge synchronously, unlike postMessage. Only
            // strings cross between the page and extension worlds.
            window.dispatchEvent(new CustomEvent(CHANNEL, { detail: JSON.stringify(capture) }));
        } catch {
            queueCapture(method, url, parts, timeStamp);
        }
    }

    async function queueCapture(method, url, parts, timeStamp) {
        try {
            if (!enabled || !url || !/^https?:/i.test(url) || !canCapture(parts)) return false;

            const capturedParts = await Promise.all(parts.map(async part => {
                try {
                    const buffer = await part.blob.arrayBuffer();
                    return {
                        index: part.index,
                        fieldName: part.fieldName,
                        filename: part.filename,
                        size: buffer.byteLength,
                        bytes: bytesToBase64(new Uint8Array(buffer))
                    };
                } catch {
                    return null;
                }
            }));
            if (capturedParts.some(part => !part)) return false;

            let total = 0;
            for (const part of capturedParts) {
                total += part.size;
                if (total > MAX_TOTAL_BYTES) return false;
            }

            if (!enabled) return false;
            window.postMessage({
                channel: CHANNEL,
                type: 'capture',
                capture: {
                    method: String(method || 'GET').toUpperCase(),
                    url,
                    timeStamp,
                    parts: capturedParts
                }
            }, '*');
            return true;
        } catch {
            return false;
        }
    }

    // Track FormData passed to Request so fetch(new Request(url, { body: formData }))
    // can still be associated with its file parts.
    try {
        if (typeof window.Request === 'function') {
            const NativeRequest = window.Request;
            window.Request = new Proxy(NativeRequest, {
                construct(target, args) {
                    const request = Reflect.construct(target, args);
                    try {
                        const init = args[1];
                        if (init && isFormData(init.body)) {
                            requestBodies.set(request, init.body);
                        }
                    } catch {
                        // Never let capture tracking break Request construction.
                    }
                    return request;
                }
            });
        }
    } catch {
        // Request wrapping is best-effort; fetch FormData bodies still work.
    }

    if (typeof nativeFetch === 'function') {
        window.fetch = function poorMansSuiteFetch(input, init) {
            try {
                let method = 'GET';
                let url = null;
                let formData = null;

                if (input && typeof input === 'object' && typeof input.url === 'string' && typeof input.method === 'string') {
                    method = input.method;
                    url = resolveUrl(input.url);
                    if (init && init.method) method = init.method;
                    if (init && isFormData(init.body)) formData = init.body;
                    else if (requestBodies.has(input)) formData = requestBodies.get(input);
                } else {
                    url = resolveUrl(input);
                    if (init && init.method) method = init.method;
                    if (init && isFormData(init.body)) formData = init.body;
                }

                const upperMethod = String(method || 'GET').toUpperCase();
                if (formData && url && upperMethod !== 'GET' && upperMethod !== 'HEAD') {
                    const parts = snapshotFormData(formData);
                    if (parts.length) {
                        queueCapture(upperMethod, url, parts, Date.now());
                    }
                }
            } catch {
                // Observation must never affect the page's fetch call.
            }
            return nativeFetch.apply(this, arguments);
        };
    }

    if (xhrProto && typeof nativeXhrOpen === 'function' && typeof nativeXhrSend === 'function') {
        const xhrInfo = new WeakMap();

        xhrProto.open = function poorMansSuiteXhrOpen(method, url) {
            try {
                xhrInfo.set(this, {
                    method: String(method || 'GET').toUpperCase(),
                    url: resolveUrl(url)
                });
            } catch {
                // Ignore tracking errors.
            }
            return nativeXhrOpen.apply(this, arguments);
        };

        xhrProto.send = function poorMansSuiteXhrSend(body) {
            try {
                if (isFormData(body)) {
                    const info = xhrInfo.get(this);
                    const parts = snapshotFormData(body);
                    if (info?.url && parts.length) {
                        queueCapture(info.method, info.url, parts, Date.now());
                    }
                }
            } catch {
                // Ignore tracking errors.
            }
            return nativeXhrSend.apply(this, arguments);
        };
    }

    // Read content attributes directly: a field named "action" or "method"
    // shadows the matching form property.
    function getAttribute(element, name) {
        try {
            return element ? nativeGetAttribute.call(element, name) : null;
        } catch {
            return null;
        }
    }

    function observeFormSubmission(form, submitter) {
        try {
            if (!enabled || !form || !NativeFormData) return;
            // A submit button's form* attributes override the form's own.
            const resolve = name => getAttribute(submitter, `form${name}`) ?? getAttribute(form, name) ?? '';
            if (resolve('method').toLowerCase() !== 'post') return;
            if (resolve('enctype').toLowerCase() !== 'multipart/form-data') return;

            const parts = snapshotFormData(new NativeFormData(form));
            if (!parts.length) return;
            const action = resolve('action').trim();
            const url = action ? new URL(action, document.baseURI).href : document.URL;
            captureBeforeUnload('POST', url, parts, Date.now());
        } catch {
            // Observation must never affect the page's submission.
        }
    }

    // Native submissions are only observed. Cancelling and resubmitting would
    // lose the clicked button and its overrides.
    try {
        if (window.HTMLFormElement && typeof nativeFormSubmit === 'function') {
            window.addEventListener('submit', event => {
                if (!event.defaultPrevented) observeFormSubmission(event.target, event.submitter);
            }, false);

            window.HTMLFormElement.prototype.submit = function poorMansSuiteFormSubmit() {
                observeFormSubmission(this, null);
                return nativeFormSubmit.apply(this, arguments);
            };
        }
    } catch {
        // Form capture is best-effort; fetch/XHR capture remains active.
    }

    // The isolated-world bridge relays changes to the Settings switch.
    window.addEventListener('message', event => {
        if (event.source !== window) return;
        const data = event.data;
        if (data?.channel === CHANNEL && data.type === 'set-enabled') {
            enabled = data.enabled === true;
        }
    });
})();
