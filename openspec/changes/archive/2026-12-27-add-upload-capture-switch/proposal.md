## Why

Upload capture cancels native multipart form submissions, reads the files, then resubmits the form with `form.submit()`. That drops the clicked button's name and value and ignores `formaction` and the other submitter overrides, so upload forms on any website can break while all-sites access is granted.

Upload capture also has no control of its own. Users who want multi-tab capture or cross-site replay cannot decline it, and the panel's permission prompt does not mention it.

## What Changes

- Observe native form submissions without cancelling, repeating, or changing them, and record the method and URL the browser actually uses, including the submitter's overrides.
- Add a "Capture uploaded files for replay" switch to Settings. It is on by default, applies immediately, and also stops pages that are already open.
- Mention upload capture in the panel's all-sites permission prompt and the multi-tab capture tooltip.

Non-goals:

- Turning upload capture off by default, or adding a separate consent dialog.
- Guaranteeing capture on pages whose policies prevent reading files during submission. The manual attachment bar covers those requests.

## Capabilities

### New Capabilities

- `upload-capture-control`: How upload capture stays out of the page's way and how users turn it off.

### Modified Capabilities

None. While the switch is off, the automatic capture described in `request-replay-fidelity` does not run and its manual attachment fallback applies.

## Impact

- `js/content/upload-hook.js`, `js/content/upload-bridge.js`, `js/network/upload-capture-registration.js`, `background.js`, `js/ui/upload-capture-setting.js`, `panel.html`, `js/main.js`, `js/network/handler.js`, `js/network/multi-tab.js`, with focused tests.
- Privacy: no new data is read. Users can now stop upload capture without giving up all-sites access. `PRIVACY.md` and the README are updated.
- Storage: one boolean in `chrome.storage.local`, readable by the service worker and content scripts.
- No permission, dependency, licensing, or packaging changes.
