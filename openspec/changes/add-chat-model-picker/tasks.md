## 1. Settings Foundations

- [x] 1.1 Add `AI_PROVIDERS`, `getProviderSettings`, `isProviderConfigured`, `selectAIModel`, and `AI_SETTINGS_CHANGED_EVENT` to the AI core module without changing `getAISettings` results, and verify existing provider tests still pass.

## 2. Chat Picker

- [x] 2.1 Add the provider and model picker markup below the chat header and style it for every theme.
- [x] 2.2 Implement `setupChatModelPicker()` with provider rendering, disabled unconfigured providers, model discovery per provider with session caching, saved-model fallback, a reload control, status text, and persistence through `selectAIModel`.
- [x] 2.3 Wire the picker from `setupAIFeatures()` and emit the settings-changed event after Settings saves so the picker refreshes.

## 3. Verification

- [x] 3.1 Add focused tests covering provider rendering and disabled state, provider and model switching persistence, discovery failure fallback, Settings-save refresh, OpenCode discovery wiring, and the markup placement.
- [x] 3.2 Document the picker in the README, run `npm test`, and run `openspec validate add-chat-model-picker --strict`.
