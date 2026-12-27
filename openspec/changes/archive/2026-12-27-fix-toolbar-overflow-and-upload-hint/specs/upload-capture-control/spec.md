## ADDED Requirements

### Requirement: The upload bar states whether files are missing
The upload bar SHALL ask for files only while a file part has no contents available.

#### Scenario: Every file is available
- **WHEN** each empty file part was captured automatically or attached by the user
- **THEN** the bar says the listed files will be sent and does not ask for files

#### Scenario: A file is missing
- **WHEN** at least one file part has no contents available
- **THEN** the bar says file contents are missing and asks the user to choose them or send without them
