# upload-capture-control Specification

## Purpose
Defines how upload capture stays out of the page's way and how users turn it off.

## Requirements

### Requirement: Upload capture does not alter page form submissions
Upload capture SHALL observe native form submissions without cancelling, repeating, or changing them. It MAY read the files, within the capture size limit, before the browser continues with the submission. It SHALL record the method and URL the browser uses, including overrides from the button that submitted the form.

#### Scenario: Form submitted with a named button
- **WHEN** a user submits a multipart form with a file by clicking a button that has a name and value
- **THEN** the website receives the button's name and value exactly as it would without the extension

#### Scenario: Button overrides the form's destination
- **WHEN** the clicked button has a `formaction`
- **THEN** the form is submitted to that address
- **AND** the captured upload is recorded for that address

#### Scenario: Files cannot be read before the page unloads
- **WHEN** the page's policies prevent reading the files during submission and the page unloads first
- **THEN** the submission is unaffected
- **AND** the request can still be completed with the manual attachment bar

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

### Requirement: The upload bar states whether files are missing
The upload bar SHALL ask for files only while a file part has no contents available.

#### Scenario: Every file is available
- **WHEN** each empty file part was captured automatically or attached by the user
- **THEN** the bar says the listed files will be sent and does not ask for files

#### Scenario: A file is missing
- **WHEN** at least one file part has no contents available
- **THEN** the bar says file contents are missing and asks the user to choose them or send without them
