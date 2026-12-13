# Architecture

## Current implementation

`apps/extension` is the only implementation package. WXT builds Chrome MV3 entrypoints. The popup is a deliberately small shell. No content scripts, page access, provider traffic, or product checking engine are implemented in Phase 01.

## Target logical layers

1. **Extension presentation**: popup/options surfaces and accessible controls.
2. **Editor integration**: adapters for input, textarea, and later contenteditable editors; own range tracking and mutation safety.
3. **Core**: orchestration/use cases with injected ports, independent of Chrome and React.
4. **Language engine**: dictionary-backed spelling and separate grammar rules.
5. **AI provider**: provider interface; OpenRouter adapter owns HTTP details and errors.
6. **Prompt engine**: versioned prompt templates and structured task construction.
7. **Suggestion processing**: validation, normalization, stale-range detection, overlap resolution.
8. **Replacement engine**: minimal range edits, undo/redo metadata, diff support.
9. **Storage/settings**: typed schemas and browser storage adapter; memory adapter for tests.
10. **Security/privacy**: permission review, secret boundary, site exclusions, consent and disclosure.
11. **Shared types/UI**: shared domain contracts and reusable accessible primitives.

These are logical responsibilities, not a mandate to create empty packages. Split into workspace packages when implementation needs independent reuse or dependency boundaries.

## Dependency direction

UI and platform adapters depend inward on core contracts. Core depends on injected interfaces and shared domain types only. Provider and browser implementations sit at the edge. Core must not import Chrome globals, React, or provider SDKs. Native Fetch is the HTTP transport. Shadow DOM is the isolation boundary for UI injected into host pages.

## Data flow

For local checks, editor adapter captures a bounded text snapshot, core invokes local engines, and suggestion processing returns ranges tied to that snapshot. Before application, adapter verifies the target range is still current. For AI, explicit user action produces a minimal request through core to the selected provider adapter; validated results return through the same suggestion/replacement path. No centralized service is involved.

## Extension boundaries

Use MV3 service worker for lifecycle/background work, options/popup for settings, and content scripts only when required for editor integration. Never expose secrets to the page world. Request host permissions only for explicitly supported sites or user-granted optional access. WXT configuration is the source of manifest permissions.

## Extensibility

Use interfaces for meaningful variability: `TextEditorAdapter`, `LanguageChecker`, `AiProvider`, and `SettingsStore`. Inject implementations in orchestration and tests. Avoid generic plugin registries or event buses until multiple real implementations require them.

## Phase 03 implementation

Reusable suggestion and replacement logic lives in `packages/core` and imports no browser APIs or UI framework. The extension edge contains the Hunspell/NSpell adapter, generic editor adapters, Chrome storage/site-permission adapter, and an unlisted WXT editor script. The extension requests an optional origin only from a user-triggered popup action, dynamically registers that origin for later navigations, and injects into the current tab. The script keeps page text in memory and uses a debounced snapshot/revision pipeline. The injected panel and contenteditable range markers are isolated in a closed Shadow DOM.

The initial adapter contract covers extraction, selection/cursor offsets, geometry, exact replacement, subscriptions, undo, and cleanup. Inputs/textareas use native range replacement; contenteditable uses DOM ranges to preserve surrounding markup. Rich-editor-specific APIs are not yet implemented.

## Phase 04 provider and AI flow

Writing operations and versioned prompts are platform independent in `packages/core/src/ai`. Provider contracts and the registry accept validated generation requests and expose model metadata/capabilities. `OpenRouterProvider` is the first adapter. The MV3 service worker validates extension/page senders and messages, reads credentials from trusted-only Chrome storage, applies request limits/caching/cancellation, and performs all cross-origin fetches. Content scripts receive only safe settings and normalized suggestions/rewrites; they never receive API keys.

Cloud text flow requires explicit settings consent, a selected model, an active enabled site, and OpenRouter host permission. Manual requests include only the user selected range or active editor; opted-in automatic checking sends the active cursor paragraph after its debounce/minimum threshold. Grammar suggestions are bound to exact unique source spans and current editor revisions. Rewrite results remain previews until an exact-range replacement is approved.
