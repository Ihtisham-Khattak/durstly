import { useCallback, useEffect, useState } from "react";
import type { Settings } from "@clearwrite/core";
import { z } from "zod";
import type { ExtensionState, Reply, Request } from "../platform/messages";
import { updateSettings } from "../platform/storage";

// Zod probes for eval, which the extension's CSP forbids; turn the probe off.
z.config({ jitless: true });

export async function send<T = null>(request: Request): Promise<T> {
  const reply = (await chrome.runtime.sendMessage(request)) as Reply<T>;
  if (!reply.ok) throw new Error(reply.error);
  return reply.data;
}

export const errorText = (error: unknown) =>
  error instanceof Error ? error.message : "Something went wrong.";

/** Live extension state, shared by the popup and the settings pages. */
export function useExtensionState() {
  const [state, setState] = useState<ExtensionState>();
  const refresh = useCallback(async () => {
    setState(await send<ExtensionState>({ type: "state:get" }));
  }, []);
  useEffect(() => {
    void refresh();
    const onChange = () => void refresh();
    chrome.storage.onChanged.addListener(onChange);
    return () => chrome.storage.onChanged.removeListener(onChange);
  }, [refresh]);
  const theme = state?.settings.theme ?? "system";
  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () =>
      document.documentElement.classList.toggle(
        "dark",
        theme === "dark" || (theme === "system" && media.matches),
      );
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [theme]);
  const change = useCallback(
    (update: (settings: Settings) => Partial<Settings>) =>
      updateSettings(chrome.storage.local, update),
    [],
  );
  return { state, refresh, change };
}
