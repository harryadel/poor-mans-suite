## ADDED Requirements

### Requirement: A multipart body is sent with the line endings its boundaries require
When the request being sent has a `Content-Type: multipart/form-data` header, the system SHALL transmit the body with `\r\n` line endings throughout, regardless of the line endings present in the request editor. This SHALL apply whether the body is unedited or edited, and SHALL NOT change the body's content, field order, or boundary value — only its line breaks.

#### Scenario: Unedited multipart body with bare newlines
- **WHEN** the editor holds a captured multipart body whose part boundaries and headers are separated by bare `\n`
- **THEN** the server receives the body with `\r\n` before each `--<boundary>` line and between each part's headers and content

#### Scenario: Edited multipart body
- **WHEN** the user edits a field's value inside a multipart body shown with bare `\n` line breaks and sends the request
- **THEN** the server receives the edited value
- **AND** the body's line breaks are `\r\n`

#### Scenario: Mixed line endings
- **WHEN** a multipart body mixes `\r\n` and bare `\n` line breaks
- **THEN** the server receives the body with `\r\n` consistently throughout

#### Scenario: Non-multipart body is unaffected
- **WHEN** the request being sent has a `Content-Type` of `application/json` or `application/x-www-form-urlencoded`
- **THEN** the body's line endings are sent exactly as they appear in the editor
