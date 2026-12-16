// Registers and injects the page upload capture scripts. The scripts are only
// active while the optional <all_urls> host permission is granted, matching
// the extension's existing capture/replay opt-in.

export const UPLOAD_BRIDGE_SCRIPT_ID = 'pms-upload-bridge';
export const UPLOAD_HOOK_SCRIPT_ID = 'pms-upload-hook';
export const UPLOAD_BRIDGE_SCRIPT_FILE = 'js/content/upload-bridge.js';
export const UPLOAD_HOOK_SCRIPT_FILE = 'js/content/upload-hook.js';

export function getUploadCaptureScripts() {
    return [
        {
            id: UPLOAD_BRIDGE_SCRIPT_ID,
            matches: ['<all_urls>'],
            js: [UPLOAD_BRIDGE_SCRIPT_FILE],
            runAt: 'document_start',
            allFrames: true,
            persistAcrossSessions: true
        },
        {
            id: UPLOAD_HOOK_SCRIPT_ID,
            matches: ['<all_urls>'],
            js: [UPLOAD_HOOK_SCRIPT_FILE],
            world: 'MAIN',
            runAt: 'document_start',
            allFrames: true,
            persistAcrossSessions: true
        }
    ];
}

async function hasAllUrlsPermission(chromeApi) {
    try {
        return await chromeApi.permissions.contains({ origins: ['<all_urls>'] });
    } catch {
        return false;
    }
}

/**
 * Makes the registered content scripts match the current host permission:
 * registers/updates them when <all_urls> is granted and unregisters them when
 * it is removed. Safe to call repeatedly (on startup and permission changes).
 */
export async function ensureUploadCaptureScripts(chromeApi = globalThis.chrome) {
    if (!chromeApi?.scripting || !chromeApi?.permissions) return false;

    const desired = getUploadCaptureScripts();
    let existing = [];
    try {
        existing = await chromeApi.scripting.getRegisteredContentScripts();
    } catch {
        existing = [];
    }
    const existingIds = new Set((existing || []).map(script => script.id));
    const granted = await hasAllUrlsPermission(chromeApi);

    if (!granted) {
        const ids = desired.map(script => script.id).filter(id => existingIds.has(id));
        if (ids.length > 0) {
            try {
                await chromeApi.scripting.unregisterContentScripts({ ids });
            } catch {
                // Nothing to remove if Chrome already discarded the registration.
            }
        }
        return false;
    }

    const toUpdate = desired.filter(script => existingIds.has(script.id));
    const toRegister = desired.filter(script => !existingIds.has(script.id));

    try {
        if (toUpdate.length > 0) {
            await chromeApi.scripting.updateContentScripts(toUpdate);
        }
        if (toRegister.length > 0) {
            await chromeApi.scripting.registerContentScripts(toRegister);
        }
        return true;
    } catch (error) {
        console.warn('Unable to register upload capture scripts:', error);
        return false;
    }
}

async function executeOnTab(chromeApi, tabId, files, world) {
    const base = { files, injectImmediately: true };
    if (world) base.world = world;

    try {
        await chromeApi.scripting.executeScript({
            ...base,
            target: { tabId, allFrames: true }
        });
        return true;
    } catch {
        // Some frames (for example restricted about:blank or error pages) can
        // reject allFrames injection; retry in the top frame only.
    }

    try {
        await chromeApi.scripting.executeScript({
            ...base,
            target: { tabId }
        });
        return true;
    } catch {
        return false;
    }
}

/**
 * Injects the upload bridge and hook into the inspected tab right away, so a
 * page that was already open when permission was granted is hooked without a
 * reload. Both scripts are idempotent.
 */
export async function injectUploadCaptureIntoInspectedTab(chromeApi = globalThis.chrome) {
    if (!chromeApi?.scripting || !chromeApi?.permissions) return false;
    const tabId = chromeApi.devtools?.inspectedWindow?.tabId;
    if (typeof tabId !== 'number') return false;
    if (!(await hasAllUrlsPermission(chromeApi))) return false;

    const bridgeInjected = await executeOnTab(chromeApi, tabId, [UPLOAD_BRIDGE_SCRIPT_FILE]);
    const hookInjected = await executeOnTab(chromeApi, tabId, [UPLOAD_HOOK_SCRIPT_FILE], 'MAIN');
    return bridgeInjected && hookInjected;
}

/**
 * Ensures future navigations are hooked and injects the capture scripts into
 * the currently inspected tab when the optional host permission is granted.
 */
export async function activateUploadCapture(chromeApi = globalThis.chrome) {
    const registered = await ensureUploadCaptureScripts(chromeApi);
    const injected = await injectUploadCaptureIntoInspectedTab(chromeApi);
    return registered || injected;
}
