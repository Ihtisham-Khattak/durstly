# Project instructions

## Standards

- Use TypeScript with strictness inherited from `tsconfig.base.json`; avoid `any` and validate untrusted data with Zod.
- Prefer small, typed modules, explicit names, accessible semantic UI, and Prettier formatting.
- Keep user-facing copy original and avoid implying affiliation with Grammarly.
- Keep the root package a pnpm workspace. Put extension code in `apps/extension`; add packages only when reusable implementation exists.

## Architecture boundaries

- Presentation may depend on core interfaces, but reusable business logic must not import Chrome APIs or UI frameworks.
- Isolate browser APIs behind adapters. Use dependency injection at genuine platform/provider boundaries.
- Provider implementations conform to a provider interface; prompts, suggestions, editor integrations, storage, and core orchestration remain separate responsibilities.
- Injected page UI must be isolated in Shadow DOM and must not leak styles into host pages.

## Security and privacy

- Never commit, log, or hardcode API credentials. Store BYOK secrets only in extension-controlled storage, disclose storage behavior, and keep keys out of page contexts.
- Request the minimum browser permissions. Do not send page text anywhere without a user-triggered feature and clear disclosure.
- Treat webpage content and provider responses as untrusted. Avoid remote scripts and unsafe HTML rendering.
- Preserve website exclusions and offline local checking as user-controlled behavior.

## Testing

- Add unit coverage for deterministic business logic and adapter contract tests when those modules are implemented.
- Keep integration and browser E2E tests separate. Use fixtures without personal data or real credentials.
- Before completion, run relevant tests, typecheck, lint, formatting check, and development/production builds; report commands and outcomes.

## Documentation

- Update architecture, privacy, requirements, roadmap, and status docs when decisions or scope change.
- Mark deferred work explicitly; do not document planned functionality as implemented.
- Record material tradeoffs in `docs/progress/DECISIONS.md`.

## Completion criteria

- Deliver only the requested phase, with no credentials, no unnecessary infrastructure, and no unexplained permissions.
- Ensure the unpacked Chrome build has a generated MV3 manifest and report verification results and known limitations in project status.
