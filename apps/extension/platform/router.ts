import {
  ProviderConfigSchema,
  ProviderError,
  containsPaymentNumber,
  shouldCheckSite,
  type AiProvider,
  type ProviderConfig,
  type Settings,
  type Suggestion,
} from "@clearwrite/core";
import {
  RequestSchema,
  type BackgroundEvent,
  type ExtensionState,
  type PageState,
  type Reply,
  type Request,
} from "./messages";
import {
  KEYS,
  readSettings,
  updateSettings,
  type KeyValueStore,
} from "./storage";
import type { WritingService } from "./writing-service";

export const OPENROUTER_ORIGIN = "https://openrouter.ai/*";

export interface Sender {
  id?: string | undefined;
  url?: string | undefined;
  frameId?: number | undefined;
  tab?: { id?: number | undefined; incognito?: boolean } | undefined;
}

export interface RouterDependencies {
  extensionId: string;
  extensionUrl: string;
  local: KeyValueStore;
  session: KeyValueStore;
  hasPermission(origin: string): Promise<boolean>;
  removePermission(origin: string): Promise<unknown>;
  provider: AiProvider;
  writing: WritingService;
  analyze(
    input: { text: string; editorId: string; revision: number },
    settings: Settings,
  ): Promise<Suggestion[]>;
  openOptions(): Promise<unknown>;
  /** Pushes a partial rewrite to the tab that asked for it. */
  progress?(tabId: number, event: BackgroundEvent): void;
}

const PROGRESS_INTERVAL_MS = 100;
/** Fixed text for timing a model; no page or user text is involved. */
const SPEED_TEST_TEXT =
  "hi team, i has finished the report and will sends it to you tomorow.";

const refuse = (error: string): Reply => ({ ok: false, error });
const done = (data: unknown = null): Reply => ({ ok: true, data });
const PAGE_REQUESTS = new Set<Request["type"]>([
  "state:get",
  "words:add",
  "rules:disable",
  "badge:move",
  "local:analyze",
  "ai:writing",
  "ai:cancel",
  "options:open",
]);

export function createRouter(deps: RouterDependencies) {
  const isExtensionPage = (sender: Sender) =>
    sender.id === deps.extensionId &&
    sender.url?.startsWith(deps.extensionUrl) === true;

  /** The web origin of a top-frame content script, if it is one. */
  const pageUrl = (sender: Sender): URL | undefined => {
    if (
      sender.id !== deps.extensionId ||
      sender.tab?.id === undefined ||
      sender.frameId !== 0 ||
      !sender.url
    )
      return undefined;
    const url = new URL(sender.url);
    return /^https?:$/.test(url.protocol) ? url : undefined;
  };

  const siteIsActive = async (settings: Settings, url: URL) =>
    shouldCheckSite(settings, url.hostname) &&
    settings.enabledOrigins.includes(url.origin) &&
    (await deps.hasPermission(`${url.origin}/*`));

  async function config(): Promise<ProviderConfig | null> {
    const parsed = ProviderConfigSchema.safeParse(
      (await deps.local.get(KEYS.ai))[KEYS.ai],
    );
    return parsed.success ? parsed.data : null;
  }

  async function storedKey() {
    const local = (await deps.local.get(KEYS.localKey))[KEYS.localKey];
    if (typeof local === "string") return { key: local, sessionOnly: false };
    const session = (await deps.session.get(KEYS.sessionKey))[KEYS.sessionKey];
    return typeof session === "string"
      ? { key: session, sessionOnly: true }
      : undefined;
  }

  async function extensionState(): Promise<ExtensionState> {
    const stored = await storedKey();
    return {
      settings: await readSettings(deps.local),
      ai: await config(),
      key: {
        present: Boolean(stored),
        sessionOnly: stored?.sessionOnly ?? false,
        hint: stored ? `••••••••${stored.key.slice(-4)}` : "",
      },
    };
  }

  async function pageState(url: URL): Promise<PageState> {
    const settings = await readSettings(deps.local);
    const active = await siteIsActive(settings, url);
    const ai = await config();
    const site = settings.siteSettings[url.hostname];
    const available =
      active && site?.ai !== false && Boolean(ai?.cloudConsentAt);
    return {
      active,
      preferences: {
        personalDictionary: active ? settings.personalDictionary : [],
        ignoredWords: active ? settings.ignoredWords : [],
        disabledRules: settings.disabledRules,
        hiddenCategories: settings.hiddenCategories,
        variety: settings.variety,
        defaultTone: settings.defaultTone,
        customInstruction: active ? settings.customInstruction : "",
        theme: settings.theme,
        badgePosition: settings.badgePosition,
      },
      ai: {
        available,
        automatic:
          available &&
          Boolean(ai?.automaticChecking && ai.modelId) &&
          site?.automatic !== false,
        autoCheckDebounceMs: ai?.autoCheckDebounceMs ?? 2_000,
        minimumParagraphLength: ai?.minimumParagraphLength ?? 100,
      },
    };
  }

  async function writing(
    request: Extract<Request, { type: "ai:writing" }>,
    url: URL,
    sender: Sender,
  ): Promise<Reply> {
    const settings = await readSettings(deps.local);
    const ai = await config();
    const site = settings.siteSettings[url.hostname];
    if (site?.ai === false)
      return refuse("AI assistance is turned off for this website.");
    if (!ai?.modelId) return refuse("Choose an AI model in Settings first.");
    if (!ai.cloudConsentAt)
      return refuse(
        "Review and accept the cloud text disclosure in Settings before sending writing to OpenRouter.",
      );
    if (
      request.automatic &&
      (!ai.automaticChecking || site?.automatic === false)
    )
      return refuse("Automatic AI checking is turned off.");
    if (!(await deps.hasPermission(OPENROUTER_ORIGIN)))
      return refuse(
        "Grant OpenRouter network access from Settings before using AI.",
      );
    if (containsPaymentNumber(request.text))
      return refuse(
        "This text appears to contain a payment card number, so it was not sent.",
      );
    let sent = 0;
    const onText = (text: string) => {
      if (Date.now() - sent < PROGRESS_INTERVAL_MS) return;
      sent = Date.now();
      deps.progress?.(sender.tab!.id!, {
        type: "ai:progress",
        requestId: request.requestId,
        text,
      });
    };
    return done(
      await deps.writing.run({
        onText,
        owner: String(sender.tab!.id),
        requestId: request.requestId,
        action: request.action,
        text: request.text,
        editorId: request.editorId,
        revision: request.revision,
        custom: request.custom,
        automatic: request.automatic,
        variety: settings.variety,
        config: ai,
        remember: !sender.tab!.incognito,
      }),
    );
  }

  async function route(message: unknown, sender: Sender): Promise<Reply> {
    const parsed = RequestSchema.safeParse(message);
    if (!parsed.success) return refuse("Invalid request.");
    const request = parsed.data;
    const fromExtension = isExtensionPage(sender);
    const url = fromExtension ? undefined : pageUrl(sender);
    if (!fromExtension) {
      if (!url || !PAGE_REQUESTS.has(request.type))
        return refuse("This action is available only in ClearWrite settings.");
      // state:get answers inactive pages so they can shut down.
      if (
        request.type !== "state:get" &&
        !(await siteIsActive(await readSettings(deps.local), url))
      )
        return refuse("ClearWrite is not enabled for this website.");
    }
    switch (request.type) {
      case "state:get":
        return done(url ? await pageState(url) : await extensionState());
      case "words:add":
        // Words typed in a private window are not written to disk.
        if (!sender.tab?.incognito)
          await updateSettings(deps.local, (current) => ({
            [request.list]: [
              ...new Set([...current[request.list], request.word]),
            ],
          }));
        return done();
      case "rules:disable":
        await updateSettings(deps.local, (current) => ({
          disabledRules: [
            ...new Set([...current.disabledRules, request.ruleId]),
          ],
        }));
        return done();
      case "badge:move":
        await updateSettings(deps.local, () => ({
          badgePosition: request.position,
        }));
        return done();
      case "local:analyze":
        return done({
          suggestions: await deps.analyze(
            {
              text: request.text,
              editorId: request.editorId,
              revision: request.revision,
            },
            await readSettings(deps.local),
          ),
        });
      case "ai:writing":
        return url
          ? await writing(request, url, sender)
          : refuse("Writing actions run from an enabled web page.");
      case "ai:cancel":
        if (sender.tab?.id !== undefined)
          deps.writing.cancel(String(sender.tab.id), request.requestId);
        return done();
      case "options:open":
        await deps.openOptions();
        return done();
      case "provider:save-key":
        deps.writing.reset();
        await deps.local.remove(KEYS.localKey);
        await deps.session.remove(KEYS.sessionKey);
        if (request.sessionOnly)
          await deps.session.set({ [KEYS.sessionKey]: request.key });
        else await deps.local.set({ [KEYS.localKey]: request.key });
        return done();
      case "provider:remove-key": {
        deps.writing.reset();
        await deps.local.remove(KEYS.localKey);
        await deps.session.remove(KEYS.sessionKey);
        const ai = await config();
        if (ai)
          await deps.local.set({
            [KEYS.ai]: { ...ai, automaticChecking: false },
          });
        await deps.removePermission(OPENROUTER_ORIGIN);
        return done();
      }
      case "provider:configure":
        await deps.local.set({ [KEYS.ai]: request.config });
        if (!request.config.cloudConsentAt) deps.writing.cancelAll();
        return done();
      case "provider:speed-test": {
        const ai = await config();
        if (!ai?.modelId) return refuse("Choose an AI model first.");
        if (!(await deps.hasPermission(OPENROUTER_ORIGIN)))
          return refuse("OpenRouter network access was not granted.");
        const { meta } = await deps.writing.run({
          owner: "settings",
          requestId: "speed-test",
          action: "fix",
          text: SPEED_TEST_TEXT,
          editorId: "speed-test",
          revision: 0,
          variety: (await readSettings(deps.local)).variety,
          config: ai,
          remember: false,
        });
        return done(meta);
      }
      case "provider:test":
      case "provider:models":
        if (!(await deps.hasPermission(OPENROUTER_ORIGIN)))
          return refuse("OpenRouter network access was not granted.");
        return done(
          request.type === "provider:test"
            ? await deps.provider.testConnection()
            : await deps.provider.listModels(undefined, 0),
        );
      case "data:clear":
        deps.writing.reset();
        await deps.local.clear();
        await deps.session.clear();
        await deps.removePermission(OPENROUTER_ORIGIN);
        return done();
    }
  }

  return async (message: unknown, sender: Sender): Promise<Reply> => {
    try {
      return await route(message, sender);
    } catch (error) {
      // Only messages written for users cross the boundary.
      return error instanceof ProviderError
        ? { ok: false, code: error.code, error: error.message }
        : refuse("Something went wrong. Check your settings and try again.");
    }
  };
}
