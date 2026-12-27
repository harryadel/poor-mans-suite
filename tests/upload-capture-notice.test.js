// One-time upload capture notice shown before all-sites access is requested.
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { requestAllSitesAccess, requestReplayPermission } from '../js/network/permissions.js';
import { showUploadCaptureNoticeForExistingAccess } from '../js/ui/upload-capture-notice.js';

const panel = readFileSync('panel.html', 'utf8');
const KEY = 'upload_capture_enabled';

describe('upload capture notice', () => {
    let dialog, stored, chromeApi, hasAccess;

    beforeEach(() => {
        const dom = new JSDOM(panel);
        vi.stubGlobal('document', dom.window.document);
        dialog = document.getElementById('upload-capture-notice');
        dialog.showModal = vi.fn();
        stored = {};
        hasAccess = false;
        chromeApi = {
            runtime: {},
            storage: { local: {
                get: vi.fn(async () => ({ ...stored })),
                set: vi.fn(async values => { Object.assign(stored, values); })
            } },
            permissions: {
                contains: vi.fn(async () => hasAccess),
                request: vi.fn((permissions, callback) => callback(true))
            }
        };
        vi.stubGlobal('chrome', chromeApi);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    // jsdom does not implement dialogs, so close it the way a button would.
    async function answer(value, { capture = true } = {}) {
        await vi.waitFor(() => expect(dialog.showModal).toHaveBeenCalled());
        document.getElementById('upload-capture-notice-enabled').checked = capture;
        dialog.returnValue = value;
        dialog.dispatchEvent(new document.defaultView.Event('close'));
    }

    it('explains capture and waits for Continue before asking Chrome', async () => {
        const result = requestAllSitesAccess(['webRequest']);
        await vi.waitFor(() => expect(dialog.showModal).toHaveBeenCalledTimes(1));
        expect(dialog.textContent).toMatch(/files you upload on any site/);
        expect(document.getElementById('upload-capture-notice-enabled').checked).toBe(true);
        expect(chromeApi.permissions.request).not.toHaveBeenCalled();

        await answer('continue');
        await expect(result).resolves.toBe(true);
        expect(stored[KEY]).toBe(true);
        expect(chromeApi.permissions.request).toHaveBeenCalledWith(
            { permissions: ['webRequest'], origins: ['<all_urls>'] }, expect.any(Function)
        );

        await requestReplayPermission();
        expect(dialog.showModal).toHaveBeenCalledTimes(1);
    });

    it('requests nothing and stores nothing when dismissed', async () => {
        const result = requestReplayPermission();
        await answer('');
        await expect(result).resolves.toBe(false);
        expect(chromeApi.permissions.request).not.toHaveBeenCalled();
        expect(stored).toEqual({});
    });

    it('continues without capture when the switch is turned off', async () => {
        const result = requestReplayPermission();
        await answer('continue', { capture: false });
        await expect(result).resolves.toBe(true);
        expect(stored[KEY]).toBe(false);
    });

    it('is skipped once a choice was made in Settings', async () => {
        stored[KEY] = false;
        await expect(requestReplayPermission()).resolves.toBe(true);
        expect(dialog.showModal).not.toHaveBeenCalled();
    });

    it('shares one notice between simultaneous requests', async () => {
        const results = [requestReplayPermission(), requestAllSitesAccess(['webRequest'])];
        await answer('continue');
        await expect(Promise.all(results)).resolves.toEqual([true, true]);
        expect(dialog.showModal).toHaveBeenCalledTimes(1);
    });

    it('appears on panel open only when access already exists', async () => {
        await showUploadCaptureNoticeForExistingAccess();
        expect(dialog.showModal).not.toHaveBeenCalled();

        hasAccess = true;
        const shown = showUploadCaptureNoticeForExistingAccess();
        await answer('continue');
        await shown;
        expect(stored[KEY]).toBe(true);
        expect(chromeApi.permissions.request).not.toHaveBeenCalled();
    });
});
