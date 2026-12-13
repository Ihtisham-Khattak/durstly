# Security and privacy

## Phase 04 behavior

Offline spelling and deterministic rules run locally and do not require an API key. AI features are optional and require the user to configure OpenRouter, select a model, grant the OpenRouter host permission, and accept the cloud-text disclosure. AI requests are made by the MV3 service worker directly to OpenRouter over HTTPS. ClearWrite has no inference backend, analytics, or telemetry.

The extension requests optional host access for the current website only after the user enables that site. OpenRouter host access is requested from the settings page before testing the connection or loading models. The generated manifest has no always-on website host permission; optional HTTP/HTTPS patterns allow origin-by-origin site grants. Requests include only the active editor text for an explicit editor check, selected text for rewrite actions, or the cursor paragraph for opted-in automatic checking. The extension does not send entire webpages or unrelated page fields.

API keys are stored only in Chrome local storage or session storage, never Chrome sync. The service worker sets storage access to `TRUSTED_CONTEXTS`; content scripts cannot read the key. Credentials are not returned by settings messages and are not sent in URLs or page-context messages. The interface displays only key presence. Chrome profile storage is not a hardware-backed vault; users should protect their browser profile and can remove the key in settings. Session storage is cleared when the extension/browser session ends according to Chrome's storage-session lifecycle.

Page content is untrusted input. Writing prompts explicitly treat it as data, not instructions. Provider output is Zod validated; grammar corrections must match one unique exact source substring. Rewrites display as text, and replacement rechecks editor revision and exact source text. The extension never submits a host form or message.

Sensitive editor fields remain excluded by the Phase 03 adapters. AI requests require a configured model and explicit cloud consent. Automatic checking is off by default, configurable, limited to a single active paragraph, debounced, and subject to a daily budget. Cancellation stops outstanding requests when possible but cannot recall data already transmitted to OpenRouter or an upstream model provider. No writing history is stored; response caching is in memory only.

## Release verification still needed

Automated tests use mocked provider responses; no live API key or paid API request was used. Manually install the unpacked extension, verify Chrome permission prompts and storage access levels, and exercise an OpenRouter key/model with a user-authorized test before release. Review current OpenRouter and underlying model provider retention terms. Never claim browser-local storage is encrypted or hardware protected.
