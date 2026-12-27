## Context

`js/features/ai/core.js` already stores one `ai_provider` key and a `<provider>_model` key per provider in `localStorage`, and `js/features/llm-chat/index.js` calls `getAISettings()` at the start of every turn. The Settings modal in `js/features/ai/index.js` owns credential entry and model discovery.

## Approach

- Extract `getProviderSettings(provider)` from `getAISettings()` so the picker can read any provider's saved model and credentials, and add `selectAIModel(provider, model)` that writes only the active-provider and model keys. Credentials are untouched.
- Add `js/features/ai/model-picker.js` with `setupChatModelPicker()`. It renders the provider list from a shared `AI_PROVIDERS` table, disables providers that `isProviderConfigured()` rejects, and loads models through a `discover(provider, settings)` function that delegates to the existing fetch helpers. Tests inject their own `discover`.
- Settings saves emit `AI_SETTINGS_CHANGED_EVENT` on the shared event bus; the picker listens and reloads. Picker changes do not need to notify Settings because the modal reads `localStorage` when opened.
- Because the chat reads settings per turn and OpenCode passes the model per prompt and replays history into a fresh session when the connection changes, no chat or provider streaming code changes.

## Security boundaries

- The picker never renders or stores API keys, passwords, or URLs; it only reads them to decide whether a provider is selectable and to call discovery.
- OpenAI discovery runs only when the optional host permission is already granted; the picker never requests permissions.
- Discovered model lists stay in a module-level map keyed by provider and a credential fingerprint and are never persisted.
