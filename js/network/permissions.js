import { activateUploadCapture } from './upload-capture-registration.js';
import { confirmUploadCaptureNotice } from '../ui/upload-capture-notice.js';

/**
 * Request the optional all-sites access, after the one-time upload capture
 * notice. Call this from a click: Chrome needs a recent user action, and the
 * notice's Continue button provides a new one. Chrome resolves immediately
 * without another prompt when the access is already granted.
 *
 * @param {string[]} [permissions] - API permissions to request with it
 * @returns {Promise<boolean>} Whether the access is available.
 */
export async function requestAllSitesAccess(permissions) {
    if (!(await confirmUploadCaptureNotice())) return false;

    return new Promise(resolve => {
        chrome.permissions.request({ ...(permissions && { permissions }), origins: ['<all_urls>'] }, granted => {
            if (chrome.runtime?.lastError) {
                console.error('Unable to request all-sites access:', chrome.runtime.lastError.message);
                resolve(false);
                return;
            }

            if (granted) {
                activateUploadCapture().catch(() => {});
            }
            resolve(granted);
        });
    });
}

/** Access used for replaying requests. */
export function requestReplayPermission() {
    return requestAllSitesAccess();
}
