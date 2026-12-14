<p align="center">
  <img src="apps/extension/public/icons/128.png" alt="" width="96" height="96">
</p>

<h1 align="center">Durstly</h1>

<p align="center">
  <strong>Write clearly. Keep your words yours.</strong><br>
  A free, open-source writing assistant for Chrome that checks spelling and grammar on your own device,<br>
  with AI rewriting when, and only when, you ask for it.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/license-Apache--2.0-065f46" alt="License: Apache-2.0">
  <img src="https://img.shields.io/badge/Chrome-Manifest%20V3-065f46" alt="Chrome Manifest V3">
  <img src="https://img.shields.io/badge/version-0.9.0%20pre--release-b45309" alt="Version 0.9.0, pre-release">
  <img src="https://img.shields.io/badge/contributions-welcome-065f46" alt="Contributions welcome">
</p>

<p align="center">
  <img src="docs/screenshots/02-suggestions.png" alt="Durstly underlining mistakes in a note and listing a fix for each one" width="760">
</p>

<p align="center">
  <a href="#why-durstly-exists">Why</a> ·
  <a href="#who-it-is-for">Who it is for</a> ·
  <a href="#is-it-free">Is it free?</a> ·
  <a href="#see-it-in-action">Screenshots</a> ·
  <a href="#durstly-in-numbers">Numbers</a> ·
  <a href="#try-it">Try it</a> ·
  <a href="#lets-build-it-together">Contribute</a>
</p>

## Why Durstly exists

A writing assistant sees some of the most personal things you produce: emails, job applications, messages to your team, half-finished thoughts. Getting help with a typo should not require sending all of that to someone else's server.

Durstly is built around that idea:

- **Local first.** Spelling and everyday grammar rules run inside the extension. No account, no key and no network needed.
- **AI is your choice.** Connect your own [OpenRouter](https://openrouter.ai) key if you want rewrites. Text is sent when you press a button, or if you switch on automatic checking.
- **You approve every change.** Rewrites appear as a preview showing what changes, and nothing is replaced until you apply it.
- **One website at a time.** Durstly stays off a site until you enable it there.
- **Open to inspection.** Every line is here to read, question and improve.

## Who it is for

| If you are...                            | Durstly helps you...                                             |
| ---------------------------------------- | ---------------------------------------------------------------- |
| A **student**                            | Catch slips in essays and applications before someone else does  |
| A **professional**                       | Turn a rushed message into a clear, polite one                   |
| Writing in **English as a new language** | See what is wrong and why, then choose the fix                   |
| A **privacy-minded** writer              | Check your writing without it leaving your computer              |
| A **developer**                          | Study or extend a small Manifest V3 extension with a tested core |

Durstly currently checks **English** (US and UK) and needs **Chrome 120 or newer**.

## Is it free?

**Yes.** The extension is free and open source under [Apache-2.0](LICENSE). There is no subscription, no premium tier and no Durstly account.

| Feature                     | Cost to you                           | Needs an API key |
| --------------------------- | ------------------------------------- | ---------------- |
| Spelling and grammar checks | Free                                  | No               |
| Personal dictionary, themes | Free                                  | No               |
| AI rewriting, free models   | Free, within OpenRouter's limits      | Yes, your own    |
| AI rewriting, paid models   | OpenRouter bills you for what you use | Yes, your own    |

**Free models only** is switched on by default, so paid models are blocked before anything is sent. Free models can be slow, rate-limited or unavailable, and their providers may log requests or train on them.

## What you can do

- Underline spelling mistakes, common typos, repeated words, punctuation and capitalization slips
- Fix one issue or all of them, and undo
- **Check with AI**, fix grammar, rephrase or improve clarity
- Change tone: professional, formal, friendly or concise
- Simplify, shorten, expand, or give your own instruction
- Add words to your own dictionary, ignore words, or turn a rule off
- Drag the floating bubble out of the way, and use light or dark mode

It works in text boxes and rich editors, with extra care for Gmail and Slack: signatures, quoted mail and mentions are left alone. Passwords, card fields, read-only fields and a short list of banking and sign-in sites are never checked.

## See it in action

<table>
  <tr>
    <td width="50%">
      <img src="docs/screenshots/05-rewrite-preview.png" alt="A rewrite preview showing added and removed words, with Apply, Copy and Discard buttons">
      <p align="center"><b>Preview a rewrite before you accept it</b></p>
    </td>
    <td width="50%">
      <img src="docs/screenshots/07-chat-composer.png" alt="Suggestions and AI actions in a chat composer">
      <p align="center"><b>Fix a chat message without breaking mentions</b></p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="docs/screenshots/08-email-draft.png" alt="An email draft where only the new text is underlined">
      <p align="center"><b>Email: your text is checked, the quote is not</b></p>
    </td>
    <td width="50%">
      <img src="docs/screenshots/10-dark-panel.png" alt="The suggestion panel in dark mode">
      <p align="center"><b>Comfortable in dark mode</b></p>
    </td>
  </tr>
</table>

<table>
  <tr>
    <td width="33%" valign="top">
      <img src="docs/screenshots/11-popup.png" alt="The toolbar popup with switches for the assistant, this website and AI">
      <p align="center"><b>Control each website from the toolbar</b></p>
    </td>
    <td width="67%" valign="top">
      <img src="docs/screenshots/13-settings-ai.png" alt="AI provider settings with your own key, free models only and a daily request limit">
      <p align="center"><b>Your key, your model, your daily limit</b></p>
    </td>
  </tr>
</table>

<sub>Screenshots use demo pages with made-up text, and the AI replies are simulated.</sub>

## How your text travels

```mermaid
flowchart LR
    A["You type"] --> B["Local checks<br/>inside your browser"]
    B --> C["Underlines and fixes"]
    A -. "only if you use AI" .-> D["OpenRouter<br/>with your key"]
    D -.-> E["Model provider"]
    E -.-> F["Preview"]
    F --> G["You decide: apply or discard"]
```

Durstly has **no server, no analytics and no telemetry**. Your API key stays in this browser profile and is never synced. Browser storage is not an encrypted vault, so protect your profile. Read the full [privacy notes](docs/security/PRIVACY.md).

## Durstly in numbers

| Measure                         | Value                                    |
| ------------------------------- | ---------------------------------------- |
| Websites it can read at install | **0** (you grant them one by one)        |
| Servers run by Durstly          | **0**                                    |
| Automated tests                 | **145** (114 unit, 31 in a real browser) |
| Size of the built extension     | **1.7 MB**, mostly dictionaries          |

### Fast enough that you should not notice

Typing delay in a text box holding about 25,000 characters:

```mermaid
xychart-beta
    title "Keystroke to screen, in milliseconds (lower is better)"
    x-axis ["Typical, without", "Typical, with Durstly", "Slowest 5%, without", "Slowest 5%, with Durstly"]
    y-axis "milliseconds" 0 --> 25
    bar [6.9, 7.9, 15, 18.3]
```

Time to check text on your device:

```mermaid
xychart-beta
    title "Local analysis time, in milliseconds"
    x-axis ["First check, loads dictionary", "12,000 characters", "48,000 characters"]
    y-axis "milliseconds" 0 --> 500
    bar [467, 50, 74]
```

<sub>Median of four runs on an Intel Core i5-7200U laptop processor, December 2026. Your results will differ. Measure your own with `pnpm build && PERF=1 pnpm exec playwright test performance --workers=1`.</sub>

### What is inside the download

```mermaid
pie showData
    title Built extension, in KB
    "English dictionaries" : 1142
    "Interface" : 346
    "Background worker" : 135
    "In-page assistant" : 35
    "Icons, licenses and the rest" : 74
```

## Try it

Durstly is **not in the Chrome Web Store yet**, so you build it yourself. It takes a few commands. You need Node.js 20.19+ and pnpm 9.15+.

```sh
git clone https://github.com/Ihtisham-Khattak/durstly.git
cd durstly
pnpm install
pnpm build
```

Then in Chrome:

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and choose `apps/extension/.output/chrome-mv3`.
3. Open any page with a text box, click the Durstly icon and turn on **Enable on this website**.
4. Optional: in Settings, open **AI providers** and add your OpenRouter key.

| Shortcut      | Action                             |
| ------------- | ---------------------------------- |
| `Alt+Shift+W` | Open the writing assistant         |
| `Alt+Shift+G` | Fix grammar with AI                |
| `Alt+Shift+R` | Rephrase the selected text with AI |
| `Alt+Shift+O` | Turn Durstly on or off             |

## Honest limits

- This is a **pre-release**. Expect rough edges.
- Local grammar rules are deliberately cautious and will miss things.
- Gmail and Slack behaviour is tested on look-alike demo pages, and AI features are tested with simulated replies. Real sites and models may behave differently.
- The daily request limit counts requests. It is not a spending cap.

## Let's build it together

Found a mistake Durstly missed? Use an editor where it misbehaves? Have a better idea? **You are welcome here**, whether this is your first pull request or your hundredth.

Good places to start:

- **Writing rules:** catch more mistakes without adding false alarms
- **Website support:** test on real editors and report or fix what breaks
- **Languages:** explore support beyond English
- **AI providers:** add one behind the existing provider interface
- **Browsers:** help bring Durstly beyond Chrome
- **Design and accessibility:** make it easier for everyone to use
- **Docs:** make this page and the guides clearer

Read the [contributing guide](CONTRIBUTING.md) and [code of conduct](CODE_OF_CONDUCT.md). In short:

1. [Open an issue](https://github.com/Ihtisham-Khattak/durstly/issues) to report a bug or discuss an idea.
2. Fork the repository and create a branch.
3. Make your change and add tests for new logic.
4. Run the checks, then open a pull request.

```sh
pnpm dev                                  # develop with live reload
pnpm exec playwright install chromium     # once, for browser tests
pnpm verify                               # format, types, lint, tests, build
pnpm screenshots                          # retake the pictures on this page
```

Please use made-up text in tests and screenshots, and never commit API keys. Report security problems privately, as described in the [security policy](SECURITY.md).

### Find your way around

| Path             | What lives there                                           |
| ---------------- | ---------------------------------------------------------- |
| `apps/extension` | The Chrome extension: interface, editor support, providers |
| `packages/core`  | Writing logic with no browser or UI dependencies           |
| `tests`          | Unit, adapter and browser tests                            |
| `docs`           | Requirements, architecture, design, privacy and progress   |
| `AGENTS.md`      | Project standards for contributors and coding agents       |

## License

[Apache-2.0](LICENSE). Use it, learn from it, improve it.

Durstly is an independent project with its own branding. It is not affiliated with Grammarly.

<p align="center"><b>If Durstly is useful to you, a star helps others find it.</b></p>
