// Inline bar at the top of the request editor for multipart uploads whose file
// parts are empty in the captured text. It shows automatically captured or
// user-attached bytes and asks for the missing files before the first Send.
import { state } from '../core/state.js';
import { events, EVENT_NAMES } from '../core/events.js';
import { bytesToByteString } from '../core/utils/byte-string.js';
import { getMultipartRequestParts } from '../core/utils/multipart-body.js';
import { elements } from './main-ui.js';
import {
    clearDetachedMultipartFileAttachments,
    getMultipartAttachmentOwner,
    getMultipartFileAttachmentForPart,
    setMultipartFileAttachment
} from '../network/multipart-attachments.js';
import { attachCapturedUploadToRequest } from '../network/upload-captures.js';
import { getActiveRepeaterContext } from '../features/repeater-context.js';

function getEditorRequestText() {
    const input = elements.rawRequestInput || document.getElementById('raw-request-input');
    if (!input) return '';
    return input.innerText ?? input.textContent ?? '';
}

function resolveContainer(container) {
    return container || elements.multipartAttachmentsBar || document.getElementById('multipart-attachments-bar');
}

function resolveOwner(ownerRequest) {
    if (ownerRequest !== undefined) {
        return getMultipartAttachmentOwner(ownerRequest);
    }
    const activeOwner = getActiveRepeaterContext()?.ownerRequest || state.selectedRequest || null;
    return getMultipartAttachmentOwner(activeOwner);
}

function hideMultipartAttachmentsBar(container) {
    if (!container) return;
    container.hidden = true;
    container.replaceChildren();
    container.classList.remove('attention');
    delete container.dataset.multipartAttachmentState;
}

/**
 * Renders the pre-send multipart attachment bar. Hidden when the request has no
 * empty multipart file part.
 * @param {Object} [options]
 * @param {HTMLElement} [options.container]
 * @param {string} [options.requestText]
 * @param {Object|null} [options.ownerRequest]
 * @param {boolean} [options.highlightMissing]
 * @param {boolean} [options.focusMissing]
 * @param {Function} [options.onSendWithoutFiles]
 * @returns {{visible: boolean, missingParts: Array, fileParts: Array}}
 */
export function renderMultipartAttachmentsBar(options = {}) {
    const container = resolveContainer(options.container);
    const requestText = typeof options.requestText === 'string' ? options.requestText : getEditorRequestText();
    const ownerRequest = resolveOwner(options.ownerRequest);
    const result = {
        visible: false,
        missingParts: [],
        fileParts: []
    };
    if (!container) return result;

    const { fileParts, emptyFileParts } = getMultipartRequestParts(requestText);
    result.fileParts = fileParts;
    if (fileParts.length === 0 || emptyFileParts.length === 0) {
        hideMultipartAttachmentsBar(container);
        return result;
    }

    if (ownerRequest) attachCapturedUploadToRequest(ownerRequest);

    container.replaceChildren();
    container.hidden = false;
    result.visible = true;

    const header = document.createElement('div');
    header.className = 'multipart-attachments-header';

    const title = document.createElement('span');
    title.className = 'multipart-attachments-title';
    title.textContent = 'Multipart file parts';
    header.appendChild(title);

    const hint = document.createElement('span');
    hint.className = 'multipart-attachments-hint';
    header.appendChild(hint);
    container.appendChild(header);

    const rows = document.createElement('div');
    rows.className = 'multipart-attachments-rows';

    for (const part of fileParts) {
        const row = document.createElement('div');
        row.className = 'multipart-attachment-row';
        row.dataset.filePartIndex = String(part.index);

        const name = document.createElement('span');
        name.className = 'multipart-attachment-name';
        name.textContent = part.filename || `File part ${part.index + 1}`;
        row.appendChild(name);

        const status = document.createElement('span');
        status.className = 'multipart-attachment-status';

        if (part.hasContent) {
            row.classList.add('present');
            status.textContent = 'Included in request body';
            row.appendChild(status);
            rows.appendChild(row);
            continue;
        }

        const attachmentInfo = ownerRequest
            ? getMultipartFileAttachmentForPart(ownerRequest, part)
            : null;

        if (attachmentInfo) {
            const { attachment, source } = attachmentInfo;
            row.classList.add(source === 'captured' ? 'captured' : 'attached');
            row.dataset.attachmentSource = source;
            status.textContent = source === 'captured'
                ? `Captured automatically (${attachment.bytes.length} bytes)`
                : `Attached manually (${attachment.bytes.length} bytes)`;
        } else {
            row.classList.add('missing');
            status.textContent = 'Missing — choose a file to replay';
            result.missingParts.push(part);
        }
        row.appendChild(status);

        const input = document.createElement('input');
        input.type = 'file';
        input.className = 'multipart-attachment-input';
        input.dataset.filePartIndex = String(part.index);
        input.setAttribute('aria-label', `Choose file for ${part.filename || `part ${part.index + 1}`}`);

        input.addEventListener('change', async () => {
            const file = input.files?.[0];
            if (!file) return;
            try {
                const buffer = await file.arrayBuffer();
                if (ownerRequest) {
                    setMultipartFileAttachment(ownerRequest, {
                        index: part.index,
                        filename: part.filename,
                        bytes: bytesToByteString(new Uint8Array(buffer))
                    });
                }
                renderMultipartAttachmentsBar({
                    ...options,
                    container,
                    ownerRequest,
                    highlightMissing: false
                });
            } catch (error) {
                status.textContent = `Could not read ${file.name}: ${error.message}`;
                row.classList.add('missing');
            }
        });
        row.appendChild(input);
        rows.appendChild(row);
    }
    container.appendChild(rows);
    hint.textContent = result.missingParts.length > 0
        ? 'The captured request is missing file contents. Choose the files to replay, or send without them.'
        : 'These files will be sent with the request. Choose a file to replace one.';

    const actions = document.createElement('div');
    actions.className = 'multipart-attachments-actions';
    if (result.missingParts.length > 0) {
        const sendAnyway = document.createElement('button');
        sendAnyway.type = 'button';
        sendAnyway.className = 'multipart-send-without-files';
        sendAnyway.textContent = 'Send without files';
        sendAnyway.addEventListener('click', () => {
            if (typeof options.onSendWithoutFiles === 'function') {
                options.onSendWithoutFiles({ ownerRequest });
            } else {
                events.emit('multipart:send-without-files', { ownerRequest });
            }
        });
        actions.appendChild(sendAnyway);
    }
    if (actions.childNodes.length > 0) container.appendChild(actions);

    container.dataset.multipartAttachmentState = result.missingParts.length > 0 ? 'missing' : 'ready';
    container.classList.toggle('attention', Boolean(options.highlightMissing) && result.missingParts.length > 0);

    if (options.focusMissing && result.missingParts.length > 0) {
        const firstMissing = container.querySelector('.multipart-attachment-row.missing .multipart-attachment-input');
        container.scrollIntoView?.({ block: 'nearest' });
        firstMissing?.focus();
    }

    return result;
}

/**
 * Re-renders the bar from the current editor text and active request.
 */
export function refreshMultipartAttachmentsBar(options = {}) {
    return renderMultipartAttachmentsBar(options);
}

/**
 * Wires the bar to request selection, editor input and capture updates.
 */
export function initMultipartAttachmentsBar({
    container = elements.multipartAttachmentsBar || document.getElementById('multipart-attachments-bar'),
    rawRequestInput = elements.rawRequestInput || document.getElementById('raw-request-input'),
    rawRequestTextarea = elements.rawRequestTextarea || document.getElementById('raw-request-textarea')
} = {}) {
    if (!container) return { refresh: () => null, destroy: () => {} };

    const refresh = () => renderMultipartAttachmentsBar({
        container,
        requestText: rawRequestInput
            ? (rawRequestInput.innerText ?? rawRequestInput.textContent ?? '')
            : (rawRequestTextarea?.value || '')
    });
    const onRefresh = () => refresh();
    const onClear = () => {
        clearDetachedMultipartFileAttachments();
        hideMultipartAttachmentsBar(container);
    };

    const offs = [
        events.on(EVENT_NAMES.UI_REQUEST_SELECTED, onRefresh),
        events.on(EVENT_NAMES.UI_UPDATE_REQUEST_CONTENT, onRefresh),
        events.on(EVENT_NAMES.UI_UPDATE_RAW_REQUEST, onRefresh),
        events.on(EVENT_NAMES.UI_CLEAR_ALL, onClear),
        events.on('multipart:attachment-changed', onRefresh)
    ];

    rawRequestInput?.addEventListener('input', onRefresh);
    rawRequestTextarea?.addEventListener('input', onRefresh);

    refresh();

    return {
        refresh,
        destroy() {
            offs.forEach(off => off?.());
            rawRequestInput?.removeEventListener('input', onRefresh);
            rawRequestTextarea?.removeEventListener('input', onRefresh);
        }
    };
}
