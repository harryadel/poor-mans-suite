import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';

const opencodeMocks = vi.hoisted(() => ({ fetchOpenCodeModels: vi.fn() }));
vi.mock('../js/features/ai/opencode.js', () => ({
    fetchOpenCodeModels: opencodeMocks.fetchOpenCodeModels
}));
vi.mock('../js/features/ai/openai.js', () => ({
    fetchOpenAIModels: vi.fn()
}));

import { events } from '../js/core/events.js';
import {
    AI_SETTINGS_CHANGED_EVENT,
    getAISettings,
    getProviderSettings,
    isProviderConfigured,
    selectAIModel
} from '../js/features/ai/core.js';
import { discoverProviderModels, setupChatModelPicker } from '../js/features/ai/model-picker.js';

function mountPicker() {
    document.body.innerHTML = `
        <div id="llm-chat-model-bar">
            <select id="llm-chat-provider-select"></select>
            <select id="llm-chat-model-select"></select>
            <button id="llm-chat-model-reload" type="button"></button>
            <span id="llm-chat-model-status"></span>
        </div>`;
    return {
        provider: document.getElementById('llm-chat-provider-select'),
        model: document.getElementById('llm-chat-model-select'),
        reload: document.getElementById('llm-chat-model-reload'),
        status: document.getElementById('llm-chat-model-status')
    };
}

function optionFor(select, value) {
    return Array.from(select.options).find(option => option.value === value);
}

function change(select, value) {
    select.value = value;
    select.dispatchEvent(new Event('change'));
}

const flush = () => new Promise(resolve => setTimeout(resolve, 0));

describe('chat model picker', () => {
    let store;

    beforeEach(() => {
        store = new Map();
        vi.stubGlobal('localStorage', {
            getItem: key => store.get(key) ?? null,
            setItem: (key, value) => store.set(key, String(value)),
            removeItem: key => store.delete(key)
        });
        vi.stubGlobal('chrome', {
            permissions: { contains: (_query, cb) => cb(false) },
            runtime: {}
        });
        events.removeAllListeners(AI_SETTINGS_CHANGED_EVENT);
        opencodeMocks.fetchOpenCodeModels.mockReset();
    });

    it('describes which providers are ready to use', () => {
        expect(isProviderConfigured(getProviderSettings('anthropic'))).toBe(false);
        localStorage.setItem('anthropic_api_key', 'sk-ant-test');
        expect(isProviderConfigured(getProviderSettings('anthropic'))).toBe(true);
        expect(isProviderConfigured(getProviderSettings('opencode'))).toBe(false);
        localStorage.setItem('opencode_model', 'anthropic/claude');
        expect(isProviderConfigured(getProviderSettings('opencode'))).toBe(true);
        expect(isProviderConfigured(getProviderSettings('local'))).toBe(false);
    });

    it('lists every provider but only enables configured ones', async () => {
        localStorage.setItem('ai_provider', 'anthropic');
        localStorage.setItem('anthropic_api_key', 'sk-ant-test');
        localStorage.setItem('anthropic_model', 'claude-saved');
        localStorage.setItem('opencode_model', 'anthropic/claude');
        const ui = mountPicker();
        const discover = vi.fn().mockResolvedValue({ models: [{ id: 'claude-a', label: 'Claude A' }] });

        setupChatModelPicker({ discover });
        await flush();

        expect(Array.from(ui.provider.options).map(option => option.value)).toEqual([
            'anthropic', 'gemini', 'openai', 'local', 'opencode'
        ]);
        expect(ui.provider.value).toBe('anthropic');
        expect(optionFor(ui.provider, 'gemini').disabled).toBe(true);
        expect(optionFor(ui.provider, 'gemini').textContent).toContain('set up in Settings');
        expect(optionFor(ui.provider, 'opencode').disabled).toBe(false);
        expect(discover).toHaveBeenCalledWith('anthropic', expect.objectContaining({ apiKey: 'sk-ant-test' }));
        expect(Array.from(ui.model.options).map(option => option.value)).toEqual(['claude-a', 'claude-saved']);
        expect(ui.model.value).toBe('claude-saved');
        expect(optionFor(ui.model, 'claude-saved').textContent).toBe('claude-saved (saved)');
    });

    it('switches provider and model and persists both without touching credentials', async () => {
        localStorage.setItem('ai_provider', 'anthropic');
        localStorage.setItem('anthropic_api_key', 'sk-ant-test');
        localStorage.setItem('anthropic_model', 'claude-saved');
        localStorage.setItem('opencode_password', 'secret');
        localStorage.setItem('opencode_model', 'anthropic/claude');
        const ui = mountPicker();
        const discover = vi.fn(async provider => ({
            models: provider === 'opencode'
                ? [{ id: 'anthropic/claude', label: 'Claude' }, { id: 'openai/gpt', label: 'GPT' }]
                : [{ id: 'claude-saved', label: 'Claude' }]
        }));
        const changes = [];
        events.on(AI_SETTINGS_CHANGED_EVENT, detail => changes.push(detail));

        setupChatModelPicker({ discover });
        await flush();

        change(ui.provider, 'opencode');
        await flush();
        expect(getAISettings()).toMatchObject({ provider: 'opencode', model: 'anthropic/claude', password: 'secret' });
        expect(ui.model.value).toBe('anthropic/claude');
        expect(Array.from(ui.model.options).map(option => option.value)).toEqual(['anthropic/claude', 'openai/gpt']);

        change(ui.model, 'openai/gpt');
        expect(getAISettings()).toMatchObject({ provider: 'opencode', model: 'openai/gpt' });
        expect(localStorage.getItem('anthropic_model')).toBe('claude-saved');
        expect(localStorage.getItem('anthropic_api_key')).toBe('sk-ant-test');
        expect(changes.map(detail => detail.source)).toEqual(['chat-picker', 'chat-picker']);
    });

    it('keeps the saved model and explains failures when discovery breaks', async () => {
        localStorage.setItem('ai_provider', 'opencode');
        localStorage.setItem('opencode_model', 'anthropic/claude');
        const ui = mountPicker();
        const discover = vi.fn().mockRejectedValue(new Error('server unreachable'));

        setupChatModelPicker({ discover });
        await flush();

        expect(ui.model.value).toBe('anthropic/claude');
        expect(ui.status.textContent).toContain('server unreachable');
        expect(getAISettings().model).toBe('anthropic/claude');
    });

    it('shows the saved model only for providers without discovery', async () => {
        localStorage.setItem('ai_provider', 'local');
        localStorage.setItem('local_model', 'llama3');
        const ui = mountPicker();

        setupChatModelPicker();
        await flush();

        expect(Array.from(ui.model.options).map(option => option.value)).toEqual(['llama3']);
        expect(ui.status.textContent).toContain('Settings');
    });

    it('refreshes when Settings are saved and when reload is pressed', async () => {
        localStorage.setItem('ai_provider', 'anthropic');
        localStorage.setItem('anthropic_api_key', 'sk-ant-test');
        localStorage.setItem('anthropic_model', 'claude-saved');
        const ui = mountPicker();
        const discover = vi.fn().mockResolvedValue({ models: [] });

        setupChatModelPicker({ discover });
        await flush();
        expect(discover).toHaveBeenCalledTimes(1);

        localStorage.setItem('gemini_api_key', 'AIza-test');
        selectAIModel('gemini', 'gemini-pro');
        events.emit(AI_SETTINGS_CHANGED_EVENT, { source: 'settings' });
        await flush();
        expect(ui.provider.value).toBe('gemini');
        expect(ui.model.value).toBe('gemini-pro');
        expect(discover).toHaveBeenLastCalledWith('gemini', expect.objectContaining({ apiKey: 'AIza-test' }));

        ui.reload.click();
        await flush();
        expect(discover).toHaveBeenCalledTimes(3);
    });

    it('does not interrupt a turn: settings are only read when a turn starts', () => {
        localStorage.setItem('ai_provider', 'anthropic');
        localStorage.setItem('anthropic_api_key', 'sk-ant-test');
        localStorage.setItem('anthropic_model', 'claude-saved');
        const turnSettings = getAISettings();
        selectAIModel('anthropic', 'claude-next');
        expect(turnSettings.model).toBe('claude-saved');
        expect(getAISettings().model).toBe('claude-next');
    });

    it('routes OpenCode discovery through the loopback client with saved connection details', async () => {
        localStorage.setItem('opencode_base_url', 'http://127.0.0.1:4096');
        localStorage.setItem('opencode_password', 'secret');
        localStorage.setItem('opencode_model', 'anthropic/claude');
        opencodeMocks.fetchOpenCodeModels.mockResolvedValue([{ id: 'anthropic/claude', label: 'Claude' }]);

        const result = await discoverProviderModels('opencode', getProviderSettings('opencode'));

        expect(opencodeMocks.fetchOpenCodeModels).toHaveBeenCalledWith(expect.objectContaining({
            baseUrl: 'http://127.0.0.1:4096',
            password: 'secret'
        }));
        expect(result.models).toEqual([{ id: 'anthropic/claude', label: 'Claude' }]);
    });

    it('skips OpenAI discovery until its host permission exists', async () => {
        localStorage.setItem('openai_api_key', 'sk-test');
        const result = await discoverProviderModels('openai', getProviderSettings('openai'));
        expect(result.models).toEqual([]);
        expect(result.note).toContain('Settings');
    });

    it('places the picker between the chat header and the conversation', () => {
        const panel = readFileSync('panel.html', 'utf8');
        const paneStart = panel.indexOf('id="llm-chat-pane"');
        const barStart = panel.indexOf('id="llm-chat-model-bar"');
        const bodyStart = panel.indexOf('class="pane-body llm-chat-body"');
        expect(paneStart).toBeGreaterThan(-1);
        expect(barStart).toBeGreaterThan(paneStart);
        expect(bodyStart).toBeGreaterThan(barStart);
        const bar = panel.slice(barStart, bodyStart);
        expect(bar).toContain('id="llm-chat-provider-select"');
        expect(bar).toContain('id="llm-chat-model-select"');
        expect(bar).toContain('id="llm-chat-model-reload"');
    });
});
