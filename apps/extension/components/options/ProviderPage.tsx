import { useState } from "react";
import { describeAnswer } from "../../platform/answer";
import type { AnswerMeta } from "../../platform/messages";
import type { ModelMetadata, ProviderConfig } from "@clearwrite/core";
import { errorText, send } from "../state";
import { Button, Field, Select, Status, TextInput, Toggle } from "../ui";
import { Section, linkStyle, muted, type PageProps } from "./shared";

const DEFAULT_CONFIG: ProviderConfig = {
  provider: "openrouter",
  modelId: "",
  freeOnly: true,
  automaticChecking: false,
  timeoutMs: 45_000,
  dailyRequestBudget: 30,
  autoCheckDebounceMs: 2_000,
  minimumParagraphLength: 100,
};
const RECOMMENDED = "openrouter/free";

/** Must run inside a click handler, or Chrome will not prompt. */
async function allowOpenRouter(): Promise<void> {
  if (
    !(await chrome.permissions.request({
      origins: ["https://openrouter.ai/*"],
    }))
  )
    throw new Error("OpenRouter network access was not granted.");
}

const price = (perToken: string) =>
  `$${(Number(perToken) * 1_000_000).toFixed(2)}/M`;
const describe = (model: ModelMetadata) =>
  model.free
    ? "free"
    : Number(model.promptPrice) < 0
      ? "variable price"
      : `${price(model.promptPrice)} in, ${price(model.completionPrice)} out`;

export function ProviderPage({ state, refresh, notify }: PageProps) {
  const config = state.ai ?? DEFAULT_CONFIG;
  const [key, setKey] = useState("");
  const [show, setShow] = useState(false);
  const [sessionOnly, setSessionOnly] = useState(state.key.sessionOnly);
  const [models, setModels] = useState<ModelMetadata[]>([]);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "free" | "paid">("all");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [connection, setConnection] = useState("");
  const [speed, setSpeed] = useState("");

  const save = async (patch: Partial<ProviderConfig>) => {
    await send({
      type: "provider:configure",
      config: { ...config, ...patch },
    });
    await refresh();
  };
  const attempt = async (work: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  };
  const loadModels = async () => {
    const list = await send<ModelMetadata[]>({ type: "provider:models" });
    const usable = list.filter((model) => model.capabilities.textInput);
    setModels(usable);
    if (!config.modelId && usable.some((model) => model.id === RECOMMENDED))
      await save({ modelId: RECOMMENDED });
  };
  const connect = () =>
    attempt(async () => {
      await allowOpenRouter();
      setConnection("");
      if (key.trim()) {
        await send({
          type: "provider:save-key",
          key: key.trim(),
          sessionOnly,
        });
        setKey("");
        setShow(false);
        await refresh();
      }
      const account = await send<{ remainingCredits?: number }>({
        type: "provider:test",
      });
      setConnection(
        account.remainingCredits === undefined
          ? "Connected"
          : `Connected · $${account.remainingCredits.toFixed(2)} key limit left`,
      );
      await loadModels();
    });

  const shown = models.filter(
    (model) =>
      `${model.id} ${model.name}`
        .toLowerCase()
        .includes(search.trim().toLowerCase()) &&
      (!config.freeOnly || model.free) &&
      (filter === "all" || (filter === "free") === model.free),
  );
  const selected = models.find((model) => model.id === config.modelId);
  const consent = Boolean(config.cloudConsentAt);
  const canAutomate = consent && state.key.present && Boolean(config.modelId);

  return (
    <>
      <Section
        title="OpenRouter"
        detail="The only AI provider supported today. You use your own account and key, and requests go straight from your browser to OpenRouter."
      >
        <div className="flex items-center justify-between">
          <span className={muted}>
            {state.key.present
              ? `Saved key ${state.key.hint} · ${state.key.sessionOnly ? "this browser session only" : "stored on this device"}`
              : "No key saved."}
          </span>
          <Status
            tone={
              connection ? "success" : state.key.present ? "info" : "neutral"
            }
            dot
          >
            {connection || (state.key.present ? "Not tested" : "Not set up")}
          </Status>
        </div>
        <Field
          label={state.key.present ? "Replace API key" : "API key"}
          hint="Kept in this browser profile and never synced. Browser storage is not an encrypted vault: anyone with access to your profile can read it."
        >
          <div className="flex gap-2">
            <TextInput
              type={show ? "text" : "password"}
              autoComplete="off"
              spellCheck={false}
              placeholder="sk-or-…"
              value={key}
              onChange={(event) => setKey(event.target.value)}
            />
            <Button
              variant="secondary"
              aria-pressed={show}
              onClick={() => setShow(!show)}
            >
              {show ? "Hide" : "Show"}
            </Button>
          </div>
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={sessionOnly}
            onChange={(event) => setSessionOnly(event.target.checked)}
          />
          Keep a new key for this browser session only
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <Button
            onClick={() => void connect()}
            disabled={busy || (!state.key.present && key.trim().length < 10)}
          >
            {busy
              ? "Working…"
              : key.trim()
                ? "Save and test"
                : "Test connection"}
          </Button>
          {state.key.present && (
            <Button
              variant="danger"
              disabled={busy}
              onClick={() =>
                void attempt(async () => {
                  await send({ type: "provider:remove-key" });
                  setModels([]);
                  setConnection("");
                  await refresh();
                  notify("API key removed.");
                })
              }
            >
              Remove key
            </Button>
          )}
          <a
            className={`text-xs ${linkStyle}`}
            href="https://openrouter.ai/keys"
            target="_blank"
            rel="noreferrer"
          >
            Get a key
          </a>
        </div>
        {error && (
          <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">
            {error}
          </p>
        )}
      </Section>

      <Section
        title="Model"
        detail="Loaded from OpenRouter's current catalogue. Prices are per million tokens and can change."
      >
        <Toggle
          checked={config.freeOnly}
          onChange={(freeOnly) => void save({ freeOnly })}
          label="Free models only"
          description="Paid and unpriced models are blocked before anything is sent. ClearWrite never switches to a paid model for you."
        />
        <p className="text-sm">
          Selected:{" "}
          <strong>{selected?.name ?? (config.modelId || "none")}</strong>
          {selected && ` (${describe(selected)})`}
        </p>
        {config.freeOnly && selected && !selected.free && (
          <p
            role="alert"
            className="text-xs text-amber-800 dark:text-amber-300"
          >
            This model is paid, so free-only mode will block it.
          </p>
        )}
        <Button
          variant="secondary"
          disabled={busy || !state.key.present}
          onClick={() =>
            void attempt(async () => {
              await allowOpenRouter();
              await loadModels();
            })
          }
        >
          {models.length ? "Refresh models" : "Load models"}
        </Button>
        <div className="space-y-2">
          <Button
            variant="secondary"
            disabled={busy || !state.key.present || !config.modelId}
            onClick={() =>
              void attempt(async () => {
                await allowOpenRouter();
                setSpeed("Timing the model…");
                try {
                  setSpeed(
                    describeAnswer(
                      await send<AnswerMeta>({ type: "provider:speed-test" }),
                    ),
                  );
                } catch (reason) {
                  setSpeed("");
                  throw reason;
                }
              })
            }
          >
            Test speed
          </Button>
          <p className={muted} role="status">
            {speed ||
              "Sends one short sample sentence, never your text. It counts as one request."}
          </p>
        </div>
        {models.length > 0 && (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Search">
                <TextInput
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </Field>
              <Field label="Price">
                <Select
                  value={config.freeOnly ? "free" : filter}
                  disabled={config.freeOnly}
                  onChange={(event) =>
                    setFilter(event.target.value as typeof filter)
                  }
                >
                  <option value="all">All prices</option>
                  <option value="free">Free models</option>
                  <option value="paid">Paid models</option>
                </Select>
              </Field>
            </div>
            <Field label={`Choose a model (${shown.length})`}>
              <Select
                value={selected && shown.includes(selected) ? selected.id : ""}
                onChange={(event) => void save({ modelId: event.target.value })}
              >
                <option value="">Choose a model</option>
                {shown.map((model) => (
                  <option key={model.id} value={model.id}>
                    {model.name} · {describe(model)}
                  </option>
                ))}
              </Select>
            </Field>
          </>
        )}
      </Section>

      <Section title="Privacy and usage">
        <label className="flex gap-2 rounded-xl bg-amber-50 p-3 text-sm leading-6 text-amber-950 dark:bg-amber-950/30 dark:text-amber-100">
          <input
            type="checkbox"
            checked={consent}
            onChange={(event) => {
              if (event.target.checked)
                return void save({ cloudConsentAt: Date.now() });
              const rest = { ...config };
              delete rest.cloudConsentAt;
              void send({
                type: "provider:configure",
                config: { ...rest, automaticChecking: false },
              }).then(refresh);
            }}
          />
          <span>
            I understand that text I submit for AI help is sent to OpenRouter
            and the model provider it routes to, under their data policies. Free
            models may log or train on requests.
          </span>
        </label>
        <Toggle
          checked={config.automaticChecking}
          disabled={!canAutomate}
          onChange={(automaticChecking) => void save({ automaticChecking })}
          label="Automatic AI checking"
          description={
            canAutomate
              ? "After you pause typing, sends the paragraph you edited on enabled sites. Off by default."
              : "Needs a saved key, a model and the acknowledgement above."
          }
        />
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Pause before checking">
            <Select
              value={config.autoCheckDebounceMs}
              onChange={(event) =>
                void save({ autoCheckDebounceMs: Number(event.target.value) })
              }
            >
              <option value={1500}>1.5 seconds</option>
              <option value={2000}>2 seconds</option>
              <option value={3000}>3 seconds</option>
              <option value={5000}>5 seconds</option>
            </Select>
          </Field>
          <Field label="Shortest paragraph">
            <Select
              value={config.minimumParagraphLength}
              onChange={(event) =>
                void save({
                  minimumParagraphLength: Number(event.target.value),
                })
              }
            >
              <option value={60}>60 characters</option>
              <option value={100}>100 characters</option>
              <option value={160}>160 characters</option>
              <option value={250}>250 characters</option>
            </Select>
          </Field>
          <Field label="Daily request limit">
            <Select
              value={config.dailyRequestBudget}
              onChange={(event) =>
                void save({ dailyRequestBudget: Number(event.target.value) })
              }
            >
              <option value={10}>10</option>
              <option value={30}>30</option>
              <option value={100}>100</option>
              <option value={500}>500</option>
            </Select>
          </Field>
        </div>
        <p className={muted}>
          The limit counts requests from this browser profile. It is not a
          spending cap.
        </p>
      </Section>
    </>
  );
}
