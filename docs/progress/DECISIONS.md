# Decision log

## 2026-12-13 — WXT and one implemented package

Use WXT for MV3 and place only the extension app in the initial workspace. Logical future modules are documented, not generated empty. This keeps the requested monorepo ready while avoiding premature package abstractions.

## 2026-12-13 — No content permissions in the shell

The initial UI shell needs only storage permission. Page host access will be introduced with editor integration and reviewed for least privilege.

## 2026-12-13 — Native Fetch and direct BYOK provider calls

Keep provider transport small and avoid SDK/backend cost. Future provider requests remain in extension context and user-triggered.

## 2026-12-13 — Conservative stable dependency lines

Use supported stable release lines with a committed lockfile. NSpell and diff-match-patch remain deferred until implementation.

## 2026-12-13 — Interactive UI previews are local-only

Phase 02 interfaces use React state and sample content, with explicit preview labels. API-key fields are not persisted or sent. This lets navigation and state design be reviewed without implying functional AI or editor integration.

## 2026-12-13 — Shared design primitives and Shadow DOM boundary

Put shared UI primitives and product surfaces in `apps/extension/components`. The injected floating surface uses a generic React Shadow DOM mount helper that receives its anchor and children; actual page integration remains outside this phase.

## 2026-12-13 — Explicit current-origin editor permission

Use `activeTab` and `scripting` with optional HTTP/HTTPS host access requested for the current origin only on a user-initiated enable action. Register the bundled unlisted editor script only for granted origins. This allows same-site navigation support without requesting broad permanent page access at install time.

## 2026-12-13 — Bundle the English dictionary at build time

`dictionary-en` exposes Node filesystem loading in its package entry point, so it is unsuitable as a browser runtime import. Copy its licensed Hunspell `.aff` and `.dic` files into ignored build inputs and bundle them as raw assets; include the dependency license in third-party notices.

## 2026-12-13 — Provider calls and secrets stay in the MV3 service worker

Keep OpenRouter credentials and cross-origin fetches in the trusted background context. Set Chrome local/session storage access to `TRUSTED_CONTEXTS`; page scripts request only typed AI operations and never receive credentials. Store keys in local storage by default with an explicit session-only alternative, and disclose that browser profile storage is not a hardware-backed vault.

## 2026-12-13 — Never silently route a free-only request to paid inference

Use live OpenRouter model pricing metadata and require a `:free` model ID plus zero prompt/completion prices at request time. If pricing/catalog data does not establish free status, block the request. No automatic paid model fallback is permitted.

## 2026-12-13 — Cloud checking is opt-in and paragraph bounded

Keep AI checks off by default. Require a disclosure acknowledgement, selected model, explicit OpenRouter host grant, and active site permission. Optional automatic checking sends only the active paragraph after a configurable debounce/minimum length and daily budget. Manual requests send only the active editor or selection required for the chosen operation.
