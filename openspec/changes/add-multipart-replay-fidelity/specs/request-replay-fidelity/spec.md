## ADDED Requirements

### Requirement: An unedited multipart body is sent with its true captured bytes when available
When the user replays a captured `multipart/form-data` request and a raw body captured through the extension's `webRequest`-based capture is available for it, the system SHALL compare the editor's body to that captured body with line endings normalized.

#### Scenario: Replaying an unedited file upload
- **WHEN** the user opens a captured request that uploaded a file, whose HAR-based body shows the file's part with no content, and a raw capture of the same request is available
- **THEN** the server receives the file's original content

#### Scenario: The editor's line endings were collapsed
- **WHEN** the captured body's line endings are `\r\n` and the editor shows the same content with `\n`, and the user sends the request without editing it
- **THEN** the server receives the captured body with its original `\r\n` line endings

#### Scenario: The user edited the body
- **WHEN** the user changes a field's value in a captured multipart body and sends the request
- **THEN** the server receives the body as shown in the editor, not the originally captured body

#### Scenario: No raw capture is available
- **WHEN** no raw-captured body is available for the request being sent, whether because the `webRequest` permission was not granted or the capture could not be matched
- **THEN** the request is sent using the body shown in the editor, as it was before this requirement existed

### Requirement: A matching captured body is transmitted exactly as captured
When the editor's multipart body matches the raw-captured body with line endings normalized, the system SHALL transmit the captured body exactly as it was captured, including file content the HAR-based capture could not deliver. When they do not match, the system SHALL transmit the editor's body as shown, unchanged by this requirement.

#### Scenario: Match transmits the captured bytes
- **WHEN** the editor's body matches the raw-captured body with line endings normalized
- **THEN** the system transmits the captured body exactly as captured

#### Scenario: Mismatch transmits the editor's body
- **WHEN** the editor's body does not match the raw-captured body with line endings normalized
- **THEN** the system transmits the editor's body as shown

### Requirement: A multipart body's raw capture is reconstructed without corrupting its bytes
When the system captures a request body through `webRequest`, it SHALL reconstruct the body as a binary-safe string in which every captured byte value is preserved, rather than decoding it as UTF-8 text.

#### Scenario: Captured body contains bytes that are not valid UTF-8
- **WHEN** a captured request body contains byte sequences that are not valid UTF-8, such as a binary image's header bytes
- **THEN** every byte value in the reconstructed body matches the originally captured byte value

### Requirement: A missing file part is surfaced, not silently sent empty
When the editor shows a multipart body whose file part (a `Content-Disposition` with `filename=`) has no content between its headers and the next boundary, and no raw-captured substitution is available for it, the system SHALL show a clear warning that the file's content could not be captured and resending will not include it.

#### Scenario: Empty file part without a raw capture
- **WHEN** the editor shows a captured request whose file part has no content and no raw capture is available
- **THEN** a warning is shown that explains the file's content is missing and will not be sent

#### Scenario: Empty file part with a raw capture available
- **WHEN** the editor shows a captured request whose file part has no content but a raw capture is available for it
- **THEN** the warning is not shown, because the captured bytes will be substituted at send time
