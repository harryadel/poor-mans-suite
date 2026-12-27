// Isolated-world bridge between the page upload hook and the DevTools panel.
// The MAIN-world hook has no chrome.* access, so it posts captures to the page
// window; this script validates them and forwards them as extension messages.
(function installPoorMansSuiteUploadBridge() {
    const INSTALLED_FLAG = '__poorMansSuiteUploadBridgeInstalled';
    if (window[INSTALLED_FLAG]) return;
    window[INSTALLED_FLAG] = true;

    const CHANNEL = 'poor-mans-suite-upload';
    const MAX_BASE64_TOTAL = 16 * 1024 * 1024;
    const MAX_PARTS = 50;
    // Matches UPLOAD_CAPTURE_SETTING_KEY; content scripts cannot import modules.
    const SETTING_KEY = 'upload_capture_enabled';
    let enabled = true;

    function isPlainObject(value) {
        return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
    }

    function isBase64(value) {
        return typeof value === 'string' &&
            value.length % 4 === 0 &&
            /^[A-Za-z0-9+/]*={0,2}$/.test(value);
    }

    function isValidCapture(capture) {
        if (!isPlainObject(capture)) return false;
        if (typeof capture.method !== 'string' || !capture.method.trim()) return false;
        if (typeof capture.url !== 'string' || !/^https?:/i.test(capture.url)) return false;
        if (typeof capture.timeStamp !== 'number' || !Number.isFinite(capture.timeStamp)) return false;
        if (!Array.isArray(capture.parts) || capture.parts.length === 0 || capture.parts.length > MAX_PARTS) return false;

        let totalBytes = 0;
        const seenIndices = new Set();
        for (const part of capture.parts) {
            if (!isPlainObject(part)) return false;
            if (!Number.isInteger(part.index) || part.index < 0) return false;
            if (seenIndices.has(part.index)) return false;
            seenIndices.add(part.index);
            if (typeof part.filename !== 'string') return false;
            if (part.fieldName !== undefined && typeof part.fieldName !== 'string') return false;
            if (!isBase64(part.bytes)) return false;
            totalBytes += part.bytes.length;
            if (totalBytes > MAX_BASE64_TOTAL) return false;
        }
        return true;
    }

    // Pages that are already open keep these scripts, so follow the Settings
    // switch here and tell the page hook to stop or resume reading files.
    try {
        chrome.storage?.onChanged.addListener((changes, area) => {
            if (area !== 'local' || !changes[SETTING_KEY]) return;
            enabled = changes[SETTING_KEY].newValue !== false;
            window.postMessage({ channel: CHANNEL, type: 'set-enabled', enabled }, '*');
        });
    } catch {
        // The extension may have been reloaded while the page was open.
    }

    window.addEventListener('message', (event) => {
        if (!enabled || event.source !== window) return;
        const data = event.data;
        if (!data || data.channel !== CHANNEL || data.type !== 'capture') return;
        forwardCapture(data.capture);
    });

    // Form submissions arrive as an event because the page may unload next.
    window.addEventListener(CHANNEL, (event) => {
        if (!enabled || typeof event.detail !== 'string') return;
        try {
            forwardCapture(JSON.parse(event.detail));
        } catch {
            // Not a capture from the page hook.
        }
    });

    function forwardCapture(capture) {
        if (!isValidCapture(capture)) return;

        try {
            if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) return;
            chrome.runtime.sendMessage({ type: 'pms-upload-capture', capture }, () => {
                // Reading lastError suppresses an unchecked error when no panel
                // is open to receive the message.
                void chrome.runtime.lastError;
            });
        } catch {
            // The extension may have been reloaded while the page was open.
        }
    }
})();
