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
- **WHEN** all-sites access is granted and the user has never changed the switch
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

### Requirement: The panel discloses upload capture when requesting all-sites access
The panel's all-sites permission prompt and the control that enables multi-tab capture SHALL state that uploaded files are captured, and the prompt SHALL say where to turn that off.

#### Scenario: Replay needs all-sites access
- **WHEN** the panel asks for all-sites access after a failed replay
- **THEN** the prompt explains that files uploaded on any site are read for replay unless this is turned off in Settings
