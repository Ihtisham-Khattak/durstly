# ClearWrite design system and UI/UX

## Principles

- **Quiet help:** compact controls stay near the writing task and do not demand attention.
- **User remains the editor:** suggestions can be reviewed, dismissed, or undone; rewrites are previews until explicitly accepted.
- **Private by default:** local checks are the baseline; AI and site access are opt-in, contextual actions.
- **Clear system status:** use concise labels, icons, and text alongside color for ready, offline, error, loading, and disabled states.
- **Original identity:** ClearWrite uses a lowercase wordmark, a simple original “c” mark, warm paper surfaces, and evergreen accents. It does not reuse competitor branding, assets, or layout.

## Design tokens

The visual implementation uses Tailwind utilities with semantic CSS custom properties in `apps/extension/components/styles.css` for surfaces, text, borders, brand, and status colors. Utility palettes are used consistently for component states.

| Token       | Light     | Dark      | Use                         |
| ----------- | --------- | --------- | --------------------------- |
| Canvas      | `#faf9f6` | `#0c0a09` | App background              |
| Surface     | `#ffffff` | `#1c1917` | Cards and controls          |
| Ink         | `#1c1917` | `#f5f5f4` | Primary text                |
| Muted       | `#78716c` | `#a8a29e` | Secondary text              |
| Border      | `#e7e5e4` | `#292524` | Dividers and outlines       |
| Brand       | `#047857` | `#34d399` | Primary action and focus    |
| Success     | `#15803d` | `#4ade80` | Positive state              |
| Warning     | `#b45309` | `#fbbf24` | Caution/offline model state |
| Error       | `#be123c` | `#fb7185` | Detected issue or failure   |
| Information | `#0369a1` | `#38bdf8` | Neutral status              |

Text/error meaning is not conveyed by color alone. Rose and amber issue markings are paired with category labels and explanations.

## Typography

Use the system stack `Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`. Inter is an optional installed system font; fallback is local. No remote font requests or bundled font licensing burden. Use tight tracking for display headings, medium/semibold labels, and 12–15px body sizes suited to compact extension surfaces.

## Spacing, shape, elevation, and icons

Use a 4px base spacing rhythm, with common gaps of 8, 12, 16, 20, 24, and 32px. Cards use 16px corners; controls use 10–12px; status pills use full rounding. Prefer a subtle border and very low elevation; use a stronger shadow only for a floating surface/dialog. Lucide icons are decorative when adjacent text is present and labeled when icon-only. Do not use emoji as interface icons.

## Component inventory

Reusable primitives live in `apps/extension/components/ui.tsx`:

- `Button`: primary, secondary, ghost, and danger variants with focus and disabled styles.
- `Toggle`: semantic `switch` with visible state and accessible label.
- `Status`: compact state badge with optional dot and text.
- `Card`, `SectionTitle`, `Field`, `TextInput`, `Select`, `CheckItem`.
- `Tooltip`, native `Dialog`, `Skeleton`, and `EmptyState` foundations.

Product surfaces in `PopupApp.tsx`, `OptionsApp.tsx`, and `PreviewWorkbench.tsx` compose these primitives. Common interface patterns also include tabs/segmented controls, setup stepper, suggestion cards, toast/live status messages, diff preview, and empty/error/loading states.

## Interfaces

### Extension popup

The popup shows the original identity, global enable switch, a sample website switch and permission disclaimer, local-check status, AI connection/model status, optional BYOK setup callout, offline preview state, and settings/help links. Current site context and switches are explicitly mock data; Phase 02 does not access tabs or host pages.

### Onboarding

A four-step setup guide covers welcome/features, privacy disclosure, optional OpenRouter key/model/free preference, and website access. Key input is in-memory demo state only. No value is sent, stored, or logged; provider/model availability is clearly marked illustrative. The offline-only path remains available. Site access does not trigger a browser prompt in this prototype.

### Settings dashboard

The dashboard offers overview and navigation to General, AI providers/key/model, Writing style, Language, Personal dictionary, Websites/exclusions, Keyboard shortcuts, Appearance, Privacy & security, and About/help. Interactive controls update local React state only and do not persist.

### Inline writing indicator and suggestion card

Preview states include no issues, multiple issues, checking, offline, AI error, and disabled. The suggestion card displays category, original/replacement, explanation, accept, dismiss, ignore-rule, and dictionary actions. These actions update sample UI state only.

### Selected-text toolbar and rewrite preview

Quick actions cover grammar, rephrase, clarity, professional/friendly/formal tones, simplify, shorten, expand, and custom instructions. Rewrite preview displays original and marked-up mock result plus replace/copy/regenerate/cancel and loading/failure/success states. No model call occurs and “replace” does not mutate an editor.

### Writing assistant panel

Shows counts and categories, individual review, fix-all and dismiss-all mock actions, and an empty “all clear” state. A sample document includes word count and readability context.

## Interaction patterns

- Use buttons for actions, links for navigation, selects for finite choices, and switches only for on/off settings.
- All controls have a visible focus ring; keyboard Tab order follows visual order. Escape closes the isolated surface and focus returns to its trigger.
- Prefer inline validation and descriptive errors; keep API/provider statuses next to their controls.
- Confirmation/dialog surfaces use native `<dialog>` semantics and Escape behavior.
- Toasts use `role="status"`; actionable failures use `role="alert"`.
- Bulk actions are visible and review-oriented. Mock actions always say when no real edit or network call occurred.

## Browser integration and isolation

`ShadowSurface.tsx` is a reusable React mount helper that creates one fixed-position host under the document root and renders in an open Shadow DOM. It injects the built design stylesheet, so host selectors do not style extension controls and extension style rules do not touch host elements. Placement clamps horizontally and vertically, chooses above/below based on available viewport space, and repositions on scroll, resize, anchor resize, and surface resize. Outside click and Escape close it; focus returns to the trigger. A visual preview exercises this boundary. Actual editor adapters, insertion lifecycle, page permission handling, focus arbitration with real editors, and host compatibility remain future implementation work.

## Responsive behavior

- Popup is a fixed 380px-wide extension surface with compact status cards.
- Settings uses a 248px sidebar at large widths. Below the desktop breakpoint, a native section selector replaces the sidebar.
- Workbench shifts from stacked document/assistant cards to a two-column layout on wide viewports. Controls wrap and retain full-width touch targets on narrow viewports.
- The app has a minimum width appropriate for popup; settings remains usable down to a 360px viewport. Confirm 200% zoom without horizontal page overflow before release.

## Theme and motion

Theme choices are Light, Dark, and System. Settings preview applies a `dark` root class; System follows `prefers-color-scheme`. Status colors maintain light/dark variants. CSS honors `prefers-reduced-motion`; spinners stop animating under reduced motion. Avoid decorative motion and preserve state changes without animation.

## Accessibility target and checks

Target WCAG 2.2 AA. Use semantic landmarks/headings, accessible labels, keyboard-operable controls, visible focus, sufficient contrast, non-color status cues, live status updates, and reduced-motion support. Automated browser accessibility snapshot and keyboard checks are used where available; manual assistive-technology testing and formal contrast audit remain release tasks.

## State specification

| Surface           | Covered preview states                                                                          |
| ----------------- | ----------------------------------------------------------------------------------------------- |
| Popup             | Enabled/paused, website enabled/paused, local ready, AI unconfigured, online/offline preview    |
| Onboarding        | Welcome, privacy, optional key/model entry, free-model choice, offline-only, site access choice |
| Provider settings | Not connected, demo connected, invalid key, rate limit, offline, key clear; all simulated       |
| Indicator         | Clear, suggestions, checking, offline, provider error, disabled                                 |
| Suggestion        | Pending, accepted, dismissed/undo, ignore, dictionary action                                    |
| Rewrite           | Ready, loading, provider-failure example, accepted/copy confirmation, cancel/regenerate         |
| Assistant panel   | Multiple suggestions, dismiss all, empty/all clear                                              |

All state behavior is deterministic mock UI; no production service is represented as connected.
