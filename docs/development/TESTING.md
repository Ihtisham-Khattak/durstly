# Testing strategy

## Current setup

Vitest is configured for deterministic `tests/**/*.test.ts` unit tests. Playwright Test is installed for later Chromium end-to-end work. No product behavior tests exist yet because Phase 01 only creates a shell.

## Planned layers

- **Unit:** pure checking, prompt construction, validation, suggestion ranges, diff/replacement, exclusion matching.
- **Adapter/contract:** fake provider responses, storage adapters, abort/error behavior, editor mutation and stale ranges.
- **Integration:** core orchestration with in-memory ports and representative editor fixtures.
- **E2E:** load the built MV3 extension in Chromium; popup, options, editor suggestions, keyboard/accessibility flows, offline state, and no-network behavior.

Never use real API credentials in tests. Stub provider network requests and use fictional fixture text. Keep tests deterministic and avoid checks that require external services. Measure accessibility and performance separately from correctness tests.
