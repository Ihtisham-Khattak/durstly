import { describe, expect, it, vi } from "vitest";
import { ProviderError, type AiProvider } from "../../packages/core/src";
import {
  OPENROUTER_ORIGIN,
  createRouter,
  type Sender,
} from "../../apps/extension/platform/router";
import type { KeyValueStore } from "../../apps/extension/platform/storage";
import { WritingService } from "../../apps/extension/platform/writing-service";

function store(initial: Record<string, unknown> = {}): KeyValueStore & {
  data: Record<string, unknown>;
} {
  const data = structuredClone(initial);
  return {
    data,
    async get(keys) {
      return Object.fromEntries(
        [keys].flat().flatMap((k) => (k in data ? [[k, data[k]]] : [])),
      );
    },
    async set(items) {
      Object.assign(data, structuredClone(items));
    },
    async remove(keys) {
      for (const key of [keys].flat()) delete data[key];
    },
    async clear() {
      for (const key of Object.keys(data)) delete data[key];
    },
  };
}

const KEY = "sk-or-v1-secret-value-9876";
const config = {
  provider: "openrouter",
  modelId: "openrouter/free",
  freeOnly: true,
  automaticChecking: false,
  cloudConsentAt: 1,
  timeoutMs: 45_000,
  dailyRequestBudget: 30,
  autoCheckDebounceMs: 2_000,
  minimumParagraphLength: 100,
};
const extensionPage: Sender = {
  id: "ext",
  url: "chrome-extension://ext/options.html",
};
const tab = (url = "https://site.test/a", more = {}): Sender => ({
  id: "ext",
  url,
  frameId: 0,
  tab: { id: 7 },
  ...more,
});

function setup(
  options: {
    settings?: object;
    ai?: object | null;
    granted?: string[];
    generate?: AiProvider["generate"];
  } = {},
) {
  const local = store({
    "clearwrite.settings": {
      enabledOrigins: ["https://site.test"],
      personalDictionary: ["Zed"],
      ...options.settings,
    },
    ...(options.ai === null
      ? {}
      : { "clearwrite.ai": { ...config, ...options.ai } }),
    "clearwrite.openrouterKey": KEY,
  });
  const granted = options.granted ?? ["https://site.test/*", OPENROUTER_ORIGIN];
  const generate = vi.fn(
    options.generate ??
      (async () => ({ text: "Better.", modelId: "openrouter/free" })),
  );
  const provider: AiProvider = {
    id: "openrouter",
    listModels: async () => [],
    testConnection: async () => ({}),
    generate,
  };
  const analyze = vi.fn(async () => []);
  const route = createRouter({
    extensionId: "ext",
    extensionUrl: "chrome-extension://ext/",
    local,
    session: store(),
    hasPermission: async (origin) => granted.includes(origin),
    removePermission: async () => undefined,
    provider,
    writing: new WritingService(
      () => provider,
      async () => undefined,
    ),
    analyze,
    openOptions: async () => undefined,
  });
  return { route, local, generate, analyze };
}
const write = (extra = {}) => ({
  type: "ai:writing",
  action: "rephrase",
  text: "Make this better.",
  editorId: "e",
  revision: 1,
  requestId: "r1",
  ...extra,
});

describe("message routing and credential isolation", () => {
  it("never returns the key, only a short hint to extension pages", async () => {
    const { route } = setup();
    for (const sender of [extensionPage, tab()]) {
      const reply = await route({ type: "state:get" }, sender);
      expect(JSON.stringify(reply)).not.toContain("secret");
    }
    expect(await route({ type: "state:get" }, extensionPage)).toMatchObject({
      data: { key: { present: true, hint: "••••••••9876" } },
    });
    const page = await route({ type: "state:get" }, tab());
    expect(JSON.stringify(page)).not.toContain("9876");
    expect(JSON.stringify(page)).not.toContain("enabledOrigins");
  });
  it.each([
    "provider:save-key",
    "provider:remove-key",
    "provider:test",
    "provider:models",
    "provider:configure",
    "data:clear",
  ])("refuses %s from a web page", async (type) => {
    const { route, local } = setup();
    const reply = await route(
      { type, key: "x".repeat(20), sessionOnly: false, config },
      tab(),
    );
    expect(reply.ok).toBe(false);
    expect(local.data["clearwrite.openrouterKey"]).toBe(KEY);
  });
  it.each([
    ["another extension", { ...tab(), id: "other" }],
    ["a subframe", tab("https://site.test/a", { frameId: 3 })],
    ["a site that was not enabled", tab("https://other.test/")],
    ["a non-web page", tab("file:///tmp/a.html")],
  ])("refuses text from %s", async (_name, sender) => {
    const { route, generate, analyze } = setup();
    expect((await route(write(), sender)).ok).toBe(false);
    expect(
      (
        await route(
          { type: "local:analyze", text: "x", editorId: "e", revision: 1 },
          sender,
        )
      ).ok,
    ).toBe(false);
    expect(generate).not.toHaveBeenCalled();
    expect(analyze).not.toHaveBeenCalled();
  });
  it.each([
    [
      "AI is off for the site",
      { settings: { siteSettings: { "site.test": { ai: false } } } },
      {},
      "turned off",
    ],
    [
      "there is no consent",
      { ai: { cloudConsentAt: undefined } },
      {},
      "disclosure",
    ],
    ["no model is chosen", { ai: { modelId: "" } }, {}, "Choose an AI model"],
    ["nothing is configured", { ai: null }, {}, "Choose an AI model"],
    [
      "network access is missing",
      { granted: ["https://site.test/*"] },
      {},
      "network access",
    ],
    [
      "automatic checking is off",
      {},
      { automatic: true },
      "Automatic AI checking is turned off",
    ],
    [
      "the text holds a card number",
      {},
      { text: "card 4111111111111111" },
      "payment card",
    ],
    [
      "the site is disabled",
      { settings: { disabledSites: ["site.test"] } },
      {},
      "not enabled",
    ],
    ["ClearWrite is off", { settings: { enabled: false } }, {}, "not enabled"],
  ])("sends nothing when %s", async (_name, options, extra, message) => {
    const { route, generate } = setup(options);
    expect(await route(write(extra), tab())).toMatchObject({
      ok: false,
      error: expect.stringContaining(message),
    });
    expect(generate).not.toHaveBeenCalled();
  });
  it("passes on user-facing provider errors and hides others", async () => {
    const failing = (error: Error) =>
      setup({
        generate: async () => {
          throw error;
        },
      }).route(write(), tab());
    expect(
      await failing(new ProviderError("rate_limited", "Slow down.")),
    ).toEqual({ ok: false, code: "rate_limited", error: "Slow down." });
    expect(
      JSON.stringify(await failing(new Error(`leak ${KEY}`))),
    ).not.toContain("secret");
  });
  it("does not save words typed in a private window", async () => {
    const { route, local } = setup();
    const add = { type: "words:add", list: "ignoredWords", word: "private" };
    await route(
      add,
      tab("https://site.test/", { tab: { id: 1, incognito: true } }),
    );
    expect(JSON.stringify(local.data)).not.toContain("private");
    await route(add, tab());
    expect(JSON.stringify(local.data)).toContain("private");
  });
  it("saves a dragged bubble position only from an enabled page", async () => {
    const { route, local } = setup();
    const move = { type: "badge:move", position: { x: 0.25, y: 0.5 } };
    expect((await route(move, tab("https://other.test/"))).ok).toBe(false);
    expect((await route(move, tab())).ok).toBe(true);
    expect(await route({ type: "state:get" }, tab())).toMatchObject({
      data: { preferences: { badgePosition: { x: 0.25, y: 0.5 } } },
    });
    const off = { type: "badge:move", position: { x: 9, y: 0 } };
    expect((await route(off, tab())).ok).toBe(false);
    expect(local.data["clearwrite.settings"]).toMatchObject({
      badgePosition: { x: 0.25, y: 0.5 },
    });
  });
  it("removing the key also turns automatic checking off", async () => {
    const { route, local } = setup({ ai: { automaticChecking: true } });
    await route({ type: "provider:remove-key" }, extensionPage);
    expect(local.data["clearwrite.openrouterKey"]).toBeUndefined();
    expect(local.data["clearwrite.ai"]).toMatchObject({
      automaticChecking: false,
    });
  });
});
