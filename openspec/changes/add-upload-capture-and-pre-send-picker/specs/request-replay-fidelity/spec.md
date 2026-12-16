## ADDED Requirements

### Requirement: Future multipart uploads are captured from the page automatically
While the optional host permission is granted, the extension SHALL hook page `fetch`, `XMLHttpRequest.send`, and multipart form submissions to capture `File`/`Blob` bytes for each file part without delaying the original request. Captured uploads SHALL be matched to the captured request by method, URL, tab, and timestamp, and their bytes SHALL be inserted into the matching file part (by part index and filename) when that request is sent or replayed by Bulk Replay.

#### Scenario: Replay a captured fetch/XHR file upload automatically
- **WHEN** a page uploads a multipart form with a file via `fetch` or `XMLHttpRequest` after the hook is active, and the user replays the captured request
- **THEN** the exact captured file bytes are sent in the matching multipart file part without a warning or file picker

#### Scenario: Binary file bytes are preserved
- **WHEN** the automatically captured file contains bytes `0x00`, `0x0A`, `0x0D`, `0x80`, and `0xFF`
- **THEN** every byte reaches the replayed request unchanged

#### Scenario: Upload cannot be captured
- **WHEN** an upload occurs without a matching page capture (for example the page was not hooked yet, the file exceeds the capture limit, or the body was built manually)
- **THEN** no automatic bytes are inserted and the request remains eligible for the manual attachment fallback

### Requirement: Missing file parts are supplied before the first Send
Before sending a multipart request, the request editor SHALL show an inline attachment bar whenever the body has a file part with empty content. The bar SHALL list each empty file part with its filename, show whether bytes are already captured/attached, and provide a file picker for each missing part. Send SHALL NOT transmit the request while an empty file part has no matching attachment unless the user explicitly chooses to send without files.

#### Scenario: Missing file blocks Send
- **WHEN** the user presses Send for a request whose file part is empty and has no matching automatic or user attachment
- **THEN** the request is not sent, the inline attachment bar highlights the missing file part, and an explicit "Send without files" action is offered

#### Scenario: Attach a file before sending
- **WHEN** the user chooses a local file in the inline bar and presses Send
- **THEN** the request is sent once with the chosen file's exact bytes in that part and no missing-file warning

#### Scenario: Explicitly send without files
- **WHEN** the user chooses "Send without files" while a file part is still empty
- **THEN** the request is sent with the empty part and the existing warning explains that Chrome cannot provide the upload bytes

#### Scenario: Automatic capture satisfies the pre-send check
- **WHEN** the request's file bytes were captured from the page and no user attachment was chosen
- **THEN** the inline bar shows the file as captured automatically and Send transmits those bytes without prompting for a file

#### Scenario: Multiple file parts
- **WHEN** a multipart request has several empty file parts
- **THEN** the inline bar lists each by filename and tracks attachments independently by part index and filename
