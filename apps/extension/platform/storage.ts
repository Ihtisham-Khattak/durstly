import { parseSettings, type Settings } from "@clearwrite/core";

export const KEYS = {
  settings: "clearwrite.settings",
  ai: "clearwrite.ai",
  budget: "clearwrite.aiBudget",
  catalog: "clearwrite.modelCatalog",
  localKey: "clearwrite.openrouterKey",
  sessionKey: "clearwrite.openrouterSessionKey",
} as const;

/** The part of chrome.storage.StorageArea that ClearWrite relies on. */
export interface KeyValueStore {
  get(keys: string | string[]): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(keys: string | string[]): Promise<void>;
  clear(): Promise<void>;
}

export async function readSettings(store: KeyValueStore): Promise<Settings> {
  return parseSettings((await store.get(KEYS.settings))[KEYS.settings]);
}

let queue: Promise<unknown> = Promise.resolve();
/** Serialises read-modify-write so concurrent changes within a context survive. */
export function updateSettings(
  store: KeyValueStore,
  change: (settings: Settings) => Partial<Settings>,
): Promise<Settings> {
  const next = queue.then(async () => {
    const current = await readSettings(store);
    const updated = { ...current, ...change(current) };
    await store.set({ [KEYS.settings]: updated });
    return updated;
  });
  queue = next.catch(() => undefined);
  return next;
}
