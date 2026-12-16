// Isolated-world bridge: validates page upload captures and forwards them to
// the DevTools panel through chrome.runtime messaging.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import vm from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

const bridgeSource = readFileSync(resolve(process.cwd(), 'js/content/upload-bridge.js'), 'utf8');

function createBridgeEnv() {
    const listeners = {};
    const sent = [];
    const window = {
        addEventListener(type, listener) {
            (listeners[type] ||= []).push(listener);
        }
    };
    const chrome = {
        runtime: {
            lastError: undefined,
            sendMessage: vi.fn((message, callback) => {
                sent.push(message);
                callback?.();
            })
        }
    };

    const context = { window, chrome, console };
    vm.createContext(context);
    vm.runInContext(bridgeSource, context);

    function dispatch(data, source = window) {
        for (const listener of listeners.message || []) {
            listener({ source, data });
        }
    }

    return { window, chrome, sent, dispatch, context };
}

function validCapture(overrides = {}) {
    return {
        method: 'POST',
        url: 'https://example.com/upload',
        timeStamp: 1_000_000,
        parts: [{
            index: 0,
            fieldName: 'avatar',
            filename: 'photo.bin',
            size: 4,
            bytes: btoa('\x00\x0a\xffA')
        }],
        ...overrides
    };
}

describe('upload capture bridge', () => {
    it('forwards a valid page capture to the panel', () => {
        const env = createBridgeEnv();
        const capture = validCapture();

        env.dispatch({ channel: 'poor-mans-suite-upload', type: 'capture', capture });

        expect(env.chrome.runtime.sendMessage).toHaveBeenCalledTimes(1);
        expect(env.sent).toEqual([{ type: 'pms-upload-capture', capture }]);
    });

    it('ignores unrelated messages and messages from another window', () => {
        const env = createBridgeEnv();
        const capture = validCapture();

        env.dispatch({ channel: 'other-channel', type: 'capture', capture });
        env.dispatch({ channel: 'poor-mans-suite-upload', type: 'other', capture });
        env.dispatch({ channel: 'poor-mans-suite-upload', type: 'capture', capture: null });
        env.dispatch({ channel: 'poor-mans-suite-upload', type: 'capture', capture }, {});

        expect(env.sent).toHaveLength(0);
    });

    it('rejects captures with invalid fields or invalid base64', () => {
        const env = createBridgeEnv();
        const invalid = [
            validCapture({ method: '' }),
            validCapture({ url: 'ftp://example.com/upload' }),
            validCapture({ timeStamp: Number.NaN }),
            validCapture({ parts: [] }),
            validCapture({ parts: 'not-an-array' }),
            validCapture({ parts: [null] }),
            validCapture({ parts: [{ ...validCapture().parts[0], index: -1 }] }),
            validCapture({ parts: [{ ...validCapture().parts[0], index: 1.5 }] }),
            validCapture({ parts: [{ ...validCapture().parts[0], filename: null }] }),
            validCapture({ parts: [{ ...validCapture().parts[0], fieldName: 7 }] }),
            validCapture({ parts: [
                { ...validCapture().parts[0], index: 0 },
                { ...validCapture().parts[0], index: 0 }
            ] }),
            validCapture({ parts: [{ ...validCapture().parts[0], bytes: 'not base64!' }] }),
            validCapture({ parts: [{ ...validCapture().parts[0], bytes: 'AA=A' }] }),
            validCapture({ parts: [{ ...validCapture().parts[0], bytes: 'A' }] })
        ];

        for (const capture of invalid) {
            env.dispatch({ channel: 'poor-mans-suite-upload', type: 'capture', capture });
        }

        expect(env.sent).toHaveLength(0);
    });

    it('rejects captures over the part-count or total-size limit', () => {
        const env = createBridgeEnv();
        const tooManyParts = validCapture({
            parts: Array.from({ length: 51 }, (_, index) => ({
                ...validCapture().parts[0],
                index
            }))
        });
        const tooLarge = validCapture({
            parts: [{ ...validCapture().parts[0], bytes: 'A'.repeat(16 * 1024 * 1024 + 4) }]
        });

        env.dispatch({ channel: 'poor-mans-suite-upload', type: 'capture', capture: tooManyParts });
        env.dispatch({ channel: 'poor-mans-suite-upload', type: 'capture', capture: tooLarge });

        expect(env.sent).toHaveLength(0);
    });

    it('is idempotent when loaded more than once', () => {
        const env = createBridgeEnv();
        vm.runInContext(bridgeSource, env.context);

        env.dispatch({ channel: 'poor-mans-suite-upload', type: 'capture', capture: validCapture() });

        expect(env.sent).toHaveLength(1);
    });
});
