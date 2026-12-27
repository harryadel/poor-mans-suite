# panel-layout Specification

## Purpose
Defines how the panel arranges its panes and keeps their controls reachable.

## Requirements

### Requirement: Header overflow follows content and pane width
The request and response pane headers SHALL update their overflow menu whenever their badges or visible actions change, or their width changes, so that no action is cut off.

#### Scenario: Badges appear after a Send
- **WHEN** a response arrives and its status, time, and size badges leave too little room for every action
- **THEN** the actions that no longer fit move into the overflow menu

#### Scenario: Pane divider is dragged
- **WHEN** the user drags the pane divider or resizes the sidebar
- **THEN** actions move into or out of the overflow menu to match the new width
