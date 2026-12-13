# AI provider architecture

## Phase 04 implementation

- `packages/core/src/ai/contracts.ts` defines Zod schemas for provider configuration, model metadata, generation requests/responses, provider capabilities, and normalized provider errors. `AiProvider` separates generic generation from writing tasks; `ProviderRegistry` resolves adapters.
- `packages/core/src/ai/writing.ts` owns versioned task prompts (`WRITING_PROMPT_VERSION`), all writing actions, and deterministic grammar-issue normalization. AI supplied offsets are not trusted: the adapter locates each exact `original` substring in the request snapshot, rejects missing or ambiguous matches and overlaps, then validates the suggestion with the existing schema.
- `apps/extension/providers/openrouter.ts` implements `OpenRouterProvider` with native `fetch`, model catalog discovery, API key validation, timeouts, cancellation, bounded retry on rate limits/transient upstream errors, free-only revalidation, capability-aware JSON output, and a prompt-only JSON fallback.
- `apps/extension/entrypoints/background.ts` is the only place that reads credentials and makes provider requests. Extension UI sends configuration messages; page content scripts send text/task messages without credentials. The background validates payload schemas and sender context.

OpenRouter uses `https://openrouter.ai/api/v1/models`, `/key`, and `/chat/completions`. Model catalog entries supply pricing, text input, structured-output, and streaming metadata. Current AI calls are non-streaming. If free-only is enabled, the selected model must still exist in the fetched catalog, have the `:free` suffix, and report zero prompt and completion pricing. Otherwise the call is blocked. There is no paid fallback. Catalog metadata is cached in memory for ten minutes; model availability/pricing can change between refreshes.

## User settings and privacy

The user can save a key in Chrome local storage or session storage. A connection test uses OpenRouter's key-info endpoint; model discovery is dynamic. Only the extension service worker reads the secret. It sets Chrome storage access to trusted extension contexts, excluding content scripts. The UI never reads the secret back; it shows only whether a key is present. Profile storage is not a hardware-backed vault.

AI actions require explicit cloud-text consent and a model. Manual checks, selected-text rewrites, and optional automatic checks transmit text directly to OpenRouter over HTTPS. Automatic checking is off by default and, when enabled, sends only the paragraph around the active cursor after the configured debounce and minimum length. A configurable daily request budget applies. Local spelling and rule checks remain independent. No provider key or writing payload is stored in logs or persisted as history; a small in-memory response cache is used for duplicate requests.

## Supported writing actions

Grammar analysis, grammar correction, rephrase, clarity, professional/formal/friendly/concise tone, simplification, shorten, expand, and custom instructions have centralized prompts. Rewrites are previews; applying them rechecks the editor revision and exact source range. Instructions inside page text are treated as untrusted content. Prompts tell the model to preserve names, figures, dates, claims, and commitments and not invent information.

## Future providers

The provider interface supports adding OpenAI, Google Gemini, Anthropic, Groq, Mistral, DeepSeek, and other hosted adapters without changing writing operations. Custom OpenAI-compatible endpoints need a separate endpoint and SSRF/credential review. Ollama, LM Studio, and self-hosted language services are future local adapters. None of these adapters are implemented in Phase 04.

## Operational limits

- No live OpenRouter call has been made; automated tests use mocked fetch responses.
- OpenRouter/model/provider retention terms vary. Users should review the selected model route and OpenRouter's current policy before sending sensitive text.
- Daily budgets count attempted provider requests; cached responses do not consume a new request budget entry. A request already transmitted cannot be recalled by cancellation.
- Structured output is requested only when model metadata advertises support. The fallback asks for JSON in the prompt and safely rejects malformed output.
- There is no streaming UI, usage/cost estimate per generated request, automatic paid fallback, or live API verification in this phase.
