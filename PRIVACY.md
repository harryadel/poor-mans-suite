# Privacy Policy for Poor Man's Suite

**Last Updated**: December 27, 2026

## Overview

Poor Man's Suite is a Chrome DevTools extension that helps developers and security researchers capture, modify, and replay HTTP requests. This privacy policy explains how we handle your data.

## Data Collection

### What We Collect

**We, the developers, do not receive any personal data or browsing information.** The extension has no servers of its own.

To do its job, Poor Man's Suite handles the HTTP traffic you inspect, which can include URLs, headers, cookies, credentials, request and response bodies, and uploaded files. That data is processed in your browser. Extension settings and cleanup state use extension-local browser storage (`localStorage` and `chrome.storage.local`) and are never transmitted to our servers. Data is sent to third-party AI services only as described below.

### Local Storage

The following data is stored locally on your device:

- **Captured HTTP Requests**: Stored in memory only, cleared when you close DevTools
- **Uploaded Files**: Contents of files you upload to websites, only while all-sites access is granted and only in memory. See [Upload Capture](#upload-capture)
- **User Preferences**: Theme, layout, filter, upload capture, and dismissed-banner preferences
- **Attack Surface Results** (Optional): If you run the AI attack surface analysis, its latest categories and reasoning, which can describe the requests analyzed, are kept in `localStorage`
- **AI API Keys** (Optional): If you choose to use AI features, your API keys, provider addresses, and model choices are stored locally in `localStorage`
- **OpenCode Session Cleanup State**: Active Poor Man's Suite OpenCode session identifiers and connection settings are held in Chrome local storage until cleanup succeeds so retries survive extension and browser restarts
- **Export Data**: Exported request data is downloaded to a location you choose

### Upload Capture

Chrome does not give extensions the contents of uploaded files, so Poor Man's Suite reads them from the page in order to replay a file upload exactly.

- **When it is active**: Only while you have granted access to all sites (`<all_urls>`), which the extension requests for multi-tab capture, Bulk Replay, and replaying requests to other sites. Before the first request, the panel explains upload capture and lets you turn it off. Nothing is read until you continue past that notice or turn capture on in Settings.
- **Where it runs**: On every website you visit, in all tabs and frames, including while DevTools is closed.
- **What it reads**: The names and contents of files sent through page uploads, together with the destination URL, method, form field name, and time. Uploads over 10 MB or 50 files are skipped.
- **Where it goes**: To the open Poor Man's Suite panel, which holds it in memory until you close DevTools at the latest. If no panel is open, it is discarded. It is never written to disk by the extension or sent to us.
- **When it leaves your browser**: Only when you replay the request with **Send** or **Bulk Replay**, which sends the files to the destination in that request.
- **How to turn it off**: Turn off **Capture uploaded files for replay** in the panel's Settings. This applies immediately, including to pages that are already open, and leaves other features working. Turning off multi-tab capture or removing the extension's site access in Chrome also stops it, once pages that are already open are reloaded.

### What We DON'T Collect

None of the following is sent to us:

- ❌ No browsing history
- ❌ No personal information
- ❌ No analytics or tracking
- ❌ No telemetry data
- ❌ No usage statistics
- ❌ No data sent to our servers

## Third-Party Services

### AI Features (Optional)

If you choose to use the AI-powered features (chat, Request Explanation, Attack Vector Suggestions, Attack Surface Analysis), Poor Man's Suite uses third-party AI services:

- **Anthropic Claude API**: When you use Claude for explanations
- **Google Gemini API**: When you use Gemini for explanations
- **OpenAI Responses API**: When you use a Codex model. Poor Man's Suite requests that OpenAI does not store the response by setting `store: false`.
- **OpenCode**: When you connect Poor Man's Suite to a local OpenCode server. OpenCode may forward request/response data to the cloud or local model you select and temporarily stores active Poor Man's Suite chat sessions in its local database.

- **Local model (Ollama)**: When you configure a local model. Data is sent to the address you enter, which is `http://localhost:11434` by default.

**Important Notes:**
- You must provide your own API keys (stored locally in your browser)
- Your API keys are never shared with us
- Request/response data is sent directly to the AI provider you choose
- Poor Man's Suite requests deletion of OpenCode sessions when their chat or request is cleared and retains retry state when deletion fails; cleanup is best-effort if the extension is uninstalled or its storage is cleared while OpenCode is unavailable
- OpenCode tools are disabled for Poor Man's Suite sessions to prevent captured content from accessing your workspace or executing commands
- OpenCode may include project and global instruction files in model context; use the isolated launch guidance in the setup guide if those files may contain sensitive information
- We have no access to this data
- Please review Anthropic's, Google's, OpenAI's, and your configured OpenCode provider's privacy policies for how they handle your data

### Extension Permissions

Poor Man's Suite has two required permissions, and requests broader network permissions only when you use a feature that needs them:

- **`storage`**: Required for durable OpenCode session-cleanup retries and the upload capture setting
- **`scripting`**: Required to run the [upload capture](#upload-capture) scripts. It gives no access to any website until you grant `<all_urls>`
- **`webRequest`**: Requested when you enable multi-tab capture or grant access to retry a failed replay
- **`<all_urls>`**: Requested when you enable multi-tab capture, start Bulk Replay, or replay requests outside the inspected origin; it also covers an approved loopback OpenCode origin. Granting it also turns on [upload capture](#upload-capture) on all sites unless you turned that off in Settings
- **`https://api.openai.com/*`**: Requested when you configure the direct OpenAI Codex provider
- The combination of **`webRequest`** and **`<all_urls>`** allows the extension to capture network requests from all tabs
- You can revoke these permissions at any time through Chrome's extension settings
- Without these permissions, Poor Man's Suite only captures requests from the currently inspected tab

## Data Security

- All data is stored locally in your browser
- No data is transmitted to external servers except the requests you replay and the AI calls you initiate
- API keys and OpenCode credentials are stored in extension localStorage as ordinary browser profile data
- Clearing browser storage or uninstalling the extension deletes extension-owned data; OpenCode or cloud AI providers may retain data according to their own storage and privacy policies

## Chrome Web Store Limited Use

Poor Man's Suite's use of information it receives through Chrome extension permissions adheres to the [Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq), including the [Limited Use](https://developer.chrome.com/docs/webstore/program-policies/limited-use) requirements. Data is used only to provide the capture, replay, and analysis features described here. It is not sold, used for advertising, or used to determine creditworthiness.

## Your Rights

- **Access**: All data is stored locally - you can access it through Chrome DevTools
- **Deletion**: Clear browser storage or uninstall the extension to delete extension-owned data, and use OpenCode/provider controls for data retained by those services
- **Control**: You control which permissions to grant and which features to use

## Changes to This Policy

We may update this privacy policy. The "Last Updated" date at the top indicates when changes were made.

## Contact

For questions about this privacy policy, please open an issue in the [Poor Man's Suite repository](https://github.com/harryadel/poor-mans-suite/issues).

## Open Source

Poor Man's Suite is open source. You can review the code to verify our privacy claims:
- [GitHub Repository](https://github.com/harryadel/poor-mans-suite)
