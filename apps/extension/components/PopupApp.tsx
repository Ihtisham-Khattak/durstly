import { useEffect, useState } from "react";
import { isSensitiveHost, type SiteSettings } from "@clearwrite/core";
import { Settings2 } from "lucide-react";
import {
  activePage,
  disableOrigin,
  enableOrigin,
  getSiteAccess,
  type ActivePage,
} from "../platform/site-access";
import { errorText, useExtensionState } from "./state";
import { Button, Card, Status, Toggle } from "./ui";

export function PopupApp() {
  const { state, change } = useExtensionState();
  const [page, setPage] = useState<ActivePage | null>();
  const [siteEnabled, setSiteEnabled] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    void activePage().then(async (active) => {
      setPage(active);
      if (active) setSiteEnabled(await getSiteAccess(active.origin));
    });
  }, []);
  if (!state)
    return (
      <main className="w-[380px] p-4 text-sm" aria-busy="true">
        Loading…
      </main>
    );
  const { settings, ai, key } = state;
  const sensitive = page ? isSensitiveHost(page.hostname) : false;
  const aiReady = key.present && Boolean(ai?.modelId && ai.cloudConsentAt);
  const site: SiteSettings =
    (page && settings.siteSettings[page.hostname]) || {};
  const setSite = (patch: SiteSettings) =>
    page &&
    void change((current) => ({
      siteSettings: {
        ...current.siteSettings,
        [page.hostname]: { ...current.siteSettings[page.hostname], ...patch },
      },
    }));
  const openOptions = () => void chrome.runtime.openOptionsPage();

  return (
    <main className="w-[380px] bg-[#faf9f6] p-4 text-stone-900 dark:bg-stone-950 dark:text-stone-100">
      <header className="flex items-center justify-between px-1 pb-3">
        <h1 className="flex items-center gap-2.5 text-[15px] font-bold tracking-tight">
          <img src="/favicon.svg" alt="" className="h-8 w-8" />
          ClearWrite
        </h1>
        <Button
          variant="ghost"
          aria-label="Open settings"
          onClick={openOptions}
        >
          <Settings2 aria-hidden="true" className="h-4 w-4" />
        </Button>
      </header>
      <Card className="space-y-4 p-4">
        <Toggle
          checked={settings.enabled}
          onChange={(value) => void change(() => ({ enabled: value }))}
          label="Writing assistant"
          compact
        />
        <hr className="border-stone-200 dark:border-stone-800" />
        <Toggle
          checked={siteEnabled}
          disabled={!page || sensitive}
          onChange={(value) => {
            if (!page) return;
            setError("");
            void (value ? enableOrigin(page) : disableOrigin(page.origin))
              .then(() => setSiteEnabled(value))
              .catch((reason: unknown) => setError(errorText(reason)));
          }}
          label="Enable on this website"
          compact
        />
        <p className="truncate text-xs text-stone-600 dark:text-stone-400">
          {page?.hostname ?? "ClearWrite cannot run on this page."}
        </p>
        {page && !sensitive && !siteEnabled && (
          <p className="text-xs leading-5 text-stone-600 dark:text-stone-400">
            Enabling lets ClearWrite read the text fields you use on this site.
            It checks them on your device; nothing goes to AI unless you set
            that up.
          </p>
        )}
        {sensitive && (
          <p className="text-xs text-amber-800 dark:text-amber-300">
            ClearWrite stays off on sensitive websites like this one.
          </p>
        )}
        {error && (
          <p role="alert" className="text-xs text-rose-700 dark:text-rose-300">
            {error}
          </p>
        )}
        {siteEnabled && aiReady && (
          <>
            <Toggle
              checked={site.ai !== false}
              onChange={(value) => setSite({ ai: value })}
              label="Allow AI on this site"
              compact
            />
            {ai?.automaticChecking && site.ai !== false && (
              <Toggle
                checked={site.automatic !== false}
                onChange={(value) => setSite({ automatic: value })}
                label="Automatic AI checks here"
                compact
              />
            )}
          </>
        )}
      </Card>
      <Card className="mt-3 p-4">
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium">Local checks</span>
          <Status tone={settings.enabled ? "success" : "neutral"} dot>
            {settings.enabled ? "Ready" : "Paused"}
          </Status>
        </div>
        <div className="mt-2 flex items-center justify-between">
          <span className="text-sm font-medium">AI writing</span>
          <Status tone={aiReady ? "success" : "warning"} dot>
            {aiReady ? "Set up" : "Not set up"}
          </Status>
        </div>
        <p className="mt-2 truncate text-xs text-stone-600 dark:text-stone-400">
          {aiReady
            ? `${ai!.modelId} · ${ai!.automaticChecking ? "automatic checks on" : "only when you ask"}`
            : "Optional. Local checks work without it."}
        </p>
        <Button
          variant="secondary"
          className="mt-3 w-full"
          onClick={openOptions}
        >
          {aiReady ? "Settings" : "Connect your own AI key"}
        </Button>
      </Card>
    </main>
  );
}
