import { defineBackground } from "wxt/utils/define-background";
import {
  ProviderError,
  ProviderRegistry,
  registerProvider,
} from "@clearwrite/core";
import { z } from "zod";
import { createLocalAnalyzer } from "../platform/local-analysis";
import type { BackgroundEvent, Command } from "../platform/messages";
import { createRouter } from "../platform/router";
import {
  completePendingEnable,
  syncContentScripts,
} from "../platform/site-access";
import { KEYS, updateSettings } from "../platform/storage";
import { WritingService } from "../platform/writing-service";
import { OpenRouterProvider } from "../providers/openrouter";

z.config({ jitless: true });

export default defineBackground(() => {
  const provider = new OpenRouterProvider(
    async () => {
      const local = (await chrome.storage.local.get(KEYS.localKey))[
        KEYS.localKey
      ];
      if (typeof local === "string") return local;
      const session = (await chrome.storage.session.get(KEYS.sessionKey))[
        KEYS.sessionKey
      ];
      return typeof session === "string" ? session : undefined;
    },
    undefined,
    undefined,
    {
      load: async () =>
        (await chrome.storage.session.get(KEYS.catalog))[KEYS.catalog],
      save: (catalog) =>
        chrome.storage.session.set({ [KEYS.catalog]: catalog }),
    },
  );

  registerProvider(provider);

  let budgetQueue: Promise<unknown> = Promise.resolve();
  const reserveRequest = (limit: number): Promise<void> => {
    const next = budgetQueue.then(async () => {
      const day = new Date().toLocaleDateString("en-CA");
      const stored = (await chrome.storage.local.get(KEYS.budget))[
        KEYS.budget
      ] as { day?: string; count?: number } | undefined;
      const count = stored?.day === day ? (stored.count ?? 0) : 0;
      if (count >= limit)
        throw new ProviderError(
          "budget_exceeded",
          "Your daily AI request limit has been reached. Change it in Settings to continue.",
        );
      await chrome.storage.local.set({
        [KEYS.budget]: { day, count: count + 1 },
      });
    });
    budgetQueue = next.catch(() => undefined);
    return next;
  };

  const writing = new WritingService(
    (id) => ProviderRegistry.get(id),
    reserveRequest,
  );
  const file = async (path: string) =>
    (await fetch(chrome.runtime.getURL(path))).text();
  const route = createRouter({
    extensionId: chrome.runtime.id,
    extensionUrl: chrome.runtime.getURL(""),
    local: chrome.storage.local,
    session: chrome.storage.session,
    hasPermission: (origin) =>
      chrome.permissions.contains({ origins: [origin] }),
    // Releasing access must never stop data from being deleted.
    removePermission: (origin) =>
      chrome.permissions.remove({ origins: [origin] }).catch(() => undefined),
    provider,
    writing,
    analyze: createLocalAnalyzer(async (variety) => ({
      aff: await file(`dictionaries/${variety}.aff`),
      dic: await file(`dictionaries/${variety}.dic`),
    })),
    openOptions: () => chrome.runtime.openOptionsPage(),
    progress: (tabId, event) =>
      void chrome.tabs
        .sendMessage(tabId, event, { frameId: 0 })
        .catch(() => undefined),
  });

  // Defence in depth: content scripts never read storage themselves.
  for (const area of [chrome.storage.local, chrome.storage.session])
    void area
      .setAccessLevel?.({ accessLevel: "TRUSTED_CONTEXTS" })
      .catch(() => undefined);

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    void route(message, sender).then(sendResponse);
    return true;
  });

  const notify = async (event: BackgroundEvent, tabId?: number) => {
    const ids =
      tabId === undefined
        ? (await chrome.tabs.query({})).map((tab) => tab.id)
        : [tabId];
    for (const id of ids)
      if (id !== undefined)
        // Tabs without the editor script reject the message; that is fine.
        await chrome.tabs.sendMessage(id, event).catch(() => undefined);
  };

  chrome.storage.onChanged.addListener((changes) => {
    if (changes[KEYS.settings] || changes[KEYS.ai])
      void notify({ type: "state:changed" });
  });

  chrome.commands.onCommand.addListener((command, tab) => {
    if (command === "toggle-extension")
      void updateSettings(chrome.storage.local, (settings) => ({
        enabled: !settings.enabled,
      }));
    else if (tab?.id !== undefined)
      void notify({ type: "command", command: command as Command }, tab.id);
  });

  // Registrations are dropped on update and can outlive a revoked permission.
  chrome.runtime.onInstalled.addListener(({ reason }) => {
    void syncContentScripts();
    if (reason === "install") void chrome.runtime.openOptionsPage();
  });
  chrome.permissions.onAdded.addListener(
    (added) => void completePendingEnable(added.origins ?? []),
  );
  chrome.permissions.onRemoved.addListener(() => void syncContentScripts());
});
