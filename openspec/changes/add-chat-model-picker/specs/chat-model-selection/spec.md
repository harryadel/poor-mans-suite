## Purpose

Let users see and change the AI provider and model from the chat pane while keeping the choice consistent with Settings and leaving credentials where they are.

## ADDED Requirements

### Requirement: The chat pane shows the active provider and model
The chat pane SHALL display a provider control and a model control at the top of the conversation that reflect the currently saved AI provider and model.

#### Scenario: Open the chat pane
- **WHEN** the chat pane is shown
- **THEN** the provider control selects the saved provider
- **AND** the model control selects the saved model for that provider

#### Scenario: Settings are saved while the chat pane is open
- **WHEN** the user saves a different provider or model in Settings
- **THEN** the chat pane controls update to the saved provider and model without reloading the panel

### Requirement: Only configured providers are selectable from the chat
The provider control SHALL list every supported provider, SHALL allow selecting only providers whose required credentials or model are already saved, and SHALL indicate that the others must be set up in Settings. The chat pane SHALL NOT accept credential entry.

#### Scenario: Provider without saved credentials
- **WHEN** a provider has no saved API key, or a local provider has no saved model
- **THEN** that provider appears disabled in the chat provider control with a hint pointing to Settings

#### Scenario: Provider with saved credentials
- **WHEN** a provider's required settings are saved
- **THEN** the user can select it from the chat provider control

### Requirement: Model lists come from the selected provider
When a provider is selected, the system SHALL load that provider's available models using the provider's existing discovery and SHALL keep the saved model selectable even if it is absent from the list. If discovery fails or returns nothing, the saved model SHALL remain selected and the control SHALL explain the state. Providers without discovery SHALL show the saved model only.

#### Scenario: Discovery succeeds
- **WHEN** model discovery for the selected provider returns models
- **THEN** the model control lists them
- **AND** the saved model is selected, added as a saved entry if the list lacks it

#### Scenario: Discovery fails
- **WHEN** model discovery fails, times out, or the server is unreachable
- **THEN** the saved model stays selected
- **AND** a status message describes the failure without exposing credentials

#### Scenario: Reload models
- **WHEN** the user activates the reload control
- **THEN** the system repeats discovery for the selected provider and updates the list

### Requirement: Chat selections persist and apply to the next turn
Changing the provider or model in the chat pane SHALL persist to the same stored settings that Settings uses, SHALL NOT modify stored credentials, SHALL NOT interrupt a turn already in progress, and SHALL apply to the next turn the user sends in any conversation.

#### Scenario: Switch provider from the chat
- **WHEN** the user selects a different configured provider in the chat
- **THEN** the saved active provider changes to it
- **AND** the model control shows that provider's saved model and loaded list
- **AND** the next chat turn is sent to the newly selected provider with the existing conversation history

#### Scenario: Switch model from the chat
- **WHEN** the user selects a different model in the chat
- **THEN** the saved model for the active provider changes to it
- **AND** the next chat turn uses that model

#### Scenario: Switch while a response is streaming
- **WHEN** the user changes the provider or model while a turn is in progress
- **THEN** the in-progress turn continues with the provider and model it started with
- **AND** the new selection applies from the next turn
