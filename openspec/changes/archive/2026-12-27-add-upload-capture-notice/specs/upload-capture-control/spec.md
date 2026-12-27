## MODIFIED Requirements

### Requirement: Users can turn upload capture off
Settings SHALL provide an upload capture switch that is on by default and takes effect without saving. While it is off, the extension SHALL NOT read files uploaded to websites, including in pages that are already open, and other features that use all-sites access SHALL keep working.

#### Scenario: Default state
- **WHEN** the user continues past the upload capture notice without changing its switch and all-sites access is granted
- **THEN** upload capture is active

#### Scenario: Turn capture off
- **WHEN** the user turns the switch off
- **THEN** uploads in open and newly loaded pages are no longer read
- **AND** the choice persists after the browser restarts

#### Scenario: Turn capture back on
- **WHEN** the user turns the switch on while all-sites access is granted
- **THEN** uploads in the inspected page and newly loaded pages are captured again

#### Scenario: Setting cannot be read
- **WHEN** the stored setting cannot be read
- **THEN** upload capture stays off

## REMOVED Requirements

### Requirement: The panel discloses upload capture when requesting all-sites access
**Reason**: The inline text covered only failed replays and did not ask the user to agree.
**Migration**: Replaced by "A one-time notice precedes all-sites access".

## ADDED Requirements

### Requirement: A one-time notice precedes all-sites access
Until the user has chosen whether to allow upload capture, the panel SHALL show a notice before it requests all-sites access. The notice SHALL state what is read, where, and how to turn it off, and SHALL offer the capture switch, on by default. The extension SHALL NOT read uploaded files before the user continues past the notice or sets the switch in Settings.

#### Scenario: First request for all-sites access
- **WHEN** the user first enables multi-tab capture, starts Bulk Replay, or grants access after a failed replay
- **THEN** the notice appears before Chrome's permission prompt
- **AND** continuing stores the choice and proceeds to Chrome's prompt

#### Scenario: Decline the notice
- **WHEN** the user dismisses the notice
- **THEN** all-sites access is not requested and no choice is stored
- **AND** the notice appears again the next time access is needed

#### Scenario: Continue without upload capture
- **WHEN** the user turns the switch off in the notice and continues
- **THEN** all-sites access is requested and uploaded files are not read

#### Scenario: A choice was already made
- **WHEN** the panel needs all-sites access and the user has already made a choice in the notice or in Settings
- **THEN** the notice is not shown

#### Scenario: Access was granted outside the panel
- **WHEN** the panel opens with all-sites access granted and no choice stored
- **THEN** the notice appears and uploaded files are not read until the user continues
