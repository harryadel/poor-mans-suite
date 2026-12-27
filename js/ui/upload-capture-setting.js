// Settings switch for reading uploaded files from pages. Applies immediately,
// independently of the AI settings' Save button.
import { isUploadCaptureEnabled, setUploadCaptureEnabled } from '../network/upload-capture-registration.js';

export async function setupUploadCaptureSetting(chromeApi = globalThis.chrome) {
    const checkbox = document.getElementById('upload-capture-enabled');
    if (!checkbox) return;

    checkbox.addEventListener('change', async () => {
        const enabled = checkbox.checked;
        checkbox.disabled = true;
        try {
            await setUploadCaptureEnabled(enabled, chromeApi);
        } catch (error) {
            console.error('Unable to save the upload capture setting:', error);
            checkbox.checked = !enabled;
        } finally {
            checkbox.disabled = false;
        }
    });

    checkbox.checked = await isUploadCaptureEnabled(chromeApi);
}
