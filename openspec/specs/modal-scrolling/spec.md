# modal-scrolling Specification

## Purpose
Defines how modals show that their content scrolls.

## Requirements

### Requirement: Modals show when their content scrolls
A modal whose content is taller than the space available SHALL show a persistent scrollbar coloured from the active theme, and SHALL reserve space for it so the content does not shift.

#### Scenario: Settings do not fit in a short panel
- **WHEN** the user opens Settings in a panel too short to show every option
- **THEN** a scrollbar is visible without scrolling first
- **AND** its colour follows the active theme

#### Scenario: Content grows past the available height
- **WHEN** the content of an open modal grows until it overflows
- **THEN** the scrollbar appears without changing the content width
