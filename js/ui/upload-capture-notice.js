// One-time notice shown before the extension first gets all-sites access.
// Upload capture stays off until the user continues here or uses Settings.
import { hasAllUrlsPermission, getUploadCaptureChoice, setUploadCaptureEnabled } from '../network/upload-capture-registration.js';

let openNotice = null;

function showNotice(chromeApi) {
    const dialog = document.getElementById('upload-capture-notice');
    const checkbox = document.getElementById('upload-capture-notice-enabled');
    checkbox.checked = true;
    dialog.returnValue = '';

    return new Promise(resolve => {
        dialog.addEventListener('close', async () => {
            if (dialog.returnValue !== 'continue') {
                resolve(false);
                return;
            }
            try {
                await setUploadCaptureEnabled(checkbox.checked, chromeApi);
            } catch (error) {
                // Without a stored choice upload capture stays off.
                console.error('Unable to save the upload capture choice:', error);
            }
            resolve(true);
        }, { once: true });
        dialog.showModal();
    });
}

/**
 * Shows the notice unless the user has already chosen.
 * @returns {Promise<boolean>} Whether to go on and request all-sites access
 */
export async function confirmUploadCaptureNotice(chromeApi = globalThis.chrome) {
    if (await getUploadCaptureChoice(chromeApi) !== undefined) return true;
    openNotice ||= showNotice(chromeApi).finally(() => {
        openNotice = null;
    });
    return openNotice;
}

/** Covers access granted outside the panel, such as in Chrome's settings. */
export async function showUploadCaptureNoticeForExistingAccess(chromeApi = globalThis.chrome) {
    if (await hasAllUrlsPermission(chromeApi)) await confirmUploadCaptureNotice(chromeApi);
}
