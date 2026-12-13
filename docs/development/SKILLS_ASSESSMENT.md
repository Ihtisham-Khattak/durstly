# Skills assessment

## Available skills inspected

The session skill catalog includes general skills for image generation, OpenAI documentation, skill authoring/installation/discovery, Jam issue workflows, plugin management, visualization, and pet management. The local user skills directory contains only `find-skills`; system skills include imagegen, openai-docs, skill-creator, and skill-installer. None of the available skills directly covers this project's core implementation areas.

## Selection and use

No specialized skill was needed for Phase 01. Use `find-skills` when an implementation task has a real capability gap and a focused skill could help; use `openai-docs` only if integrating OpenAI products. Apply project instructions in `AGENTS.md` for all code changes.

| Capability              | Project approach                        | Apply when                                      |
| ----------------------- | --------------------------------------- | ----------------------------------------------- |
| Software architecture   | `docs/architecture/*`, `AGENTS.md`      | Adding packages, boundaries, or adapters        |
| TypeScript              | strict shared TS config and code review | All implementation work                         |
| React/UI                | UI principles and accessible shell      | Popup/options/injected interfaces               |
| Browser extensions      | WXT docs and permission review          | Entrypoints, storage, content scripts, manifest |
| UX/accessibility        | `docs/design/UI_UX.md`                  | Every user-facing surface                       |
| API integration         | `docs/architecture/API_PROVIDERS.md`    | Provider implementation                         |
| Security/privacy        | `docs/security/PRIVACY.md`              | Permissions, secrets, text/network flows        |
| Automated testing       | `docs/development/TESTING.md`           | Each functional phase                           |
| Performance             | local non-blocking targets in PRD       | Editor checks and long text                     |
| Technical documentation | update docs alongside behavior          | Every architectural/product change              |
| Code review             | completion criteria in `AGENTS.md`      | Before feature completion/release               |

## Gaps

No purpose-built skills were found for browser extension architecture, accessibility, secure BYOK integration, spellchecking, or test strategy. Project docs establish the baseline. Additional skills are not necessary for this phase; reconsider only if repeated tasks show a concrete gap. Do not create duplicate skills for repository-specific rules.
