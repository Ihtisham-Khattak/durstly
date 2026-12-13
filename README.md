# ClearWrite

ClearWrite is an open-source, privacy-conscious writing assistant project. It starts as a Chrome Manifest V3 extension and is designed for optional Bring Your Own Key (BYOK) AI assistance through OpenRouter. It has original branding and is not affiliated with Grammarly.

## Current phase

Phase 01 establishes the project, documentation, architecture boundaries, and a small extension shell. It does not yet provide live grammar checking or AI rewriting. See [project status](docs/progress/PROJECT_STATUS.md) and the [roadmap](docs/development/ROADMAP.md).

## Requirements

- Node.js 20.19+ and pnpm 9.15+
- Chromium for loading and exercising the unpacked extension

## Development

```sh
pnpm install
pnpm dev
pnpm build
pnpm build:dev
pnpm typecheck
pnpm lint
pnpm test
pnpm test:e2e
```

`pnpm build` writes the unpacked Chrome extension under `apps/extension/.output/chrome-mv3`. In Chrome, open `chrome://extensions`, enable Developer mode, and select **Load unpacked** with that directory. WXT development output is for local development; use the production build for unpacked loading.

The extension shell does not request API credentials or access page content. Future provider keys must be configured by users in extension settings; do not add secrets to `.env` or source code.

## Project map

- `apps/extension`: WXT extension entrypoints and UI.
- `docs/`: requirements, architecture, design, security, delivery, and status.
- `tests/`: shared test fixtures and future integration/E2E tests.
- `AGENTS.md`: contributor and agent instructions.

## License

Apache-2.0. See [LICENSE](LICENSE).
