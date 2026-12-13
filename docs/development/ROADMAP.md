# Development roadmap

## Phase 01 — Project foundation

Workspace, MV3 shell, architecture and product documents, tooling, dependency lock, and build verification.

## Phase 02 — UI/UX design and interface implementation (current)

Design tokens, popup, onboarding, settings, interface state previews, reusable components, accessible interaction patterns, and Shadow DOM surface foundation.

## Phase 03 — Local language foundation

Define shared domain contracts; implement dictionary-backed spelling, initial conservative punctuation rules, personal dictionary persistence, deterministic tests, and offline behavior.

## Phase 04 — Editor adapters and inline suggestions

Implement input/textarea adapter, debounced checks, accessible Shadow DOM suggestion UI, stale-range protection, accept/dismiss, undo, site exclusions, and keyboard support.

## Phase 05 — Settings and provider configuration

Implement typed settings and Chrome Storage adapter, OpenRouter configuration, model selection, credential handling/deletion, disclosure, cancellation, and provider contract tests.

## Phase 06 — Writing actions

Add selected-text transformations and tones, validated response format, diff preview, individual acceptance, fix-all review, and undo/redo.

## Phase 07 — Hardening and release readiness

Accessibility/performance/security reviews, supported-site compatibility, Chromium E2E, packaging, documentation, and open-source contribution workflow.

Future browser, desktop, multilingual, and additional-provider work follows after stable platform-neutral contracts exist. The roadmap is sequencing, not a claim those features are committed or implemented.
