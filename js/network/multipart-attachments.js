// Remembers file bytes available for a captured request's multipart file parts.
// Chrome's HAR and webRequest capture APIs both omit uploaded file contents, so
// these bytes come either from the page upload hook (captured automatically) or
// from a user file picker. Keyed by the request object so Send and Bulk Replay
// of the same request share the attachments, without mutating the captured HAR
// entry.

// WeakMap<request, { user: Map<index, attachment>, captured: Map<index, attachment> }>
const attachmentsByRequest = new WeakMap();

function isValidAttachment(attachment) {
    return Boolean(attachment) &&
        Number.isInteger(attachment.index) &&
        attachment.index >= 0 &&
        typeof attachment.filename === 'string' &&
        typeof attachment.bytes === 'string';
}

function getOrCreateMaps(request) {
    let maps = attachmentsByRequest.get(request);
    if (!maps) {
        maps = { user: new Map(), captured: new Map() };
        attachmentsByRequest.set(request, maps);
    }
    return maps;
}

function toStoredAttachment(attachment) {
    return {
        index: attachment.index,
        filename: attachment.filename,
        bytes: attachment.bytes
    };
}

/**
 * Stores file bytes the user chose for one file part of a request, replacing
 * any previous user attachment for that part.
 * @param {Object} request - Captured request entry (owner)
 * @param {{index: number, filename: string, bytes: string}} attachment
 *   File bytes as a binary-safe latin1 string
 */
export function setMultipartFileAttachment(request, attachment) {
    if (!request || typeof request !== 'object' || !isValidAttachment(attachment)) return;
    const maps = getOrCreateMaps(request);
    maps.user.set(attachment.index, toStoredAttachment(attachment));
}

/**
 * Stores file bytes captured automatically from the page for a request,
 * replacing any previous automatic attachments. User attachments are kept
 * separately and take precedence when both exist for the same part.
 * @param {Object} request - Captured request entry (owner)
 * @param {Array<{index: number, filename: string, bytes: string}>} attachments
 */
export function setCapturedMultipartFileAttachments(request, attachments) {
    if (!request || typeof request !== 'object' || !Array.isArray(attachments)) return;
    const maps = getOrCreateMaps(request);
    maps.captured.clear();
    for (const attachment of attachments) {
        if (!isValidAttachment(attachment)) continue;
        maps.captured.set(attachment.index, toStoredAttachment(attachment));
    }
}

/**
 * Merged attachments for a request, with user choices overriding automatically
 * captured bytes for the same file-part index.
 * @param {Object} request - Captured request entry (owner)
 * @returns {Array<{index: number, filename: string, bytes: string}>}
 */
export function getMultipartFileAttachments(request) {
    return getMultipartFileAttachmentDetails(request).map(({ index, filename, bytes }) => ({
        index,
        filename,
        bytes
    }));
}

/**
 * Like getMultipartFileAttachments, but also says where each attachment came
 * from ("captured" from the page upload hook or "user" from a file picker).
 * @param {Object} request - Captured request entry (owner)
 * @returns {Array<{index: number, filename: string, bytes: string, source: 'captured'|'user'}>}
 */
export function getMultipartFileAttachmentDetails(request) {
    if (!request || typeof request !== 'object') return [];
    const maps = attachmentsByRequest.get(request);
    if (!maps) return [];

    const merged = new Map();
    for (const [index, attachment] of maps.captured) {
        merged.set(index, { ...attachment, source: 'captured' });
    }
    for (const [index, attachment] of maps.user) {
        merged.set(index, { ...attachment, source: 'user' });
    }
    return Array.from(merged.values()).sort((a, b) => a.index - b.index);
}

/**
 * Finds the attachment for a specific file part, if its filename still matches
 * the filename recorded with the attachment.
 * @param {Object} request - Captured request entry (owner)
 * @param {{index: number, filename?: string}} part - Multipart file part
 * @returns {{attachment: {index: number, filename: string, bytes: string}, source: 'captured'|'user'}|null}
 */
export function getMultipartFileAttachmentForPart(request, part) {
    if (!part || typeof part.index !== 'number') return null;
    const attachment = getMultipartFileAttachmentDetails(request)
        .find(entry => entry.index === part.index && (typeof part.filename !== 'string' || entry.filename === part.filename));
    if (!attachment) return null;
    const { source, ...stored } = attachment;
    return { attachment: stored, source };
}

/**
 * Forgets every stored file attachment for a request (automatic and manual).
 */
export function clearMultipartFileAttachments(request) {
    if (!request || typeof request !== 'object') return;
    attachmentsByRequest.delete(request);
}

/**
 * Forgets only automatically captured attachments, keeping user choices.
 */
export function clearCapturedMultipartFileAttachments(request) {
    if (!request || typeof request !== 'object') return;
    const maps = attachmentsByRequest.get(request);
    if (!maps) return;
    maps.captured.clear();
    if (maps.user.size === 0) attachmentsByRequest.delete(request);
}

// When the editor holds a hand-typed request with no selected captured entry,
// there is no request object to key user attachments to. Share one placeholder
// owner so the pre-send picker and Send still see the same chosen bytes.
const detachedOwner = {};

/**
 * Returns the object used to store file attachments for the active request.
 * Falls back to a shared owner for requests that are not tied to a captured
 * entry.
 * @param {Object|null|undefined} request
 * @returns {Object}
 */
export function getMultipartAttachmentOwner(request) {
    return request && typeof request === 'object' ? request : detachedOwner;
}

/**
 * Forgets attachments stored for a hand-typed request with no captured entry.
 */
export function clearDetachedMultipartFileAttachments() {
    attachmentsByRequest.delete(detachedOwner);
}
