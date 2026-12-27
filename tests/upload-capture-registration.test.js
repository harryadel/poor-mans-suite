// Content-script registration and inspected-tab injection for the page upload
// hook, gated by the optional <all_urls> host permission.
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    UPLOAD_BRIDGE_SCRIPT_ID,
    UPLOAD_BRIDGE_SCRIPT_FILE,
    UPLOAD_HOOK_SCRIPT_ID,
    UPLOAD_HOOK_SCRIPT_FILE,
    ensureUploadCaptureScripts,
    getUploadCaptureChoice,
    setUploadCaptureEnabled,
    injectUploadCaptureIntoInspectedTab,
    activateUploadCapture
} from '../js/network/upload-capture-registration.js';

function createChromeApi({
    granted = true,
    stored = { upload_capture_enabled: true },
    registered = [],
    inspectedTabId = 12,
    executeScript = vi.fn().mockResolvedValue([]),
    registerContentScripts = vi.fn().mockResolvedValue(undefined),
    updateContentScripts = vi.fn().mockResolvedValue(undefined),
    unregisterContentScripts = vi.fn().mockResolvedValue(undefined)
} = {}) {
    return {
        runtime: {},
        storage: { local: { get: vi.fn().mockResolvedValue(stored), set: vi.fn().mockResolvedValue(undefined) } },
        devtools: { inspectedWindow: { tabId: inspectedTabId } },
        permissions: {
            contains: vi.fn().mockResolvedValue(granted)
        },
        scripting: {
            getRegisteredContentScripts: vi.fn().mockResolvedValue(registered),
            registerContentScripts,
            updateContentScripts,
            unregisterContentScripts,
            executeScript
        }
    };
}

describe('upload capture script registration', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('registers the isolated bridge and MAIN-world hook for <all_urls> when permission is granted', async () => {
        const chromeApi = createChromeApi();
        await expect(ensureUploadCaptureScripts(chromeApi)).resolves.toBe(true);

        expect(chromeApi.permissions.contains).toHaveBeenCalledWith({ origins: ['<all_urls>'] });
        expect(chromeApi.scripting.registerContentScripts).toHaveBeenCalledTimes(1);
        const scripts = chromeApi.scripting.registerContentScripts.mock.calls[0][0];
        expect(scripts).toHaveLength(2);

        const bridge = scripts.find(script => script.id === UPLOAD_BRIDGE_SCRIPT_ID);
        expect(bridge).toMatchObject({
            matches: ['<all_urls>'],
            js: [UPLOAD_BRIDGE_SCRIPT_FILE],
            runAt: 'document_start',
            allFrames: true,
            persistAcrossSessions: true
        });
        expect(bridge.world).toBeUndefined();

        const hook = scripts.find(script => script.id === UPLOAD_HOOK_SCRIPT_ID);
        expect(hook).toMatchObject({
            matches: ['<all_urls>'],
            js: [UPLOAD_HOOK_SCRIPT_FILE],
            world: 'MAIN',
            runAt: 'document_start',
            allFrames: true,
            persistAcrossSessions: true
        });
    });

    it('updates already-registered scripts instead of registering duplicates', async () => {
        const registered = [{ id: UPLOAD_BRIDGE_SCRIPT_ID }, { id: UPLOAD_HOOK_SCRIPT_ID }];
        const chromeApi = createChromeApi({ registered });

        await expect(ensureUploadCaptureScripts(chromeApi)).resolves.toBe(true);

        expect(chromeApi.scripting.registerContentScripts).not.toHaveBeenCalled();
        expect(chromeApi.scripting.updateContentScripts).toHaveBeenCalledTimes(1);
        const updated = chromeApi.scripting.updateContentScripts.mock.calls[0][0];
        expect(updated.map(script => script.id)).toEqual([UPLOAD_BRIDGE_SCRIPT_ID, UPLOAD_HOOK_SCRIPT_ID]);
    });

    it('unregisters scripts when the optional host permission is removed', async () => {
        const registered = [{ id: UPLOAD_BRIDGE_SCRIPT_ID }, { id: UPLOAD_HOOK_SCRIPT_ID }];
        const chromeApi = createChromeApi({ granted: false, registered });

        await expect(ensureUploadCaptureScripts(chromeApi)).resolves.toBe(false);

        expect(chromeApi.scripting.unregisterContentScripts).toHaveBeenCalledWith({
            ids: [UPLOAD_BRIDGE_SCRIPT_ID, UPLOAD_HOOK_SCRIPT_ID]
        });
        expect(chromeApi.scripting.registerContentScripts).not.toHaveBeenCalled();
        expect(chromeApi.scripting.updateContentScripts).not.toHaveBeenCalled();
    });

    it('does nothing when the host permission was never granted or the scripting API is absent', async () => {
        const chromeApi = createChromeApi({ granted: false, registered: [] });
        await expect(ensureUploadCaptureScripts(chromeApi)).resolves.toBe(false);

        expect(chromeApi.scripting.registerContentScripts).not.toHaveBeenCalled();
        expect(chromeApi.scripting.unregisterContentScripts).not.toHaveBeenCalled();

        await expect(ensureUploadCaptureScripts({})).resolves.toBe(false);
        await expect(ensureUploadCaptureScripts(undefined)).resolves.toBe(false);
    });

    it('injects the bridge and hook into the inspected tab when permitted', async () => {
        const chromeApi = createChromeApi({ inspectedTabId: 42 });

        await expect(injectUploadCaptureIntoInspectedTab(chromeApi)).resolves.toBe(true);

        expect(chromeApi.scripting.executeScript).toHaveBeenCalledTimes(2);
        const [bridgeCall, hookCall] = chromeApi.scripting.executeScript.mock.calls.map(([details]) => details);
        expect(bridgeCall).toEqual({
            files: [UPLOAD_BRIDGE_SCRIPT_FILE],
            injectImmediately: true,
            target: { tabId: 42, allFrames: true }
        });
        expect(bridgeCall.world).toBeUndefined();
        expect(hookCall).toEqual({
            files: [UPLOAD_HOOK_SCRIPT_FILE],
            injectImmediately: true,
            world: 'MAIN',
            target: { tabId: 42, allFrames: true }
        });
    });

    it('retries a failed all-frames injection in the top frame only', async () => {
        const executeScript = vi.fn()
            .mockRejectedValueOnce(new Error('Cannot access a frame'))
            .mockResolvedValueOnce([])
            .mockResolvedValueOnce([])
            .mockResolvedValueOnce([]);
        const chromeApi = createChromeApi({ executeScript });

        await expect(injectUploadCaptureIntoInspectedTab(chromeApi)).resolves.toBe(true);

        const targets = executeScript.mock.calls.map(([details]) => details.target);
        expect(targets).toEqual([
            { tabId: 12, allFrames: true },
            { tabId: 12 },
            { tabId: 12, allFrames: true }
        ]);
    });

    it('does not inject when permission is missing or there is no inspected tab', async () => {
        const noPermission = createChromeApi({ granted: false });
        await expect(injectUploadCaptureIntoInspectedTab(noPermission)).resolves.toBe(false);
        expect(noPermission.scripting.executeScript).not.toHaveBeenCalled();

        const noTab = createChromeApi({ inspectedTabId: null });
        await expect(injectUploadCaptureIntoInspectedTab(noTab)).resolves.toBe(false);
        expect(noTab.scripting.executeScript).not.toHaveBeenCalled();
    });

    it('unregisters scripts and does not inject while the Settings switch is off', async () => {
        const registered = [{ id: UPLOAD_BRIDGE_SCRIPT_ID }, { id: UPLOAD_HOOK_SCRIPT_ID }];
        const chromeApi = createChromeApi({ registered, stored: { upload_capture_enabled: false } });

        await expect(activateUploadCapture(chromeApi)).resolves.toBe(false);

        expect(chromeApi.scripting.unregisterContentScripts).toHaveBeenCalledTimes(1);
        expect(chromeApi.scripting.executeScript).not.toHaveBeenCalled();
    });

    it('does not capture before the user has chosen', async () => {
        const chromeApi = createChromeApi({ stored: {} });
        await expect(activateUploadCapture(chromeApi)).resolves.toBe(false);
        expect(chromeApi.scripting.registerContentScripts).not.toHaveBeenCalled();
        expect(chromeApi.scripting.executeScript).not.toHaveBeenCalled();
    });

    it('has no choice at first and counts as off when the setting cannot be read', async () => {
        const chromeApi = createChromeApi({ stored: {} });
        await expect(getUploadCaptureChoice(chromeApi)).resolves.toBeUndefined();

        chromeApi.storage.local.get.mockRejectedValue(new Error('unavailable'));
        await expect(getUploadCaptureChoice(chromeApi)).resolves.toBe(false);
    });

    it('saves the switch and injects the inspected tab only when turned on', async () => {
        const chromeApi = createChromeApi();
        await setUploadCaptureEnabled(false, chromeApi);
        expect(chromeApi.storage.local.set).toHaveBeenLastCalledWith({ upload_capture_enabled: false });
        expect(chromeApi.scripting.executeScript).not.toHaveBeenCalled();

        await setUploadCaptureEnabled(true, chromeApi);
        expect(chromeApi.storage.local.set).toHaveBeenLastCalledWith({ upload_capture_enabled: true });
        expect(chromeApi.scripting.executeScript).toHaveBeenCalledTimes(2);
    });

    it('activates by registering future navigations and injecting the current tab', async () => {
        const chromeApi = createChromeApi();
        await expect(activateUploadCapture(chromeApi)).resolves.toBe(true);

        expect(chromeApi.scripting.registerContentScripts).toHaveBeenCalledTimes(1);
        expect(chromeApi.scripting.executeScript).toHaveBeenCalledTimes(2);
    });
});
