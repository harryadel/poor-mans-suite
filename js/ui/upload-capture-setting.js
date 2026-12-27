// Settings switch for reading uploaded files from pages. Applies immediately,
// independently of the AI settings' Save button.
import { getUploadCaptureChoice, setUploadCaptureEnabled, UPLOAD_CAPTURE_SETTING_KEY } from '../network/upload-capture-registration.js';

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

    // Follow choices made in the notice or in another panel.
    chromeApi.storage?.onChanged?.addListener((changes, area) => {
        const change = area === 'local' && changes[UPLOAD_CAPTURE_SETTING_KEY];
        if (change) checkbox.checked = change.newValue !== false;
    });

    // Shown as on before the user has chosen, because that is the default.
    checkbox.checked = await getUploadCaptureChoice(chromeApi) !== false;
}
