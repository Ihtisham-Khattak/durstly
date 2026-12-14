import { useEffect, useState } from "react";
import {
  LOCAL_RULES,
  type EnglishVariety,
  type Settings,
  type Theme,
  type Tone,
} from "@clearwrite/core";
import { disableOrigin, syncContentScripts } from "../../platform/site-access";
import { send } from "../state";
import { Button, Field, Select, TextInput, Toggle } from "../ui";
import { Section, linkStyle, muted, type PageProps } from "./shared";

export function OverviewPage({ state, change, goTo }: PageProps) {
  const { settings, ai, key } = state;
  const steps = [
    {
      done: settings.enabledOrigins.length > 0,
      title: "Enable a website",
      detail:
        "Open a page, click the ClearWrite toolbar button and turn on “Enable on this website”. Access is granted one site at a time.",
    },
    {
      done: key.present,
      title: "Optional: add your OpenRouter key",
      detail: "Needed only for AI checking and rewriting.",
      page: "providers" as const,
    },
    {
      done: Boolean(ai?.modelId && ai.cloudConsentAt),
      title: "Optional: choose a model and accept the disclosure",
      detail: "Nothing is sent to AI until you do.",
      page: "providers" as const,
    },
  ];
  return (
    <>
      <Section title="Writing assistant">
        <Toggle
          checked={settings.enabled}
          onChange={(enabled) => void change(() => ({ enabled }))}
          label="Enable ClearWrite"
          description="Pauses checking and AI on every website when off."
        />
      </Section>
      <Section
        title="Getting started"
        detail="Spelling and basic grammar checks run on your device with no account."
      >
        <ol className="space-y-3">
          {steps.map((step, index) => (
            <li key={step.title} className="flex gap-3">
              <span
                aria-hidden="true"
                className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-bold ${step.done ? "bg-emerald-700 text-white" : "bg-stone-200 dark:bg-stone-800"}`}
              >
                {step.done ? "✓" : index + 1}
              </span>
              <span>
                <span className="block text-sm font-medium">
                  {step.title}
                  <span className="sr-only">
                    {step.done ? " (done)" : " (not done)"}
                  </span>
                </span>
                <span className={`block ${muted}`}>{step.detail}</span>
                {step.page && !step.done && (
                  <button
                    type="button"
                    className={`text-xs ${linkStyle}`}
                    onClick={() => goTo(step.page)}
                  >
                    Open AI settings
                  </button>
                )}
              </span>
            </li>
          ))}
        </ol>
      </Section>
    </>
  );
}

export function WritingPage({ state, change, notify }: PageProps) {
  const { settings } = state;
  const [instruction, setInstruction] = useState(settings.customInstruction);
  const categories = [
    ["spelling", "Spelling"],
    ["grammar", "Grammar"],
    ["punctuation", "Punctuation"],
    ["style", "Style and clarity"],
  ] as const;
  return (
    <>
      <Section title="English">
        <Field
          label="Spelling"
          hint="Used by the local dictionary and requested from AI. English is the only supported language."
        >
          <Select
            value={settings.variety}
            onChange={(event) => {
              // Read now: the updater runs after React resets the control.
              const variety = event.target.value as EnglishVariety;
              void change(() => ({ variety }));
            }}
          >
            <option value="en-US">American English</option>
            <option value="en-GB">British English</option>
          </Select>
        </Field>
      </Section>
      <Section title="AI writing">
        <Field
          label="Default tone"
          hint="Runs from “My default tone” in the writing assistant."
        >
          <Select
            value={settings.defaultTone}
            onChange={(event) => {
              // Read now: the updater runs after React resets the control.
              const defaultTone = event.target.value as Tone;
              void change(() => ({ defaultTone }));
            }}
          >
            <option value="professional">Professional</option>
            <option value="formal">Formal</option>
            <option value="friendly">Friendly</option>
            <option value="concise">Concise</option>
            <option value="simplify">Simple English</option>
            <option value="clarity">Clarity</option>
          </Select>
        </Field>
        <Field
          label="My rewriting instruction"
          hint="Optional. Adds a “My instruction” button to the writing assistant."
        >
          <textarea
            className="w-full rounded-xl border border-stone-200 bg-white p-3 text-sm dark:border-stone-700 dark:bg-stone-950"
            rows={3}
            maxLength={1000}
            value={instruction}
            onChange={(event) => setInstruction(event.target.value)}
          />
        </Field>
        <Button
          variant="secondary"
          disabled={instruction.trim() === settings.customInstruction}
          onClick={() =>
            void change(() => ({
              customInstruction: instruction.trim(),
            })).then(() => notify("Instruction saved."))
          }
        >
          Save instruction
        </Button>
      </Section>
      <Section
        title="Suggestion types"
        detail="Turn off a type to hide its suggestions everywhere."
      >
        {categories.map(([id, label]) => (
          <Toggle
            key={id}
            label={label}
            checked={!settings.hiddenCategories.includes(id)}
            onChange={(on) =>
              void change((current) => ({
                hiddenCategories: on
                  ? current.hiddenCategories.filter((item) => item !== id)
                  : [...current.hiddenCategories, id],
              }))
            }
          />
        ))}
      </Section>
      <Section title="Local rules">
        {Object.entries(LOCAL_RULES).map(([id, label]) => (
          <Toggle
            key={id}
            label={label}
            checked={!settings.disabledRules.includes(id)}
            onChange={(on) =>
              void change((current) => ({
                disabledRules: on
                  ? current.disabledRules.filter((item) => item !== id)
                  : [...current.disabledRules, id],
              }))
            }
          />
        ))}
      </Section>
    </>
  );
}

function WordList({
  title,
  detail,
  list,
  props,
}: {
  title: string;
  detail: string;
  list: "personalDictionary" | "ignoredWords";
  props: PageProps;
}) {
  const [word, setWord] = useState("");
  const words = props.state.settings[list];
  return (
    <Section title={title} detail={detail}>
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          const value = word.trim();
          if (!value) return;
          void props.change((current) => ({
            [list]: [...new Set([...current[list], value])],
          }));
          setWord("");
        }}
      >
        <TextInput
          aria-label={`New word for ${title}`}
          maxLength={100}
          value={word}
          onChange={(event) => setWord(event.target.value)}
        />
        <Button type="submit">Add</Button>
      </form>
      {words.length === 0 && <p className={muted}>No words yet.</p>}
      <ul className="flex flex-wrap gap-2">
        {words.map((item) => (
          <li key={item}>
            <Button
              variant="secondary"
              aria-label={`Remove ${item}`}
              onClick={() =>
                void props.change((current) => ({
                  [list]: current[list].filter((entry) => entry !== item),
                }))
              }
            >
              {item} <span aria-hidden="true">×</span>
            </Button>
          </li>
        ))}
      </ul>
    </Section>
  );
}

export function DictionaryPage(props: PageProps) {
  return (
    <>
      <WordList
        title="Personal dictionary"
        detail="Words ClearWrite should treat as correct."
        list="personalDictionary"
        props={props}
      />
      <WordList
        title="Ignored words"
        detail="Words you chose to skip."
        list="ignoredWords"
        props={props}
      />
    </>
  );
}

export function WebsitesPage({ state, change }: PageProps) {
  const { settings } = state;
  const patch = (host: string, value: Settings["siteSettings"][string]) =>
    void change((current) => ({
      siteSettings: {
        ...current.siteSettings,
        [host]: { ...current.siteSettings[host], ...value },
      },
    }));
  return (
    <Section
      title="Enabled websites"
      detail="Add a site from the toolbar popup while you are on it. Banking, payment and password-manager sites on ClearWrite's short built-in list cannot be enabled."
    >
      {settings.enabledOrigins.length === 0 && (
        <p className={muted}>No websites are enabled.</p>
      )}
      <ul className="space-y-4">
        {settings.enabledOrigins.map((origin) => {
          const host = new URL(origin).hostname;
          const site = settings.siteSettings[host] ?? {};
          return (
            <li
              key={origin}
              className="space-y-3 rounded-xl border border-stone-200 p-3 dark:border-stone-700"
            >
              <div className="flex items-center justify-between gap-3">
                <strong className="truncate text-sm">{origin}</strong>
                <Button
                  variant="danger"
                  aria-label={`Remove ${origin}`}
                  onClick={() => void disableOrigin(origin)}
                >
                  Remove
                </Button>
              </div>
              <Toggle
                compact
                label={`Allow AI on ${host}`}
                checked={site.ai !== false}
                onChange={(ai) => patch(host, { ai })}
              />
              <Toggle
                compact
                label={`Allow automatic AI checks on ${host}`}
                checked={site.automatic !== false}
                onChange={(automatic) => patch(host, { automatic })}
              />
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

export function ShortcutsPage() {
  const [commands, setCommands] = useState<chrome.commands.Command[]>([]);
  useEffect(() => {
    void chrome.commands.getAll().then(setCommands);
  }, []);
  return (
    <Section
      title="Keyboard shortcuts"
      detail="Chrome manages these, so ClearWrite never listens to your typing for them. Change or add them on Chrome's shortcuts page."
    >
      <dl className="space-y-2">
        {commands
          .filter((command) => command.name !== "_execute_action")
          .map((command) => (
            <div key={command.name} className="flex justify-between gap-3">
              <dt className="text-sm">{command.description}</dt>
              <dd className="text-sm font-semibold">
                {command.shortcut || "Not set"}
              </dd>
            </div>
          ))}
      </dl>
      <Button
        variant="secondary"
        onClick={() =>
          void chrome.tabs.create({ url: "chrome://extensions/shortcuts" })
        }
      >
        Change shortcuts
      </Button>
      <p className={muted}>Escape closes the writing assistant.</p>
    </Section>
  );
}

export function AppearancePage({ state, change, notify }: PageProps) {
  return (
    <Section title="Appearance">
      <Field label="Theme">
        <Select
          value={state.settings.theme}
          onChange={(event) => {
            // Read now: the updater runs after React resets the control.
            const theme = event.target.value as Theme;
            void change(() => ({ theme }));
          }}
        >
          <option value="system">Match system</option>
          <option value="light">Light</option>
          <option value="dark">Dark</option>
        </Select>
      </Field>
      <p className={muted}>
        Drag the round bubble on a web page to move it. It stays where you leave
        it on every website.
      </p>
      <Button
        variant="secondary"
        disabled={state.settings.badgePosition === null}
        onClick={() =>
          void change(() => ({ badgePosition: null })).then(() =>
            notify("Bubble position reset."),
          )
        }
      >
        Reset bubble position
      </Button>
    </Section>
  );
}

export function PrivacyPage({ refresh, notify }: PageProps) {
  const [confirming, setConfirming] = useState(false);
  return (
    <>
      <Section title="What stays on your device">
        <ul className="list-disc space-y-2 pl-5 text-sm leading-6">
          <li>Spelling and local rules run inside the extension.</li>
          <li>ClearWrite has no server, analytics or telemetry.</li>
          <li>Your writing is not saved. A few AI replies stay in memory.</li>
          <li>
            Saved: your settings, word lists, website choices, a daily request
            count and, if you add one, your API key.
          </li>
        </ul>
      </Section>
      <Section title="What can leave your device">
        <p className="text-sm leading-6">
          Only with AI set up: the text of the field or selection you act on, or
          the paragraph you edited if automatic checking is on. It goes to
          OpenRouter and the model provider it picks.
        </p>
      </Section>
      <Section
        title="Delete everything"
        detail="Removes your key, settings, word lists and website list. Website permissions you granted are also released."
      >
        {confirming ? (
          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant="danger"
              onClick={() =>
                void (async () => {
                  const origins = (
                    await chrome.permissions.getAll()
                  ).origins?.filter((item) => item.startsWith("http"));
                  await send({ type: "data:clear" });
                  if (origins?.length)
                    await chrome.permissions
                      .remove({ origins })
                      .catch(() =>
                        notify(
                          "Data deleted. Remove site access from Chrome's extension page.",
                        ),
                      );
                  await syncContentScripts();
                  await refresh();
                  setConfirming(false);
                  notify("All ClearWrite data was deleted.");
                })()
              }
            >
              Yes, delete everything
            </Button>
            <Button variant="secondary" onClick={() => setConfirming(false)}>
              Keep my data
            </Button>
          </div>
        ) : (
          <Button variant="danger" onClick={() => setConfirming(true)}>
            Delete all data
          </Button>
        )}
      </Section>
    </>
  );
}

export function AboutPage() {
  return (
    <>
      <Section title="ClearWrite">
        <p className="text-sm">
          Version {chrome.runtime.getManifest().version}. Open source under the
          Apache-2.0 licence. Not affiliated with any other writing product.
        </p>
      </Section>
      <Section title="Troubleshooting">
        <dl className="space-y-3 text-sm leading-6">
          <dt className="font-semibold">No suggestions appear</dt>
          <dd>
            Enable the site in the toolbar popup, then click into the field.
            Password, payment, search and code fields are skipped on purpose.
          </dd>
          <dt className="font-semibold">AI actions fail</dt>
          <dd>
            Use “Test connection” on the AI providers page. Free models have
            rate limits and are sometimes unavailable; try another.
          </dd>
          <dt className="font-semibold">A change would not apply</dt>
          <dd>
            Some editors or formatted passages cannot be replaced safely. Use
            Copy and paste it yourself.
          </dd>
        </dl>
      </Section>
    </>
  );
}
