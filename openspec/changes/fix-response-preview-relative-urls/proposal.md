## Why

The Response pane's Preview tab is meant to show an HTML response the way the site looks in a browser, but most pages render broken there: images are missing and styling is gone. The preview document is loaded from the response text, so it has no address of its own, and every relative URL in the page (`/img/logo.png`, `css/site.css`) resolves against the extension instead of the site and fails to load. Only resources referenced by absolute URL appear.

Sending a request while the Preview tab is open also leaves the previous page on screen, so the preview can show a response that no longer matches the status, size, and other response tabs.

## What Changes

- Resolve relative URLs in a previewed HTML response against the URL of the request shown in the editor (request line, `Host` header, and the HTTPS toggle), so the page's own images, stylesheets, fonts, and links load from the site.
- Honor a base URL the page declares itself, resolved against that same request URL.
- Keep the page's document mode and markup otherwise unchanged.
- Re-render the Preview tab when a sent request completes or fails while that tab is showing.

Non-goals:

- Running the site's JavaScript. Scripts stay off by default, and the extension's content security policy still blocks page scripts when "Allow Scripts" is ticked; changing that needs a separate change.
- Rendering non-HTML responses such as images or PDFs.
- Using the final URL after redirects as the base; the request's own URL is used.

## Capabilities

### New Capabilities

- `response-preview`: Defines how the Response pane's Preview tab renders an HTML response, which address its relative URLs resolve against, and when it follows the current response.

### Modified Capabilities

None.

## Impact

- Affects `js/ui/request-editor.js` (preview rendering), `js/network/handler.js` (refresh after a send), and `js/features/repeater-context.js` (exports the existing request-URL derivation), with focused tests.
- Network and privacy: previewing a page now requests its relatively referenced resources from the target site, the same way absolutely referenced resources were already requested. Nothing is sent anywhere else, and no response data leaves the panel.
- No new permissions, storage, dependencies, licensing, NOTICE, or production-package changes.
