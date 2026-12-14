# Contributing to Durstly

Thank you for helping. Bug reports, ideas, documentation and code are all welcome, including first pull requests.

By taking part you agree to follow the [code of conduct](CODE_OF_CONDUCT.md).

## Before you start

- **Small fix?** Open a pull request directly.
- **New feature or large change?** [Open an issue](https://github.com/Ihtisham-Khattak/durstly/issues) first, so we agree on the approach before you spend time on it.
- **Security problem?** Do not open an issue. Follow the [security policy](SECURITY.md).

## Set up

You need Node.js 20.19+ and pnpm 9.15+.

1. Fork the repository on GitHub, then clone your fork.
2. Install and prepare:

```sh
pnpm install
pnpm exec playwright install chromium   # once, for browser tests
pnpm dev                                # develop with live reload
```

To try your change in your own Chrome, run `pnpm build` and load `apps/extension/.output/chrome-mv3` from `chrome://extensions` with **Developer mode** on.

## Make your change

1. Create a branch from `main`.
2. Keep the change focused on one thing.
3. Add tests for new logic.
4. Update the docs if behaviour or scope changes, and record significant tradeoffs in [DECISIONS.md](docs/progress/DECISIONS.md).

[AGENTS.md](AGENTS.md) holds the full project standards. The ones that matter most:

- TypeScript in strict mode. Avoid `any`, and validate untrusted data with Zod.
- Code in `packages/core` must not import Chrome APIs or UI frameworks.
- Interface added to web pages stays inside a Shadow DOM and must be accessible.
- Ask for no new browser permission without explaining why it is needed.
- Never send page text anywhere without an action by the user and clear disclosure.
- Never commit API keys. Use made-up text in tests and screenshots.

## Check your work

```sh
pnpm format   # fix formatting
pnpm verify   # format check, types, lint, unit tests, build, browser tests
```

The same checks run on every pull request.

## Open a pull request

Push your branch to your fork and open a pull request against `main`. Say what changed, why, and how you tested it. Add a screenshot for visible changes.

A maintainer will review it and may ask for changes. That is a normal part of the process.

## License

Contributions are licensed under [Apache-2.0](LICENSE), the same as the project. Only submit work you have the right to share.
