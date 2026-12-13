# Phase 04 project status

## Provider architecture

- Added platform-independent provider/model/config/request/response schemas, capability metadata, normalized provider errors, an `AiProvider` contract, and provider registry in `packages/core/src/ai/contracts.ts`.
- Added versioned centralized writing prompts and writing operations for grammar analysis/fix, rephrasing, clarity, professional/formal/friendly/concise tone, simplification, shortening, expansion, and custom instructions.
- Added `OpenRouterProvider` using the official HTTPS API for model discovery, key validation, and chat completions. It maps invalid credentials, low credits, rate limits, model/capability errors, network failures, cancellation, timeouts, and malformed responses.
- Model capabilities guide JSON response format use. When a structured format is rejected, the provider retries with the prompt-only JSON instruction and validates the response. No streaming is used.

## BYOK configuration

- The settings UI accepts and masks OpenRouter keys, stores them in Chrome local storage or session storage, removes them, tests the connection, loads/searches current models, filters free/paid models, selects a model, and configures a daily request budget.
- Free-only mode is on by default and blocks requests unless the currently cached catalog entry has a `:free` id and zero prompt/completion prices. There is no silent paid fallback. Catalog cache lasts ten minutes; availability/pricing may change before expiry.
- OpenRouter host permission is requested from the user-triggered settings action before model discovery or connection testing. AI checking requires a selected model and explicit cloud-text consent.

## Security and privacy

- The MV3 background service worker is the only provider fetch/credential context. It validates message shapes and trusted extension/page senders, reads secrets from Chrome storage, and returns only model/status data or normalized writing results.
- Chrome local and session storage access is restricted to trusted extension contexts. Content scripts access safe settings through validated runtime messages and never receive API keys.
- Requests use HTTPS and send only active-editor text for a manual grammar action, selected text for a rewrite, or one cursor paragraph for explicitly enabled automatic checking. Automatic checking is off by default and has a configurable delay/minimum length. No writing history is persisted; responses are cached in memory and a daily request budget is enforced.
- Prompt text treats editor content as untrusted data and instructs the model to preserve names, numbers, dates, factual claims, and commitments. Model grammar offsets are ignored: exact unique substrings are found in the request snapshot and converted into Zod validated suggestions. Rewrites are previews and require exact revision/range validation before application.

## Testing and verification

- `pnpm test`: 17 tests pass, including mocked OpenRouter success, model metadata, bearer auth, free-only blocking, structured-output fallback, invalid key, rate limits, cancellation, timeout, malformed responses, prompt safeguards, exact/ambiguous source matching, local writing engine, and editor adapters.
- `pnpm typecheck`: passed.
- `pnpm lint`: passed.
- `pnpm format:check`: passed.
- `pnpm build`: passed; production output includes MV3 `background.js`, editor script, and extension UI.
- `pnpm build:dev`: passed.
- Generated manifest lists only `storage`, `activeTab`, and `scripting` as required. HTTP/HTTPS host patterns are optional; no always-on host access is declared.
- Live API verification: **not performed**. Tests use mocked responses. No user key was available or used, and no paid request was made.

## Known limitations

- OpenRouter model catalog is cached in memory for ten minutes; price and availability changes may occur before refresh. Free-only mode fails closed on unknown/missing metadata and checks again before provider generation.
- AI actions need network, a valid OpenRouter key, an available model, explicit disclosure consent, site permission, and provider host permission. Local spelling/rule checks remain available without these.
- Automatic checking is optional, paragraph-bounded, debounced, and budgeted, but it still sends the paragraph to OpenRouter and the routed model provider. Users must review both services' current privacy and retention terms. Cancellation cannot recall a transmitted request.
- Daily request budget is local to this browser profile and counts provider attempts; it is not an account-wide spending ceiling. It cannot guarantee currency cost because model/token pricing varies.
- The UI does not stream responses or estimate final request cost. Free models may be rate-limited, unavailable, or return lower-quality output. OpenRouter or upstream providers can change model catalog/capabilities.
- Generic rich-editor limitations from Phase 03 remain. No live Chrome permission/storage verification or live OpenRouter integration test has been performed.

## Readiness for Phase 05

The first-provider boundary and user-triggered BYOK writing path are implemented, while future providers remain unimplemented. Phase 05 can improve editor overlays/compatibility and live browser verification, add usage estimates and more robust operational telemetry that avoids text/secrets, and evaluate additional provider adapters without changing writing prompts or core suggestion safety.
