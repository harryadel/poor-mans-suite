## Purpose

Show an HTML response in the Response pane's Preview tab the way the site would look in a browser, without executing the page unless the user opts in.

## ADDED Requirements

### Requirement: Preview resolves relative URLs against the request URL
When the Preview tab renders an HTML response, the system SHALL resolve the page's relative URLs against the URL of the request shown in the request editor, formed from its request line, its `Host` header, and the HTTPS toggle. Resources the page references by root-relative or document-relative URL SHALL load from that site rather than from the extension.

#### Scenario: Preview a page with relative resources
- **WHEN** the Preview tab shows an HTML response for `https://shop.test/shop/page` that references `/style.css` and `img/logo.png`
- **THEN** the stylesheet is requested from `https://shop.test/style.css`
- **AND** the image is requested from `https://shop.test/shop/img/logo.png`

#### Scenario: Preview a response to an edited request
- **WHEN** the user edits the request path or `Host` header, sends the request, and opens the Preview tab
- **THEN** the page's relative URLs resolve against the edited request's URL

#### Scenario: HTTPS toggle is off
- **WHEN** the HTTPS toggle is off and the Preview tab renders an HTML response
- **THEN** the page's relative URLs resolve against the `http` form of the request URL

#### Scenario: Request has no usable target
- **WHEN** the request in the editor has no `Host` header and no absolute request target
- **THEN** the Preview tab renders the response without a site base URL
- **AND** no error is shown

### Requirement: Preview honors a base URL declared by the page
When the previewed page declares its own base URL, the system SHALL resolve that base against the request URL and use the result for the page's relative URLs. A declared base that is not an `http` or `https` URL SHALL be ignored in favor of the request URL.

#### Scenario: Page declares a relative base
- **WHEN** a page requested from `https://shop.test/shop/page` declares the base `/app/` and references `logo.png`
- **THEN** the image is requested from `https://shop.test/app/logo.png`

#### Scenario: Page declares an absolute base
- **WHEN** a page declares the base `https://cdn.test/assets/`
- **THEN** the page's relative URLs resolve against `https://cdn.test/assets/`

#### Scenario: Page declares an unusable base
- **WHEN** a page declares a base that is not an `http` or `https` URL
- **THEN** the page's relative URLs resolve against the request URL

### Requirement: Preview keeps the page's rendering mode and safety defaults
Resolving site URLs SHALL NOT change the previewed page's document mode or its other markup, and SHALL NOT enable script execution. Scripts SHALL stay disabled unless the user turns on "Allow Scripts". Response bodies that are not HTML SHALL continue to be shown as inert text.

#### Scenario: Page with a doctype
- **WHEN** the Preview tab renders an HTML response that starts with a doctype
- **THEN** the page renders in standards mode

#### Scenario: Page containing scripts with default settings
- **WHEN** the Preview tab renders a page that contains inline and external scripts and "Allow Scripts" is off
- **THEN** the page's images and stylesheets load
- **AND** none of the page's scripts run

#### Scenario: Non-HTML response
- **WHEN** the Preview tab renders a response whose body is not an HTML document
- **THEN** the body is shown as text and any markup inside it is not rendered

### Requirement: Preview follows the current response
While the Preview tab is showing, the system SHALL re-render it whenever a sent request completes, so that it always shows the same response as the status and the other response tabs. A failed request SHALL replace the previous page with the error text. A response that arrives after the user has moved to another request SHALL NOT change the preview.

#### Scenario: Send with the Preview tab open
- **WHEN** the Preview tab is showing and the user sends a request that returns an HTML page
- **THEN** the Preview tab shows the new page without switching tabs

#### Scenario: Send fails with the Preview tab open
- **WHEN** the Preview tab is showing and a sent request fails
- **THEN** the Preview tab shows the error text instead of the previous page

#### Scenario: Send with another response tab open
- **WHEN** another response tab is showing and the user sends a request
- **THEN** the preview is not rendered until the user opens the Preview tab

#### Scenario: Response arrives for a request no longer on screen
- **WHEN** the user sends a request, selects a different request, and the first response then arrives
- **THEN** the Preview tab keeps showing the selected request's response
