import { isSensitiveHost } from "@clearwrite/core";
import { readSettings, updateSettings } from "./storage";

const SCRIPT_ID = "clearwrite-editor";

export interface ActivePage {
  tabId: number;
  origin: string;
  hostname: string;
}

export async function activePage(): Promise<ActivePage | null> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !tab.url) return null;
  try {
    const url = new URL(tab.url);
    if (!/^https?:$/.test(url.protocol)) return null;
    return { tabId: tab.id, origin: url.origin, hostname: url.hostname };
  } catch {
    return null;
  }
}

/** Registers the editor script for exactly the origins that are still granted. */
export async function syncContentScripts(): Promise<void> {
  const settings = await readSettings(chrome.storage.local);
  const matches: string[] = [];
  for (const origin of settings.enabledOrigins) {
    const pattern = `${origin}/*`;
    if (await chrome.permissions.contains({ origins: [pattern] }))
      matches.push(pattern);
  }
  const existing = await chrome.scripting.getRegisteredContentScripts({
    ids: [SCRIPT_ID],
  });
  if (existing.length)
    await chrome.scripting.unregisterContentScripts({ ids: [SCRIPT_ID] });
  if (matches.length)
    await chrome.scripting.registerContentScripts([
      {
        id: SCRIPT_ID,
        matches,
        js: ["editor.js"],
        runAt: "document_idle",
        persistAcrossSessions: true,
      },
    ]);
}

export async function enableOrigin(page: ActivePage): Promise<void> {
  if (isSensitiveHost(page.hostname))
    throw new Error(
      "ClearWrite stays off on sensitive websites like this one.",
    );
  const granted = await chrome.permissions.request({
    origins: [`${page.origin}/*`],
  });
  if (!granted) throw new Error("Site permission was not granted.");
  await updateSettings(chrome.storage.local, (settings) => ({
    enabledOrigins: [...new Set([...settings.enabledOrigins, page.origin])],
    disabledSites: settings.disabledSites.filter(
      (site) => site !== page.hostname,
    ),
  }));
  await syncContentScripts();
  await chrome.scripting.executeScript({
    target: { tabId: page.tabId },
    files: ["editor.js"],
  });
}

export async function disableOrigin(origin: string): Promise<void> {
  // The settings change tells running pages to shut down before access goes.
  await updateSettings(chrome.storage.local, (settings) => ({
    enabledOrigins: settings.enabledOrigins.filter((item) => item !== origin),
  }));
  await syncContentScripts();
  await chrome.permissions.remove({ origins: [`${origin}/*`] });
}

export async function getSiteAccess(origin: string): Promise<boolean> {
  const settings = await readSettings(chrome.storage.local);
  return (
    settings.enabledOrigins.includes(origin) &&
    (await chrome.permissions.contains({ origins: [`${origin}/*`] }))
  );
}
