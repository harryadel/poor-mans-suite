// Settings switch for upload capture.
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setupUploadCaptureSetting } from '../js/ui/upload-capture-setting.js';

const panel = readFileSync('panel.html', 'utf8');

const storageListeners = [];

function createChromeApi(stored = {}) {
    return {
        permissions: { contains: vi.fn().mockResolvedValue(false) },
        storage: { onChanged: { addListener: listener => storageListeners.push(listener) }, local: { get: vi.fn().mockResolvedValue(stored), set: vi.fn().mockResolvedValue(undefined) } }
    };
}

describe('upload capture setting', () => {
    let checkbox;

    beforeEach(() => {
        const dom = new JSDOM(panel);
        vi.stubGlobal('document', dom.window.document);
        checkbox = document.getElementById('upload-capture-enabled');
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    async function toggle(checked) {
        checkbox.checked = checked;
        checkbox.dispatchEvent(new checkbox.ownerDocument.defaultView.Event('change'));
        await vi.waitFor(() => expect(checkbox.disabled).toBe(false));
    }

    it('is in Settings, visible for every AI provider, and on by default', async () => {
        await setupUploadCaptureSetting(createChromeApi());
        expect(checkbox.closest('#settings-modal')).not.toBeNull();
        expect(checkbox.closest('.provider-settings')).toBeNull();
        expect(checkbox.checked).toBe(true);
    });

    it('shows a saved off choice and saves changes immediately', async () => {
        const chromeApi = createChromeApi({ upload_capture_enabled: false });
        await setupUploadCaptureSetting(chromeApi);
        expect(checkbox.checked).toBe(false);

        await toggle(true);
        expect(chromeApi.storage.local.set).toHaveBeenCalledWith({ upload_capture_enabled: true });
    });

    it('follows a choice made elsewhere', async () => {
        await setupUploadCaptureSetting(createChromeApi());
        storageListeners.at(-1)({ upload_capture_enabled: { newValue: false } }, 'local');
        expect(checkbox.checked).toBe(false);
    });

    it('reverts the switch when the choice cannot be saved', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const chromeApi = createChromeApi();
        chromeApi.storage.local.set.mockRejectedValue(new Error('quota'));
        await setupUploadCaptureSetting(chromeApi);

        await toggle(false);
        expect(checkbox.checked).toBe(true);
    });
});
