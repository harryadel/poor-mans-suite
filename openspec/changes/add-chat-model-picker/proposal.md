## Why

The AI provider and model can only be changed from the Settings modal, several clicks away from the conversation. Users who keep more than one provider configured, or who switch between OpenCode-hosted models while investigating a request, have to leave the chat, reopen Settings, reconnect, and save for every switch.

## What Changes

- Add a provider and model picker at the top of the chat pane that shows the active selection and lets the user switch either one directly.
- Only providers with saved credentials are selectable from the chat; unconfigured providers are listed but disabled with a pointer to Settings.
- Load the model list for the selected provider using the existing discovery for Anthropic, Gemini, OpenAI Codex, and OpenCode, keeping the saved model selectable when discovery fails or returns nothing. Ollama shows the saved model only.
- Persist chat picker changes to the same stored settings the Settings modal reads, and refresh the picker when Settings are saved, so both always agree.
- The next chat turn uses the newly selected provider and model with the existing conversation history; in-flight turns are not interrupted.
- Do not add new providers, credential entry in the chat pane, per-request model memory, or any new storage beyond the existing per-provider settings.

## Capabilities

### New Capabilities

- `chat-model-selection`: Defines how the chat pane exposes the active AI provider and model, which providers are selectable, how model lists are loaded, and how selections stay in sync with Settings.

### Modified Capabilities

None.

## Impact

- Affects the chat pane markup and styling, the AI settings module, a new picker module, and focused tests.
- Model discovery reuses existing provider endpoints and permissions. No new extension permissions, dependencies, or network destinations are introduced. Discovered model lists are cached in memory for the DevTools session only.
- Credentials never appear in the chat pane. Request and response data continue to flow only to the provider the user selects, and a switch takes effect only on the next turn the user sends.
- No licensing, NOTICE, or production-package changes.
