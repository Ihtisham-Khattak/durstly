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

## Movable bubble (2026-12-14)

- The user can drag the bubble, or move it with Shift+arrow keys. One position is
  shared by all websites and stored in settings as fractions of the window, so it
  stays on screen at any window size. Per-site positions were not built.
- Once moved, the panel opens beside the bubble instead of beside the text field.
  "Reset bubble position" (panel or Appearance settings) restores the default.
- Web pages may send `badge:move`; it only accepts two numbers from 0 to 1 and
  is allowed only on enabled sites. Private windows save it too, since it holds no
  page data.
- The bubble still appears only while a supported text field is in use.

## Faster AI (2026-12-14)

- Rewrites are streamed into the panel. Grammar checks are not: their answer is
  JSON that is only usable once complete. A stream without a finish reason is
  discarded, so partial text is never applied.
- Requests ask for the lowest reasoning effort a model advertises (`low` for the
  free router). This trades some depth for speed. If a model rejects a tuning
  field, the request is retried once without any of them.
- `provider.sort: "latency"` is sent for free models only. On paid models it
  could choose a more expensive host than OpenRouter's default routing.
- The model list is kept in session storage for one hour, so a service worker
  restart no longer downloads it again. "Refresh models" always downloads.
- The panel shows which model answered and the time taken. "Test speed" sends a
  fixed sample sentence and counts against the daily limit.
- Not measured against the live service: the real speed gain is unverified.

## Rename to Durstly (2026-12-14)

- The product, packages, icon and docs use the name Durstly.
- Storage keys (`clearwrite.*`) and the content script ID `clearwrite-editor`
  keep the old name. Renaming them would orphan saved settings and API keys in
  existing installs unless a migration moved them.
