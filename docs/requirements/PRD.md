# Product requirements

## Vision and users

ClearWrite helps people write with confidence while keeping control of their text and AI costs. It is a free, open-source Chrome extension first, with architecture that can later support other browsers and desktop shells. Users include students, professionals, multilingual writers, and people who need clearer text. ClearWrite is an independent project and uses original branding.

## Product principles

1. Useful local checks without an account or network connection.
2. The user chooses whether text leaves the device and supplies any AI key.
3. Suggestions are reviewable and reversible; never silently rewrite whole documents.
4. Accessible controls and clear status; browser permissions stay minimal.

## MVP scope

- Detect common spelling errors and typos locally with an English Hunspell-compatible dictionary.
- Check an initial, documented subset of grammar and punctuation locally; explain limits and avoid presenting heuristics as comprehensive grammar intelligence.
- Highlight candidate issues inline in supported editable fields, with a nearby accessible suggestion surface.
- Show individual correction choices and allow accepting or dismissing a suggestion.
- Provide a user-invoked “fix all” action with preview/undo safeguards.
- Rewrite selected text using OpenRouter and user-owned keys. Initial tones: professional, friendly, formal, concise. Actions: simplify, expand, shorten.
- Support undo/redo for ClearWrite-applied edits where editor APIs allow it.
- Maintain a personal dictionary, per-site exclusions, and configurable keyboard shortcuts.
- Keep local spelling/grammar checks available offline; AI features unavailable offline with clear status.
- Store settings and keys locally using Chrome Storage, with clear export/delete behavior and no telemetry by default.

## Future scope

- Additional AI providers through an adapter interface and user-entered configuration.
- More browsers and desktop hosts via platform adapters.
- Multilingual dictionaries, grammar packs, and locale-aware prompts.
- Rich editors, contenteditable support, and broader editor compatibility.
- More advanced writing goals, team features only if privacy model permits, and optional local model support.

## Functional requirements

- FR-01: Local text checks must not require provider credentials or network access.
- FR-02: Inline markers have accessible names and keyboard-operable suggestion controls.
- FR-03: Each suggestion includes the affected text, proposed replacement, and action to apply or dismiss.
- FR-04: Applying an edit changes only the selected range and offers undo when technically possible.
- FR-05: “Fix all” presents a reviewable batch and handles overlapping or stale ranges safely.
- FR-06: Selection rewriting sends only the explicitly selected text after user invocation, plus the minimum prompt context required.
- FR-07: Provider base URL, model, and credential are validated; credentials never enter page scripts or logs.
- FR-08: Free and paid model availability is provider-catalog/configuration dependent, not guaranteed by ClearWrite.
- FR-09: Users can exclude individual sites and manage personal words and shortcuts.
- FR-10: Settings persist across restarts and support reset.

## Non-functional requirements

- Privacy: no account, centralized backend, analytics, or cloud sync in MVP. Requests go directly from the extension to the chosen provider.
- Security: least privilege, extension-origin key storage, strict input/output validation, no remote executable code, safe rendering.
- Accessibility: WCAG 2.2 AA target, keyboard access, visible focus, screen-reader status announcements, reduced-motion support.
- Performance: local checking should not block typing; debounce and bound work on long text. Targets will be measured and tuned in implementation.
- Compatibility: Chrome MV3 MVP; future browser support must be verified against each platform's APIs.
- Maintainability: core logic platform-agnostic, adapters own browser/editor/provider details.

## Out of scope for MVP

Central backend, authentication, cloud database, paid infrastructure, automatic document submission, unreviewed bulk rewriting, and a promise of perfect grammar detection.

## Success measures

Usability sessions can identify and apply/dismiss a suggestion by keyboard; extension builds load in Chromium; deterministic local checks work offline; selected text is only sent after an explicit action; users can remove saved settings and credentials. Quantitative targets will be set after baseline instrumentation is designed without compromising privacy.
