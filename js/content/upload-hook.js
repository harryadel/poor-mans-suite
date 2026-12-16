// Poor Man's Suite page-world upload capture hook.
// Runs in the MAIN world at document_start so it sees uploads before page code
// sends them. Chrome's extension capture APIs omit uploaded file bytes, but the
// File/Blob objects used to build a FormData upload are available here. This
// script only observes and reports file parts; it never delays fetch/XHR.
(function installPoorMansSuiteUploadHook() {
    if (window.__poorMansSuiteUploadHookInstalled) return;
    window.__poorMansSuiteUploadHookInstalled = true;

    const CHANNEL = 'poor-mans-suite-upload';
    const MAX_TOTAL_BYTES = 10 * 1024 * 1024;
    const MAX_PARTS = 50;

    const NativeFormData = window.FormData;
    const nativeFormDataEntries = NativeFormData?.prototype?.entries;
    const nativeFetch = window.fetch;
    const xhrProto = window.XMLHttpRequest?.prototype;
    const nativeXhrOpen = xhrProto?.open;
    const nativeXhrSend = xhrProto?.send;
    const nativeFormSubmit = window.HTMLFormElement?.prototype?.submit;
    const requestBodies = new WeakMap();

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

    async function queueCapture(method, url, parts, timeStamp) {
        try {
            if (!url || !/^https?:/i.test(url) || !canCapture(parts)) return false;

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

    function getMultipartFormParts(form) {
        try {
            if (!form || typeof form !== 'object' || !NativeFormData) return [];
            if (String(form.method || 'get').toLowerCase() !== 'post') return [];
            if (String(form.enctype || '').toLowerCase() !== 'multipart/form-data') return [];
            return snapshotFormData(new NativeFormData(form));
        } catch {
            return [];
        }
    }

    function getFormUrl(form) {
        try {
            return resolveUrl(form.action || window.location.href);
        } catch {
            return null;
        }
    }

    // Native multipart form submissions need the bytes reported before the
    // navigation tears down the page, so those submissions are briefly delayed.
    try {
        if (window.HTMLFormElement && typeof nativeFormSubmit === 'function') {
            window.addEventListener('submit', function poorMansSuiteSubmit(event) {
                try {
                    if (event.defaultPrevented) return;
                    const form = event.target;
                    const parts = getMultipartFormParts(form);
                    const url = getFormUrl(form);
                    if (!parts.length || !url || !canCapture(parts)) return;

                    event.preventDefault();
                    queueCapture('POST', url, parts, Date.now()).finally(() => {
                        setTimeout(() => {
                            try {
                                nativeFormSubmit.call(form);
                            } catch {
                                // Ignore cancellation or form removal.
                            }
                        }, 0);
                    });
                } catch {
                    // Never break native form submission.
                }
            }, false);

            window.HTMLFormElement.prototype.submit = function poorMansSuiteFormSubmit() {
                try {
                    const form = this;
                    const parts = getMultipartFormParts(form);
                    const url = getFormUrl(form);
                    if (parts.length && url && canCapture(parts)) {
                        const args = arguments;
                        queueCapture('POST', url, parts, Date.now()).finally(() => {
                            setTimeout(() => {
                                try {
                                    nativeFormSubmit.apply(form, args);
                                } catch {
                                    // Ignore cancellation or form removal.
                                }
                            }, 0);
                        });
                        return;
                    }
                } catch {
                    // Fall through to the native submission.
                }
                return nativeFormSubmit.apply(this, arguments);
            };
        }
    } catch {
        // Form capture is best-effort; fetch/XHR capture remains active.
    }
})();
