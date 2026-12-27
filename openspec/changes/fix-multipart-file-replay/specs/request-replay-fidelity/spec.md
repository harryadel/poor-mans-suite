## ADDED Requirements

### Requirement: A missing file part is explained and can be supplied from a local file
When a multipart body has a file part (a `Content-Disposition` with `filename=`) with no content after raw-capture substitution and stored user attachments are applied, the system SHALL show a warning that explains Chrome does not expose uploaded file contents to extensions and that the file part was sent empty. The warning SHALL include a file picker for each empty file part, labelled with that part's filename.

#### Scenario: Empty file part without an attachment
- **WHEN** a captured multipart request whose file part has no content is sent and no user attachment matches it
- **THEN** the request is sent as shown and a warning explains that Chrome cannot provide uploaded file bytes and offers a file picker for the empty part

#### Scenario: File part already has content
- **WHEN** the multipart body's file part already has content (or a matching attachment was applied)
- **THEN** the warning is not shown

#### Scenario: Bulk Replay result with an empty file part
- **WHEN** a Bulk Replay result was sent with an empty file part and no attachment matched
- **THEN** opening that result shows the same warning and file picker

### Requirement: User-attached files are transmitted byte-for-byte
When the user selects a local file in the warning's picker for a request's empty file part, the system SHALL store the file's bytes for that request and file-part index and SHALL insert them into the matching file part (matched by part index and filename) the next time the request is sent or replayed by Bulk Replay, transmitting the resulting body as literal bytes.

#### Scenario: Attach a file and send again
- **WHEN** the user selects a file for an empty file part and sends the request again
- **THEN** the server receives the exact bytes of the selected file in that part, not a UTF-8 re-encoding or line-ending rewrite

#### Scenario: Attached file has arbitrary binary bytes
- **WHEN** the selected file contains bytes 0x00, 0x0A, 0x0D, 0x80, and 0xFF
- **THEN** every one of those byte values reaches the server unchanged inside the multipart part

#### Scenario: The editor body was edited before attaching
- **WHEN** the user edits a text field in the multipart body and attaches a file before sending
- **THEN** the edited field value is sent together with the attached file's exact bytes

#### Scenario: Attached filename no longer matches the edited part
- **WHEN** the user changes the part's filename in the editor so it differs from the stored attachment's filename
- **THEN** that stored attachment is not inserted and the request is sent as shown with the warning if the part is still empty
