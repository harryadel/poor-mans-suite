## Purpose

Let users encode and decode parts of a request from the keyboard while editing it.

## ADDED Requirements

### Requirement: Mod+U URL-encodes the selected request text
When text is selected in the request editor, pressing `Mod+U` SHALL replace exactly the selected text with its URL-encoded form, using the same encoding as the context menu's "URL Encode (Key Char)" action. That encoding SHALL percent-encode every character except ASCII letters, digits, `-`, and `_`, so that dots in path traversal sequences are encoded too. The shortcut SHALL work in both the Pretty and the Raw request views, and the rest of the request SHALL remain unchanged.

#### Scenario: Encode a selected parameter value
- **WHEN** the user selects `a b&c=d` in the request editor and presses `Ctrl+U`
- **THEN** the selected text is replaced with `a%20b%26c%3Dd`
- **AND** the text before and after the selection is unchanged

#### Scenario: Encode a path traversal sequence
- **WHEN** the request contains `../test.php`, the user selects only `../`, and presses `Ctrl+U`
- **THEN** the request contains `%2E%2E%2Ftest.php`

#### Scenario: Encode in the Raw view
- **WHEN** the Raw request view is active, text is selected, and the user presses `Ctrl+U`
- **THEN** the selected text is replaced with its URL-encoded form
- **AND** the Pretty view shows the same request when the user switches back

### Requirement: The Mod+E leader key offers encode and decode transforms
In the request editor, `Mod+E` SHALL act as a leader key whose second key transforms the selected text: `U` URL-encodes, `Shift+U` URL-decodes, `B` Base64-encodes, `Shift+B` Base64-decodes, and `J` decodes a JWT. Each transform SHALL produce the same result as the context menu action of the same name.

#### Scenario: Decode a selected value
- **WHEN** the user selects `a%20b%26c`, presses `Ctrl+E`, and then presses `Shift+U`
- **THEN** the selected text is replaced with `a b&c`

#### Scenario: Base64 round trip
- **WHEN** the user selects text, presses `Ctrl+E` then `B`, and then `Ctrl+E` then `Shift+B`
- **THEN** the request is identical to the request before the first transform

### Requirement: A transform that cannot be applied leaves the request unchanged
When no text is selected, or the selected text cannot be converted by the chosen transform, the shortcut SHALL leave the request unchanged and SHALL NOT show an error dialog.

#### Scenario: Selection is not valid URL encoding
- **WHEN** the user selects text containing a malformed escape such as `100%`, presses `Ctrl+E`, and then presses `Shift+U`
- **THEN** the request is unchanged and no dialog is shown

#### Scenario: Press Mod+U with only a caret
- **WHEN** the caret is in the request editor with nothing selected and the user presses `Ctrl+U`
- **THEN** the request is unchanged

### Requirement: The transformed text stays selected
After a transform shortcut replaces text, the replacement SHALL be selected so the user can immediately reverse or chain transforms.

#### Scenario: Encode then decode
- **WHEN** the user selects text, presses `Ctrl+U`, and then presses `Ctrl+E` followed by `Shift+U`
- **THEN** the request is identical to the request before the first shortcut

### Requirement: Transform shortcuts can be undone
A replacement made by a transform shortcut SHALL be reversible with the editor's undo.

#### Scenario: Undo an encode
- **WHEN** the user encodes a selection with `Ctrl+U` and then presses `Ctrl+Z`
- **THEN** the request returns to its content before the encode
