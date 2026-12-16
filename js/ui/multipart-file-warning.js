// Interactive warning shown when a replayed multipart request had no content
// for a file part. Chrome exposes neither HAR nor webRequest uploaded file
// bytes, so the only way to replay the actual file is for the user to pick it.
import { bytesToByteString } from '../core/utils/byte-string.js';
import { setMultipartFileAttachment } from '../network/multipart-attachments.js';
import { events } from '../core/events.js';

export function createMissingFilePartsWarning(ownerRequest, fileParts) {
    const banner = document.createElement('div');
    banner.className = 'multipart-missing-files-warning';
    banner.style.cssText = 'padding: 10px; margin-bottom: 10px; border: 1px solid var(--error-color); border-radius: 4px; color: var(--error-color);';

    const heading = document.createElement('div');
    heading.style.cssText = 'margin-bottom: 6px;';
    heading.textContent = fileParts.length === 1
        ? '⚠️ Chrome does not let extensions read the contents of an uploaded file, so this request\'s file part was sent empty. Choose the file to replay it with, then press Send again.'
        : '⚠️ Chrome does not let extensions read the contents of uploaded files, so this request\'s file parts were sent empty. Choose each file to replay with, then press Send again.';
    banner.appendChild(heading);

    for (const part of fileParts) {
        const row = document.createElement('div');
        row.style.cssText = 'display: flex; align-items: center; gap: 8px; margin-top: 6px; flex-wrap: wrap;';
        row.dataset.filePartIndex = String(part.index);

        const label = document.createElement('span');
        label.textContent = part.filename || `File part ${part.index + 1}`;
        label.style.cssText = 'font-weight: 600;';
        row.appendChild(label);

        const input = document.createElement('input');
        input.type = 'file';
        input.className = 'multipart-missing-file-input';
        input.dataset.filePartIndex = String(part.index);

        const status = document.createElement('span');
        status.className = 'multipart-missing-file-status';

        input.addEventListener('change', async () => {
            const file = input.files?.[0];
            if (!file) return;
            try {
                const buffer = await file.arrayBuffer();
                setMultipartFileAttachment(ownerRequest, {
                    index: part.index,
                    filename: part.filename,
                    bytes: bytesToByteString(new Uint8Array(buffer))
                });
                events.emit('multipart:attachment-changed');
                status.textContent = `Attached ${file.name} (${buffer.byteLength} bytes). Press Send again to replay with this file.`;
            } catch (err) {
                status.textContent = `Could not read ${file.name}: ${err.message}`;
            }
        });
        row.appendChild(input);
        row.appendChild(status);
        banner.appendChild(row);
    }

    return banner;
}

export function prependMissingFilePartsWarning(container, ownerRequest, fileParts) {
    if (!container || !Array.isArray(fileParts) || fileParts.length === 0) return;
    const banner = createMissingFilePartsWarning(ownerRequest, fileParts);
    if (container.firstChild) container.insertBefore(banner, container.firstChild);
    else container.appendChild(banner);
}
