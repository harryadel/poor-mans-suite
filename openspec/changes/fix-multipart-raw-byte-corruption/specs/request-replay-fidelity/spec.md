## MODIFIED Requirements

### Requirement: A matching captured body is transmitted exactly as captured
When the editor's multipart body matches the raw-captured body with line endings normalized, the system SHALL transmit the captured body exactly as it was captured, including file content the HAR-based capture could not deliver. This exactness extends to the transmission itself: the captured body's bytes SHALL reach the network unmodified, neither rewritten by text-oriented line-ending normalization nor re-encoded as if it were UTF-8 text. When the editor's body does not match the raw-captured body, the system SHALL transmit the editor's body as shown, unchanged by this requirement.

#### Scenario: Match transmits the captured bytes
- **WHEN** the editor's body matches the raw-captured body with line endings normalized
- **THEN** the system transmits the captured body exactly as captured

#### Scenario: Mismatch transmits the editor's body
- **WHEN** the editor's body does not match the raw-captured body with line endings normalized
- **THEN** the system transmits the editor's body as shown

#### Scenario: File content with bytes that are not line endings
- **WHEN** the matched captured body's file content contains byte values equal to `0x0A` or `0x0D` that are not part of a line ending
- **THEN** those bytes reach the server unchanged, not rewritten into `\r\n`

#### Scenario: File content with bytes that are not valid UTF-8
- **WHEN** the matched captured body's file content contains byte values of `0x80` or above
- **THEN** the server receives those exact byte values, not a UTF-8 re-encoding of them
