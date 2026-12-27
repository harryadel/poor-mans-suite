// Network Operations
import { byteStringToBytes } from '../core/utils/byte-string.js';

export function setupNetworkListener(onRequestCaptured) {
    // Get the current page URL once at setup
    let currentPageUrl = '';
    if (chrome.devtools && chrome.devtools.inspectedWindow) {
        chrome.devtools.inspectedWindow.eval('window.location.href', (result, isException) => {
            if (!isException && result) {
                currentPageUrl = result;
            }
        });
    }

    // Update page URL when navigation occurs
    chrome.devtools.network.onNavigated.addListener((url) => {
        currentPageUrl = url;
    });

    chrome.devtools.network.onRequestFinished.addListener((request) => {
        // Filter out data URLs or extension schemes
        if (!request.request.url.startsWith('http')) return;

        // Filter out requests sent by Poor Man's Suite (replayed requests)
        // Check if request has our custom header
        if (request.request.headers) {
            const hasPoorMansSuiteHeader = request.request.headers.some(h =>
                (h.name === 'X-Poor-Mans-Suite-Replay' || h.name.toLowerCase() === 'x-poor-mans-suite-replay') &&
                h.value === 'true'
            );
            if (hasPoorMansSuiteHeader) {
                return; // Skip requests sent by our extension
            }
        }

        // Filter out Chrome extension requests
        // Extension IDs are 32-character alphanumeric strings
        const extensionIdPattern = /^[a-z]{32}$/i;
        try {
            const urlObj = new URL(request.request.url);
            const hostname = urlObj.hostname.toLowerCase();
            
            // Check if hostname is an extension ID (32 alphanumeric chars)
            // or contains chrome-extension:// scheme
            if (extensionIdPattern.test(hostname) || 
                request.request.url.startsWith('chrome-extension://') ||
                request.request.url.startsWith('chrome://') ||
                request.request.url.startsWith('moz-extension://')) {
                return;
            }
        } catch (e) {
            // If URL parsing fails, continue with other checks
        }

        // Filter out static resources (JS, CSS, images, fonts, etc.)
        const url = request.request.url.toLowerCase();
        const staticExtensions = [
            '.css', '.jpg', '.jpeg', '.png', '.gif', '.svg', '.webp', '.ico',
            '.woff', '.woff2', '.ttf', '.eot', '.otf',
            '.mp4', '.webm', '.mp3', '.wav',
            '.pdf'
        ];

        // Check if URL ends with any static extension
        const isStatic = staticExtensions.some(ext => {
            return url.endsWith(ext) || url.includes(ext + '?');
        });

        if (isStatic) {
            // console.log('Skipping static resource:', request.request.url);
            return;
        }

        // Store the capture time for relative time display
        request.capturedAt = Date.now();

        // Store the page URL that this request belongs to
        // Filter out requests from extension contexts
        const pageUrl = currentPageUrl || request.request.url;
        
        // Skip if pageUrl is from an extension (chrome-extension:// or extension ID hostname)
        try {
            const pageUrlObj = new URL(pageUrl);
            const pageHostname = pageUrlObj.hostname.toLowerCase();
            if (extensionIdPattern.test(pageHostname) || 
                pageUrl.startsWith('chrome-extension://') ||
                pageUrl.startsWith('chrome://') ||
                pageUrl.startsWith('moz-extension://')) {
                return;
            }
        } catch (e) {
            // If URL parsing fails, continue
        }
        
        request.pageUrl = pageUrl;

        // Fetch response content so we can show it without switching tabs
        request.getContent((body, encoding) => {
            const responseStatus = request.response?.status || request.response?.statusCode || '';
            const responseStatusText = request.response?.statusText || '';
            const responseHeaders = request.response?.headers || [];

            const enhancedRequest = {
                ...request,
                responseBody: body || '',
                responseEncoding: encoding || '',
                responseStatus,
                responseStatusText,
                responseHeaders
            };

            onRequestCaptured(enhancedRequest);
        });
    });
}

export function parseRequest(rawContent, useHttps, { rawMultipartBody = false } = {}) {
    const lines = rawContent.split('\n');
    if (lines.length === 0) {
        throw new Error('No content to send');
    }

    // Parse Request Line
    const requestLine = lines[0].trim();
    const reqLineParts = requestLine.split(' ');
    if (reqLineParts.length < 2) {
        throw new Error('Invalid Request Line. Format: METHOD PATH HTTP/1.1');
    }

    const method = reqLineParts[0].toUpperCase();
    const path = reqLineParts[1];

    // Split Headers and Body
    let headers = {};
    let bodyText = null;
    let isBody = false;
    let host = '';

    for (let i = 1; i < lines.length; i++) {
        const line = lines[i];

        if (!isBody) {
            if (line.trim() === '') {
                isBody = true;
                continue;
            }

            // Skip HTTP/2 pseudo-headers (start with :)
            if (line.trim().startsWith(':')) {
                continue;
            }

            const colonIndex = line.indexOf(':');
            if (colonIndex > 0) {
                const key = line.substring(0, colonIndex).trim();
                const value = line.substring(colonIndex + 1).trim();

                if (key && value) {
                    if (key.toLowerCase() === 'host') {
                        host = value;
                    } else {
                        headers[key] = value;
                    }
                }
            }
        } else {
            // Body content
            if (bodyText === null) bodyText = line;
            else bodyText += '\n' + line;
        }
    }

    if (!host) {
        throw new Error('Host header is missing!');
    }

    const scheme = useHttps ? 'https' : 'http';
    const url = `${scheme}://${host}${path}`;

    // Filter out headers the browser sets itself. Origin is deliberately not in
    // this list: Chrome honors it for an extension with host access to the target
    // (and ignores it otherwise), and a POST replayed with the extension's own
    // origin is rejected by servers that check it.
    const forbiddenHeaders = [
        'accept-charset', 'accept-encoding', 'access-control-request-headers',
        'access-control-request-method', 'connection', 'content-length',
        'date', 'dnt', 'expect', 'host', 'keep-alive',
        'referer', 'te', 'trailer', 'transfer-encoding', 'upgrade', 'via'
    ];

    const filteredHeaders = {};
    for (const [key, value] of Object.entries(headers)) {
        const lowerKey = key.toLowerCase();
        const isForbidden = forbiddenHeaders.includes(lowerKey) ||
            lowerKey.startsWith('sec-') ||
            lowerKey.startsWith('proxy-');

        if (!isForbidden) {
            if (/^[a-zA-Z0-9\-_]+$/.test(key)) {
                filteredHeaders[key] = value;
            }
        }
    }

    // Multipart boundaries are only recognized when preceded by \r\n (RFC 2046
    // §5.1.1), but the request editor is a contenteditable element whose text
    // collapses \r\n to \n when read back. Restore \r\n throughout a multipart
    // body before it is sent, or a strict parser finds no parts at all.
    // A body substituted from the raw webRequest capture (rawMultipartBody)
    // already has real \r\n on the wire, and may contain file bytes that
    // happen to equal 0x0A or 0x0D without being line endings at all - running
    // this replace over it would corrupt the file, so it is skipped.
    const contentTypeEntry = Object.entries(filteredHeaders).find(
        ([key]) => key.toLowerCase() === 'content-type'
    );
    const isMultipart = Boolean(contentTypeEntry) && /^\s*multipart\/form-data/i.test(contentTypeEntry[1]);

    if (isMultipart && bodyText && !rawMultipartBody) {
        bodyText = bodyText.replace(/\r\n|\r|\n/g, '\r\n');
    }

    // Add cache-busting headers to prevent 304 Not Modified responses
    // This ensures we always get fresh responses when replaying requests
    filteredHeaders['Cache-Control'] = 'no-cache, no-store, must-revalidate';
    filteredHeaders['Pragma'] = 'no-cache';
    filteredHeaders['Expires'] = '0';
    
    // Remove conditional headers that might cause 304 responses
    delete filteredHeaders['If-None-Match'];
    delete filteredHeaders['If-Modified-Since'];
    
    const options = {
        method: method,
        headers: filteredHeaders,
        mode: 'cors',
        credentials: 'include',
        cache: 'no-store' // Fetch API cache control
    };

    if (['POST', 'PUT', 'PATCH'].includes(method.toUpperCase()) && bodyText) {
        // fetch sends a string body as UTF-8, which would re-encode (and corrupt)
        // a raw captured body's literal bytes. Send those as a byte array instead.
        options.body = rawMultipartBody ? byteStringToBytes(bodyText) : bodyText;
    }

    return { url, options, method, filteredHeaders, bodyText };
}

export async function executeRequest(url, options) {
    // Add a custom header to identify requests sent by Poor Man's Suite
    // This allows us to filter them out from being captured
    if (!options.headers) {
        options.headers = {};
    }
    options.headers['X-Poor-Mans-Suite-Replay'] = 'true';
    
    const startTime = performance.now();
    const response = await fetch(url, options);
    const endTime = performance.now();
    const duration = (endTime - startTime).toFixed(0);

    const responseBody = await response.text();
    const size = new TextEncoder().encode(responseBody).length;

    return {
        status: response.status,
        statusText: response.statusText,
        headers: response.headers,
        body: responseBody,
        size: size,
        duration: duration
    };
}
