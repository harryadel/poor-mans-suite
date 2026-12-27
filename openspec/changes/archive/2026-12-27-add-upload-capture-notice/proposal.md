## Why

Granting all-sites access also starts upload capture, but multi-tab capture only says so in a tooltip and Bulk Replay only shows Chrome's own prompt. Users should see what is read, and agree, before it starts. The Chrome Web Store can require this inside the product.

## What Changes

- Show a one-time notice before the panel first asks for all-sites access. It explains upload capture and offers the capture switch, on by default.
- Start upload capture only after the user continues past the notice or sets the switch in Settings.
- Show the same notice when the panel opens with all-sites access already granted but no choice made, for example when access was given from Chrome's extension settings.
- Replace the upload sentence in the failed-replay prompt with the notice.

Non-goals:

- Turning upload capture off by default.
- Repeating the notice after a choice is made.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `upload-capture-control`: Capture waits for the notice, which replaces the inline disclosure.

## Impact

- `js/ui/upload-capture-notice.js`, `js/network/permissions.js`, `js/network/multi-tab.js`, `js/network/handler.js`, `js/network/upload-capture-registration.js`, `js/content/upload-bridge.js`, `js/ui/upload-capture-setting.js`, `js/main.js`, `panel.html`, `css/panel.css`, with focused tests.
- Privacy: files are never read before the user has seen the notice. `PRIVACY.md` and the README are updated.
- Storage: reuses the existing setting; an unset value now means the user has not chosen yet.
- No permission, dependency, licensing, or packaging changes.
