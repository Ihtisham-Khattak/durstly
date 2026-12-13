# Technology stack

| Area               | Choice                                                            | Phase 01 rationale                                    |
| ------------------ | ----------------------------------------------------------------- | ----------------------------------------------------- |
| Workspace          | pnpm 9 workspaces                                                 | Lightweight shared dependency management              |
| Extension          | WXT 0.20 line, Chrome MV3                                         | Vite-based extension entrypoints and browser targets  |
| Language/UI        | TypeScript 5.9, React 19                                          | Strict type checking and mature UI ecosystem          |
| Styling/components | Tailwind CSS 3.4, Radix Popover                                   | Utility styling with accessible primitive             |
| Icons/state/schema | Lucide React, Zustand 5, Zod 4                                    | Small UI utilities and runtime validation             |
| Networking/storage | Native Fetch, Chrome Storage API                                  | No provider SDK or backend; adapters in future phases |
| Spelling/editing   | NSpell + compatible English Hunspell dictionary; diff-match-patch | Deferred until language/replacement implementation    |
| Tests/tooling      | Vitest 3, Playwright 1, ESLint 9, Prettier 3                      | Unit/browser foundations and consistent code          |

Versions are pinned to stable release lines in manifests, with the complete graph recorded in `pnpm-lock.yaml`. Dependency installation and builds passed. Registry metadata confirmed WXT's React module and ESLint 10 compatibility with typescript-eslint 8.75. NSpell and diff-match-patch are intentionally deferred because this phase does not implement their consumers. Tailwind uses the mature 3.4 line to keep integration simple with WXT/Vite.

No centralized backend, auth service, database, container runtime, cache, or paid service is introduced.
