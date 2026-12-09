## Purpose

Give the panel one consistent, conflict-free way to offer keyboard shortcuts inside Chrome DevTools.

## ADDED Requirements

### Requirement: A panel shortcut takes precedence over browser and DevTools actions
When the user presses a key combination that is bound to a panel shortcut and that shortcut applies to the focused element, the panel SHALL perform the shortcut's action and SHALL NOT let the browser or DevTools also act on that key press. `Mod` SHALL mean `Cmd` on macOS and `Ctrl` on other platforms.

#### Scenario: Shortcut shadows a browser action
- **WHEN** the request editor has focus and the user presses `Ctrl+U`
- **THEN** the panel's action for `Ctrl+U` runs
- **AND** the browser does not open the page source

#### Scenario: Shortcut does not apply to the focused element
- **WHEN** a shortcut limited to the request editor is pressed while another field has focus
- **THEN** the panel does nothing and the key press is left to the browser and DevTools

### Requirement: Shortcuts follow the physical key
Shortcuts bound to letters, digits, or punctuation SHALL respond to the physical key position regardless of the active keyboard layout.

#### Scenario: Non-Latin layout
- **WHEN** an Arabic keyboard layout is active and the user presses `Ctrl` with the key in the `U` position
- **THEN** the shortcut bound to `Mod+U` runs

### Requirement: Leader keys offer a second key
A shortcut MAY consist of a leader key followed by a second key. After the leader key is pressed, the panel SHALL show a hint listing each available second key with a description, SHALL keep focus and selection where they were, and SHALL wait for the next key without a time limit.

#### Scenario: Complete a leader shortcut
- **WHEN** the user presses a leader key and then one of the listed second keys
- **THEN** the hint closes and that shortcut's action runs

#### Scenario: Cancel a leader shortcut
- **WHEN** the user presses a leader key and then `Escape`, or any key that is not listed
- **THEN** the hint closes and no action runs
- **AND** the pressed key is not typed into the focused field

#### Scenario: Leave a leader shortcut with the pointer
- **WHEN** the user presses a leader key and then clicks anywhere or moves focus
- **THEN** the hint closes and no action runs

### Requirement: Shortcuts avoid reserved keys
The panel SHALL NOT bind a shortcut to a key combination that the browser handles before the page, that Linux input methods use for Unicode entry, that DevTools uses for its common global actions, or that performs basic text editing. Each key combination SHALL have a single meaning across the panel, and every shortcut SHALL start with `Mod` or a function key so it cannot fire during ordinary typing.

#### Scenario: Typing is unaffected
- **WHEN** the user types letters into the request editor without holding `Mod`
- **THEN** no shortcut runs and the letters are entered

#### Scenario: DevTools command menu stays available
- **WHEN** the panel has focus and the user presses `Ctrl+Shift+P`
- **THEN** the panel does not handle the key press
