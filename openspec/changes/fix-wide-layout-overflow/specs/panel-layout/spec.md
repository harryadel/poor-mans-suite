## MODIFIED Requirements

### Requirement: The request and response pane headers keep every action reachable in one header row
In both the wide and compact layouts, the request and response pane headers SHALL fit in a single row. Actions that do not fit SHALL move into one overflow menu rather than wrapping or being hidden, and every action remains available through that menu.

#### Scenario: Header is too narrow for all actions, in either layout
- **WHEN** the request or response pane header cannot fit every action in one row, whether the panel is in the wide layout or the compact layout
- **THEN** the actions that do not fit appear in an overflow menu
- **AND** activating an item in the menu performs the same action as its button

#### Scenario: Header has room again, in either layout
- **WHEN** the panel widens enough, or the preference changes, so the header's actions fit
- **THEN** the actions return to the header row
