// Remembers file bytes the user re-attached for a captured request's missing
// multipart file parts. Chrome's HAR and webRequest capture APIs both omit
// uploaded file contents, so these bytes can only come from a user file picker.
// Keyed by the request object so Send and Bulk Replay of the same request share
// the attachment, without mutating the captured HAR entry.

const attachmentsByRequest = new WeakMap();

/**
 * Stores file bytes for one file part of a request, replacing any previous
 * attachment for that part.
 * @param {Object} request - Captured request entry (owner)
 * @param {{index: number, filename: string, bytes: string}} attachment
 *   File bytes as a binary-safe latin1 string
 */
export function setMultipartFileAttachment(request, attachment) {
    if (!request || typeof request !== 'object') return;
    if (!attachment || !Number.isInteger(attachment.index) || attachment.index < 0 || typeof attachment.filename !== 'string' || typeof attachment.bytes !== 'string') {
        return;
    }

    let byPart = attachmentsByRequest.get(request);
    if (!byPart) {
        byPart = new Map();
        attachmentsByRequest.set(request, byPart);
    }
    byPart.set(attachment.index, {
        index: attachment.index,
        filename: attachment.filename,
        bytes: attachment.bytes
    });
}

/**
 * @param {Object} request - Captured request entry (owner)
 * @returns {Array<{index: number, filename: string, bytes: string}>}
 */
export function getMultipartFileAttachments(request) {
    if (!request || typeof request !== 'object') return [];
    const byPart = attachmentsByRequest.get(request);
    return byPart ? Array.from(byPart.values()) : [];
}

/**
 * Forgets every stored file attachment for a request.
 */
export function clearMultipartFileAttachments(request) {
    if (!request || typeof request !== 'object') return;
    attachmentsByRequest.delete(request);
}
