// Chat model picker - switch the AI provider and model from the chat pane.
import {
    AI_PROVIDERS,
    AI_SETTINGS_CHANGED_EVENT,
    fetchAnthropicModels,
    fetchGeminiModels,
    getAISettings,
    getProviderSettings,
    isProviderConfigured,
    selectAIModel
} from './core.js';
import { fetchOpenAIModels } from './openai.js';
import { fetchOpenCodeModels } from './opencode.js';
import { events } from '../../core/events.js';

const OPENAI_ORIGIN = 'https://api.openai.com/*';

function hasPermission(origins) {
    return new Promise(resolve => {
        try {
            chrome.permissions.contains({ origins }, granted => resolve(Boolean(granted) && !chrome.runtime.lastError));
        } catch (error) {
            resolve(false);
        }
    });
}

/**
 * Discover models for a provider using its saved settings.
 * Returns { models, note } where note explains an empty or partial result.
 */
export async function discoverProviderModels(provider, settings) {
    if (!isProviderConfigured(settings)) {
        return { models: [], note: 'Set up this provider in Settings.' };
    }
    if (provider === 'anthropic') {
        return { models: await fetchAnthropicModels(settings.apiKey) };
    }
    if (provider === 'gemini') {
        return { models: await fetchGeminiModels(settings.apiKey) };
    }
    if (provider === 'openai') {
        if (!(await hasPermission([OPENAI_ORIGIN]))) {
            return { models: [], note: 'Load Codex models from Settings once to grant access.' };
        }
        return { models: await fetchOpenAIModels(settings.apiKey) };
    }
    if (provider === 'opencode') {
        return { models: await fetchOpenCodeModels(settings) };
    }
    return { models: [], note: 'Change the Ollama model in Settings.' };
}

function fingerprint(settings) {
    return [settings.provider, settings.apiKey, settings.baseUrl, settings.username, settings.password]
        .map(value => value ?? '')
        .join('\n');
}

export function setupChatModelPicker(options = {}) {
    const providerSelect = document.getElementById('llm-chat-provider-select');
    const modelSelect = document.getElementById('llm-chat-model-select');
    const reloadBtn = document.getElementById('llm-chat-model-reload');
    const status = document.getElementById('llm-chat-model-status');
    if (!providerSelect || !modelSelect) return null;

    const discover = options.discover || discoverProviderModels;
    const modelCache = new Map();
    let loadAttempt = 0;

    function setStatus(text) {
        if (status) status.textContent = text || '';
    }

    function renderProviders(activeProvider) {
        providerSelect.innerHTML = '';
        AI_PROVIDERS.forEach(({ id, label }) => {
            const option = document.createElement('option');
            const configured = isProviderConfigured(getProviderSettings(id));
            option.value = id;
            option.textContent = configured ? label : `${label} (set up in Settings)`;
            option.disabled = !configured && id !== activeProvider;
            providerSelect.appendChild(option);
        });
        providerSelect.value = activeProvider;
    }

    function renderModels(models, currentModel) {
        modelSelect.innerHTML = '';
        models.forEach(model => {
            const option = document.createElement('option');
            option.value = model.id;
            option.textContent = model.label || model.id;
            modelSelect.appendChild(option);
        });
        if (currentModel && !models.some(model => model.id === currentModel)) {
            const saved = document.createElement('option');
            saved.value = currentModel;
            saved.textContent = models.length ? `${currentModel} (saved)` : currentModel;
            modelSelect.appendChild(saved);
        }
        if (!modelSelect.options.length) {
            const empty = document.createElement('option');
            empty.value = '';
            empty.textContent = 'No model selected';
            empty.disabled = true;
            modelSelect.appendChild(empty);
        }
        modelSelect.value = currentModel || modelSelect.options[0]?.value || '';
        modelSelect.disabled = modelSelect.options.length === 1 && !modelSelect.options[0].value;
    }

    async function loadModels(provider, settings, { force = false } = {}) {
        const attempt = ++loadAttempt;
        const key = fingerprint(settings);
        const cached = modelCache.get(provider);
        if (!force && cached && cached.key === key) {
            renderModels(cached.models, settings.model);
            setStatus(cached.note || '');
            return;
        }

        renderModels(cached && cached.key === key ? cached.models : [], settings.model);
        if (!isProviderConfigured(settings)) {
            setStatus('Set up this provider in Settings.');
            return;
        }

        setStatus('Loading models...');
        if (reloadBtn) reloadBtn.disabled = true;
        try {
            const result = await discover(provider, settings);
            if (attempt !== loadAttempt) return;
            const models = Array.isArray(result?.models) ? result.models : [];
            const note = result?.note || (models.length ? '' : 'No models were found. Using the saved model.');
            modelCache.set(provider, { key, models, note });
            renderModels(models, settings.model);
            setStatus(note);
        } catch (error) {
            if (attempt !== loadAttempt) return;
            modelCache.delete(provider);
            renderModels([], settings.model);
            setStatus(`Could not load models: ${error.message || error}`);
        } finally {
            if (attempt === loadAttempt && reloadBtn) reloadBtn.disabled = false;
        }
    }

    function refresh({ force = false } = {}) {
        const settings = getAISettings();
        renderProviders(settings.provider);
        return loadModels(settings.provider, settings, { force });
    }

    providerSelect.addEventListener('change', () => {
        const provider = providerSelect.value;
        const settings = getProviderSettings(provider);
        selectAIModel(provider, settings.model);
        events.emit(AI_SETTINGS_CHANGED_EVENT, { source: 'chat-picker', provider, model: settings.model });
        refresh();
    });

    modelSelect.addEventListener('change', () => {
        const provider = providerSelect.value;
        const model = modelSelect.value;
        if (!model) return;
        selectAIModel(provider, model);
        events.emit(AI_SETTINGS_CHANGED_EVENT, { source: 'chat-picker', provider, model });
    });

    reloadBtn?.addEventListener('click', () => {
        refresh({ force: true });
    });

    events.on(AI_SETTINGS_CHANGED_EVENT, detail => {
        if (detail?.source === 'chat-picker') return;
        refresh({ force: true });
    });

    refresh();
    return { refresh };
}
