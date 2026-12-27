// Request Editor Module - Request/response editing and view switching
import { SPLIT_RATIO_KEY, writeStoredNumber } from './layout-mode.js';
import { escapeHtml } from '../core/utils/dom.js';
import { state, actions } from '../core/state.js';
import { highlightHTTP } from '../core/utils/network.js';
import { formatJsonBody } from '../core/utils/request-body.js';
import { generateHexView } from './hex-view.js';
import { generateJsonView } from './json-view.js';
import { events, EVENT_NAMES } from '../core/events.js';
import { getStatusClass, formatRawResponse } from '../network/response-parser.js';
import { elements } from './main-ui.js';
import { applyTransformToTextarea } from './selection-transforms.js';
import { shortcuts, TRANSFORM_SHORTCUTS } from './keymap.js';
import {
    activateRepeaterContext,
    deriveTargetUrl,
    getActiveRepeaterContext,
    isRepeaterSourceValid
} from '../features/repeater-context.js';

// Key editor state by request identity so removals and index shifts cannot restore
// another request's content or response.
const editorContentByRequest = new WeakMap();
let lastSelectedRequest = null;

/**
 * Save current editor state for the given request index (including response)
 */
export function saveEditorState(requestIndex) {
    if (requestIndex === -1 || !elements.rawRequestInput) return;

    const ownerRequest = state.requests[requestIndex];
    if (!ownerRequest) return;

    const activeContext = getActiveRepeaterContext();
    if (activeContext && activeContext.ownerRequest !== ownerRequest) return;
    
    const currentContent = elements.rawRequestInput.innerText || elements.rawRequestInput.textContent || '';
    
    // Get original request content to ensure it's in the undo stack
    const originalContent = getOriginalRequestContent(requestIndex);
    
    // Build undo stack - ensure original is first, then current stack (without duplicates)
    let undoStack = [...state.undoStack];
    if (originalContent) {
        // If original is not the first item, prepend it
        if (undoStack.length === 0 || undoStack[0] !== originalContent) {
            undoStack = [originalContent, ...undoStack.filter(item => item !== originalContent)];
        }
    }
    
    // Build state object
    const savedState = {
        content: currentContent,
        undoStack: undoStack,
        redoStack: [...state.redoStack],
        useHttps: elements.useHttpsCheckbox?.checked
    };
    
    const responseBelongsToRequest = activeContext?.ownerRequest === ownerRequest;

    // Keep the exact raw response separate from whichever highlighted or diff view is rendered.
    if (responseBelongsToRequest && state.currentResponse !== null && state.currentResponse !== undefined) {
        savedState.response = {
            content: state.currentResponse,
            status: elements.resStatus ? elements.resStatus.textContent : '',
            statusClass: elements.resStatus ? elements.resStatus.className : 'status-badge',
            time: elements.resTime ? elements.resTime.textContent : '',
            size: elements.resSize ? elements.resSize.textContent : '',
            baseline: state.regularRequestBaseline || null,
            sourceId: activeContext?.sourceId,
            sourceKind: activeContext?.kind,
            sourceLabel: activeContext?.label
        };
    }
    
    // Save state even if content is empty (to preserve response)
    editorContentByRequest.set(ownerRequest, savedState);
}

/**
 * Get the original request content for a given request index
 */
function getOriginalRequestContent(requestIndex) {
    if (requestIndex < 0 || requestIndex >= state.requests.length) {
        return null;
    }
    
    const request = state.requests[requestIndex];
    if (!request || !request.request) {
        return null;
    }
    
    // Reconstruct original request from captured data
    const urlObj = new URL(request.request.url);
    const path = urlObj.pathname + urlObj.search;
    const method = request.request.method;
    const httpVersion = request.request.httpVersion || 'HTTP/1.1';

    let rawText = `${method} ${path} ${httpVersion}\n`;

    let headers = request.request.headers;
    const hasHost = headers.some(h => h.name.toLowerCase() === 'host');
    if (!hasHost) {
        rawText += `Host: ${urlObj.host}\n`;
    }

    rawText += headers
        .filter(h => !h.name.startsWith(':'))
        .map(h => `${h.name}: ${h.value}`)
        .join('\n');

    // Body: indented for reading, never re-serialized (see request-body.js)
    if (request.request.postData && request.request.postData.text) {
        rawText += '\n\n' + formatJsonBody(request.request.postData.text);
    }
    
    return rawText;
}

/**
 * Restore editor state for the given request index
 * @returns {string|null} The restored content, or null if no saved state
 */
function restoreEditorState(requestIndex) {
    const ownerRequest = state.requests[requestIndex];
    if (requestIndex === -1 || !ownerRequest || !editorContentByRequest.has(ownerRequest)) {
        return null;
    }
    
    const savedState = editorContentByRequest.get(ownerRequest);
    if (savedState) {
        // Get original request content to ensure it's the first item in undo stack
        const originalContent = getOriginalRequestContent(requestIndex);
        
        // Restore undo/redo stacks, but ensure original content is first in undo stack
        if (savedState.undoStack && savedState.undoStack.length > 0) {
            // If the first item in the saved stack is not the original, prepend it
            if (originalContent && savedState.undoStack[0] !== originalContent) {
                state.undoStack = [originalContent, ...savedState.undoStack];
            } else {
                state.undoStack = [...savedState.undoStack];
            }
        } else if (originalContent) {
            // No saved stack, initialize with original
            state.undoStack = [originalContent];
        } else {
            state.undoStack = [];
        }
        
        // Restore redo stack
        if (savedState.redoStack) {
            state.redoStack = [...savedState.redoStack];
        } else {
            state.redoStack = [];
        }
        
        const responseSourceIsValid = !savedState.response?.sourceId ||
            isRepeaterSourceValid(savedState.response.sourceId, state.requests[requestIndex]);

        // Invalidated Bulk Replay results must not be resurrected from editor state.
        if (savedState.response && responseSourceIsValid) {
            state.currentResponse = savedState.response.content;
            state.regularRequestBaseline = savedState.response.baseline || null;
            
            // Emit event to update response UI (this will update all response views)
            events.emit(EVENT_NAMES.UI_UPDATE_RESPONSE_VIEW, {
                status: savedState.response.status || '',
                statusClass: savedState.response.statusClass || 'status-badge',
                time: savedState.response.time || '',
                size: savedState.response.size || '',
                content: savedState.response.content
            });
        } else {
            delete savedState.response;
            state.currentResponse = null;
            state.regularRequestBaseline = null;
            events.emit(EVENT_NAMES.UI_UPDATE_RESPONSE_VIEW, {
                status: '',
                statusClass: 'status-badge',
                time: '',
                size: '',
                content: ''
            });
        }
        
        return savedState.content || null;
    }
    
    return null;
}

export function selectRequest(index) {
    // Validate index and request exists
    if (index < 0 || index >= state.requests.length) {
        console.warn(`selectRequest: Invalid index ${index}, total requests: ${state.requests.length}`);
        return;
    }
    
    let request = state.requests[index];
    if (!request || !request.request) {
        // Try to find the request by matching URL or other identifier
        console.warn(`selectRequest: Request at index ${index} is invalid, attempting to find by element`);
        // If we can't find it, just return
        return;
    }

    // A Bulk Replay result can own the visible panes even when the sidebar points
    // at another request. Save only the actual visible owner before switching.
    const visibleOwner = getActiveRepeaterContext()?.ownerRequest || lastSelectedRequest;
    if (visibleOwner && visibleOwner !== request && elements.rawRequestInput) {
        const visibleOwnerIndex = state.requests.indexOf(visibleOwner);
        if (visibleOwnerIndex !== -1) saveEditorState(visibleOwnerIndex);
    }
    
    // Use action to select request (automatically emits events)
    actions.request.select(request, index);
    
    // Update tracked index
    lastSelectedRequest = request;

    // Try to restore saved editor state, otherwise reconstruct from original
    let rawText = restoreEditorState(index);
    const savedState = editorContentByRequest.get(request);
    let useHttps = false;
    
    if (!rawText) {
        // No saved state - reconstruct from original captured request
        // Parse URL
        const urlObj = new URL(state.selectedRequest.request.url);
        const path = urlObj.pathname + urlObj.search;
        const method = state.selectedRequest.request.method;
        const httpVersion = state.selectedRequest.request.httpVersion || 'HTTP/1.1';

        // Construct Raw Request
        rawText = `${method} ${path} ${httpVersion}\n`;

        let headers = state.selectedRequest.request.headers;
        const hasHost = headers.some(h => h.name.toLowerCase() === 'host');
        if (!hasHost) {
            rawText += `Host: ${urlObj.host}\n`;
        }

        rawText += headers
            .filter(h => !h.name.startsWith(':'))
            .map(h => `${h.name}: ${h.value}`)
            .join('\n');

        // Body: indented for reading, never re-serialized (see request-body.js)
        if (state.selectedRequest.request.postData && state.selectedRequest.request.postData.text) {
            rawText += '\n\n' + formatJsonBody(state.selectedRequest.request.postData.text);
        }

        useHttps = urlObj.protocol === 'https:';

        // Initialize History (only for new/original requests)
        state.requestHistory = [];
        state.historyIndex = -1;
        // Use action to add to history (automatically emits events)
        actions.history.add(rawText, useHttps);

        // Initialize Undo/Redo (only for new/original requests)
        state.undoStack = [rawText];
        state.redoStack = [];
    } else {
        // Restore the exact scheme toggle used with the edited/resend state.
        const urlObj = new URL(state.selectedRequest.request.url);
        useHttps = typeof savedState.useHttps === 'boolean'
            ? savedState.useHttps
            : urlObj.protocol === 'https:';
        
        // History and undo/redo stacks were already restored by restoreEditorState
        // But we need to ensure history is initialized if it wasn't saved
        if (state.requestHistory.length === 0) {
            state.requestHistory = [];
            state.historyIndex = -1;
            actions.history.add(rawText, useHttps);
        }
    }

    // Reset baseline for regular requests (only if not restoring from saved state)
    if (!savedState || !savedState.response) {
        state.regularRequestBaseline = null;
    }

    // Emit events for UI updates
    events.emit('ui:request-selected', {
        index,
        rawText: highlightHTTP(rawText),
        useHttps,
        request: state.selectedRequest
    });
    
    // Update undo/redo button states
    events.emit(EVENT_NAMES.UI_UPDATE_HISTORY_BUTTONS);

    // If we have captured response data, show it immediately (only if not restoring from saved state)
    // Note: restoreEditorState already handles response restoration, so we only show original captured response
    // if there's no saved response state
    const hasSavedResponse = Boolean(savedState?.response);
    if (!hasSavedResponse && state.selectedRequest.responseBody !== undefined) {
        const status = state.selectedRequest.responseStatus || '';
        const statusText = state.selectedRequest.responseStatusText || '';
        const responseHeaders = state.selectedRequest.responseHeaders || [];
        const responseBody = state.selectedRequest.responseBody || '';

        const rawResponse = formatRawResponse({
            status,
            statusText,
            headers: responseHeaders,
            body: responseBody
        });

        state.currentResponse = rawResponse;

        // Estimate size from body length
        const sizeBytes = new TextEncoder().encode(responseBody || '').length;
        const sizeLabel = sizeBytes ? `${sizeBytes} bytes` : '';

        events.emit(EVENT_NAMES.UI_UPDATE_RESPONSE_VIEW, {
            status: status ? `${status} ${statusText}`.trim() : '',
            statusClass: getStatusClass(Number(status) || 0),
            time: '', // devtools listener doesn't provide timing per request; leave empty
            size: sizeLabel,
            content: rawResponse,
            diffEnabled: false,
            baseline: null,
            showDiff: false
        });

        // If preview view is currently active, update it with the new response
        if (elements.resViewPreview && elements.resViewPreview.style.display !== 'none' && elements.resViewPreview.classList.contains('active')) {
            updatePreview(rawResponse);
        }
    } else if (!hasSavedResponse) {
        state.currentResponse = null;
        state.regularRequestBaseline = null;
        events.emit(EVENT_NAMES.UI_UPDATE_RESPONSE_VIEW, {
            status: '',
            statusClass: 'status-badge',
            time: '',
            size: '',
            content: ''
        });
    }

    const restoredSource = savedState?.response;
    activateRepeaterContext({
        ownerRequest: state.selectedRequest,
        sourceId: restoredSource?.sourceId,
        kind: restoredSource?.sourceKind || 'captured',
        label: restoredSource?.sourceLabel || `Captured request #${index + 1}`,
        responseText: state.currentResponse
    });
}

export function toggleLayout(save = true) {
    const container = document.querySelector('.split-view-container');
    const isVertical = container.classList.toggle('vertical-layout');
    
    events.emit(EVENT_NAMES.UI_LAYOUT_TOGGLED, { isVertical });

    // Update icon rotation
    // Note: layoutToggleBtn is in elements object, but we query here to avoid dependency
    const btn = document.getElementById('layout-toggle-btn');
    if (btn) {
        const svg = btn.querySelector('svg');
        if (svg) {
            svg.style.transform = isVertical ? 'rotate(90deg)' : 'rotate(0deg)';
            svg.style.transition = 'transform 0.3s ease';
        }
    }

    // Reset flex sizes to 50/50 to avoid weird sizing when switching
    const requestPane = document.querySelector('.request-pane');
    const responsePane = document.querySelector('.response-pane');
    if (requestPane && responsePane) {
        requestPane.style.flex = '1';
        responsePane.style.flex = '1';
    }

    if (save) {
        localStorage.setItem('poor_mans_suite_layout_preference', isVertical ? 'vertical' : 'horizontal');
        writeStoredNumber(SPLIT_RATIO_KEY, null);
    }
}

/**
 * Sets up raw request editor synchronization and hotkeys
 * @param {HTMLElement} rawRequestInput - The main request input element
 * @param {HTMLElement} sendBtn - The send button element
 */
export function setupRawRequestEditor(rawRequestInput, sendBtn) {
    // Import elements from main-ui (avoid circular dependency by passing as param for now)
    // Note: rawRequestTextarea is now in elements object, but we keep param for flexibility
    const rawReqTextarea = rawRequestInput?.closest('.editor-container')?.querySelector('#raw-request-textarea') || 
                          document.getElementById('raw-request-textarea');
    if (!rawReqTextarea) return;

    // Sync textarea to main input
    rawReqTextarea.addEventListener('input', () => {
        if (rawRequestInput) {
            // One text node keeps every keystroke cheap and keeps line breaks readable
            // while the Pretty view is hidden; it is re-highlighted on the way back.
            rawRequestInput.textContent = rawReqTextarea.value;
        }
    });

    shortcuts.register('editor.send', {
        target: rawReqTextarea,
        run: () => {
            if (sendBtn) sendBtn.click();
        }
    });

    // Selection transforms (Ctrl/Cmd+U and the Ctrl/Cmd+E menu). Each fires `input`,
    // which syncs the Pretty view through the listener above.
    for (const [id, action] of Object.entries(TRANSFORM_SHORTCUTS)) {
        shortcuts.register(id, {
            target: rawReqTextarea,
            run: () => { applyTransformToTextarea(rawReqTextarea, action); }
        });
    }
}

/**
 * Initializes layout toggle and loads saved preference
 * @param {HTMLElement} layoutToggleBtn - The layout toggle button (from elements object)
 */
export function initLayoutToggle(layoutToggleBtn) {
    if (!layoutToggleBtn) return;
    
    layoutToggleBtn.addEventListener('click', () => toggleLayout());

    // Load saved layout preference
    const savedLayout = localStorage.getItem('poor_mans_suite_layout_preference');
    if (savedLayout === 'vertical') {
        toggleLayout(false); // false to not save again (optimization)
    }
}

export function switchRequestView(view) {
    events.emit(EVENT_NAMES.UI_VIEW_SWITCHED, { pane: 'request', view });
    // Update Tabs
    document.querySelectorAll('.view-tab[data-pane="request"]').forEach(t => {
        t.classList.toggle('active', t.dataset.view === view);
    });

    // Update Content Visibility
    const viewElements = {
        'pretty': elements.reqViewPretty || document.getElementById('req-view-pretty'),
        'raw': elements.reqViewRaw || document.getElementById('req-view-raw'),
        'hex': elements.reqViewHex || document.getElementById('req-view-hex')
    };
    
    // Read the content before any view is hidden: a hidden editor reports its
    // text without line breaks, and the Raw textarea is authoritative while shown.
    const rawInput = elements.rawRequestInput || document.getElementById('raw-request-input');
    const rawTextarea = elements.rawRequestTextarea || document.getElementById('raw-request-textarea');
    const rawViewActive = viewElements.raw?.classList.contains('active');
    let content = rawViewActive && rawTextarea ? rawTextarea.value : (rawInput ? rawInput.innerText : '');

    ['pretty', 'raw', 'hex'].forEach(v => {
        const el = viewElements[v];
        if (el) {
            el.style.display = v === view ? 'flex' : 'none';
            el.classList.toggle('active', v === view);
        }
    });

    if (view === 'raw') {
        if (rawTextarea) rawTextarea.value = content;
    } else if (view === 'hex') {
        const hexDisplay = elements.reqHexDisplay || document.getElementById('req-hex-display');
        if (hexDisplay) hexDisplay.textContent = generateHexView(content);
    } else if (view === 'pretty') {
        // Coming from Raw, the editor holds plain text from the keystroke sync, so
        // re-highlight it; otherwise only refresh when the sources drifted apart.
        if (rawTextarea && (rawViewActive || rawTextarea.value !== content)) {
            events.emit('ui:update-request-content', {
                text: rawTextarea.value,
                highlighted: highlightHTTP(rawTextarea.value)
            });
        }
    }
}

export function switchResponseView(view) {
    events.emit(EVENT_NAMES.UI_VIEW_SWITCHED, { pane: 'response', view });
    // Update Tabs
    document.querySelectorAll('.view-tab[data-pane="response"]').forEach(t => {
        t.classList.toggle('active', t.dataset.view === view);
    });

    // Update Content Visibility
    ['pretty', 'raw', 'hex', 'render', 'json', 'preview'].forEach(v => {
        const el = document.getElementById(`res-view-${v}`);
        if (el) {
            el.style.display = v === view ? 'flex' : 'none';
            el.classList.toggle('active', v === view);
        }
    });

    // Sync Content
    // Note: Response content is stored in state.currentResponse
    const content = state.currentResponse || '';

    if (view === 'raw') {
        const pre = elements.rawResponseText || document.getElementById('raw-response-text');
        if (pre) pre.textContent = content;
    } else if (view === 'hex') {
        const hexDisplay = elements.hexResponseDisplay || document.getElementById('res-hex-display');
        if (hexDisplay) hexDisplay.textContent = generateHexView(content);
    } else if (view === 'json') {
        const jsonDisplay = elements.jsonResponseDisplay || document.getElementById('res-json-display');
        if (jsonDisplay) {
            jsonDisplay.innerHTML = '';
            jsonDisplay.appendChild(generateJsonView(content));
        }
    } else if (view === 'preview') {
        updatePreview(content);
    }
}

// Extract HTML body from raw HTTP response
function extractBody(rawHttp) {
    if (!rawHttp || typeof rawHttp !== 'string') {
        return '';
    }

    // Try CRLF format first (\r\n\r\n)
    let separatorIndex = rawHttp.indexOf('\r\n\r\n');
    if (separatorIndex !== -1) {
        return rawHttp.substring(separatorIndex + 4);
    }
    
    // Try LF format (\n\n)
    separatorIndex = rawHttp.indexOf('\n\n');
    if (separatorIndex !== -1) {
        return rawHttp.substring(separatorIndex + 2);
    }
    
    return '';
}

// Anything that may precede a doctype without switching the document to quirks mode.
const DOCTYPE_PREFIX = /^(?:\s|<!--[\s\S]*?-->|<\?[\s\S]*?>)*<!doctype[^>]*>/i;

/**
 * Makes a previewed page resolve its relative URLs against the site it came from.
 * A srcdoc document otherwise inherits the panel's own URL as its base, so the
 * page's images, stylesheets, fonts and links would point into the extension.
 * @param {string} html - Response body to preview
 * @param {string} documentUrl - URL the response was requested from
 * @returns {string} The same markup with a leading <base> element
 */
export function addPreviewBase(html, documentUrl) {
    let baseHref = documentUrl;

    // Only the first <base href> in a document counts, and ours goes first, so a
    // base the page declares itself has to be folded into the one we insert.
    const ownBase = new DOMParser().parseFromString(html, 'text/html').querySelector('base[href]');
    if (ownBase) {
        try {
            const resolved = new URL(ownBase.getAttribute('href'), documentUrl);
            if (resolved.protocol === 'http:' || resolved.protocol === 'https:') {
                baseHref = resolved.href;
            }
        } catch {
            // An unparseable base is ignored by browsers too; keep the document URL.
        }
    }

    const baseTag = `<base href="${baseHref.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}">`;
    const insertAt = html.match(DOCTYPE_PREFIX)?.[0].length ?? 0;
    return html.slice(0, insertAt) + baseTag + html.slice(insertAt);
}

// The response on screen belongs to the request in the editor, so that request's
// URL is the address the previewed page would have in a browser tab.
function getPreviewDocumentUrl() {
    const input = elements.rawRequestInput || document.getElementById('raw-request-input');
    const useHttpsCheckbox = elements.useHttpsCheckbox || document.getElementById('use-https');
    const requestText = input?.innerText ?? input?.textContent ?? '';
    return deriveTargetUrl(requestText, Boolean(useHttpsCheckbox?.checked));
}

// Update preview iframe with response body
export function updatePreview(rawResponse) {
    const iframe = elements.responsePreviewIframe || document.getElementById('response-preview-iframe');
    const allowScriptsCheckbox = elements.previewAllowScriptsCheckbox || document.getElementById('preview-allow-scripts');
    
    if (!iframe) return;

    // Extract body from raw HTTP response
    const htmlBody = extractBody(rawResponse);
    
    if (!htmlBody.trim()) {
        iframe.srcdoc = '<html><body style="padding: 20px; font-family: sans-serif;"><p>No content to preview</p></body></html>';
        return;
    }

    // Check if content looks like HTML
    const trimmedBody = htmlBody.trim();
    const isHTML = trimmedBody.startsWith('<!') || 
                   trimmedBody.startsWith('<html') || 
                   trimmedBody.startsWith('<HTML') ||
                   trimmedBody.startsWith('<body') ||
                   trimmedBody.startsWith('<BODY');

    if (!isHTML) {
        iframe.srcdoc = `<html><body style="padding: 20px; font-family: monospace; white-space: pre-wrap;">${escapeHtml(htmlBody)}</body></html>`;
        return;
    }

    // Update sandbox attribute based on checkbox
    const allowScripts = allowScriptsCheckbox && allowScriptsCheckbox.checked;
    if (allowScripts) {
        // Allow scripts, popups (for links), and top-navigation (for form submissions)
        iframe.setAttribute('sandbox', 'allow-forms allow-same-origin allow-scripts allow-popups allow-top-navigation-by-user-activation');
    } else {
        // Default: only allow forms and same-origin (no scripts, no popups)
        iframe.setAttribute('sandbox', 'allow-forms allow-same-origin');
    }

    // Set the HTML content using srcdoc
    const documentUrl = getPreviewDocumentUrl();
    iframe.srcdoc = documentUrl ? addPreviewBase(htmlBody, documentUrl) : htmlBody;
}

/**
 * Re-renders the Preview tab from the current response when that tab is showing.
 */
export function refreshActivePreview() {
    const previewView = elements.resViewPreview || document.getElementById('res-view-preview');
    if (previewView && previewView.style.display !== 'none' && previewView.classList.contains('active')) {
        updatePreview(state.currentResponse || '');
    }
}

// Setup checkbox listener for preview
export function initPreviewControls() {
    const allowScriptsCheckbox = elements.previewAllowScriptsCheckbox || document.getElementById('preview-allow-scripts');
    const iframe = elements.responsePreviewIframe || document.getElementById('response-preview-iframe');
    
    if (allowScriptsCheckbox && iframe) {
        allowScriptsCheckbox.addEventListener('change', () => {
            // Reload preview with updated sandbox settings
            if (elements.resViewPreview && elements.resViewPreview.style.display !== 'none') {
                const content = state.currentResponse || '';
                updatePreview(content);
            }
        });
    }
}
