import { useEffect, useRef, useState } from "react";
import { useExtensionState } from "../state";
import {
  AboutPage,
  AppearancePage,
  DictionaryPage,
  OverviewPage,
  PrivacyPage,
  ShortcutsPage,
  WebsitesPage,
  WritingPage,
} from "./pages";
import { ProviderPage } from "./ProviderPage";
import type { PageId, PageProps } from "./shared";

const pages: {
  id: PageId;
  label: string;
  Page: (props: PageProps) => React.ReactNode;
}[] = [
  { id: "overview", label: "Overview", Page: OverviewPage },
  { id: "providers", label: "AI providers", Page: ProviderPage },
  { id: "writing", label: "Writing", Page: WritingPage },
  { id: "dictionary", label: "Dictionary", Page: DictionaryPage },
  { id: "websites", label: "Websites", Page: WebsitesPage },
  { id: "shortcuts", label: "Shortcuts", Page: ShortcutsPage },
  { id: "appearance", label: "Appearance", Page: AppearancePage },
  { id: "privacy", label: "Privacy", Page: PrivacyPage },
  { id: "about", label: "About & help", Page: AboutPage },
];
const fromHash = () =>
  pages.find((item) => item.id === location.hash.slice(1)) ?? pages[0]!;

export function OptionsApp() {
  const { state, refresh, change } = useExtensionState();
  const [current, setCurrent] = useState(fromHash);
  const [toast, setToast] = useState("");
  const timer = useRef(0);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const onHash = () => {
      setCurrent(fromHash());
      heading.current?.focus();
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  const notify = (message: string) => {
    setToast(message);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(""), 3_000);
  };
  const { Page } = current;
  return (
    <div className="min-h-screen bg-[#faf9f6] text-stone-900 dark:bg-stone-950 dark:text-stone-100">
      <div className="mx-auto flex max-w-4xl flex-col gap-6 p-4 sm:flex-row sm:p-6">
        <nav aria-label="Settings" className="shrink-0 sm:w-44">
          <div className="mb-4 flex items-center gap-2 font-bold">
            <img src="/favicon.svg" alt="" className="h-8 w-8" />
            ClearWrite
          </div>
          <ul className="flex flex-wrap gap-1 sm:flex-col">
            {pages.map((item) => (
              <li key={item.id}>
                <a
                  href={`#${item.id}`}
                  aria-current={item.id === current.id ? "page" : undefined}
                  className="block rounded-lg px-3 py-2 text-sm font-medium hover:bg-stone-200/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-600 aria-[current=page]:bg-emerald-100 aria-[current=page]:text-emerald-950 dark:hover:bg-stone-800 dark:aria-[current=page]:bg-emerald-900 dark:aria-[current=page]:text-emerald-50"
                >
                  {item.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <main className="min-w-0 flex-1 space-y-4">
          <h1
            ref={heading}
            tabIndex={-1}
            className="text-xl font-bold tracking-tight focus:outline-none"
          >
            {current.label}
          </h1>
          {state ? (
            <Page
              key={current.id}
              state={state}
              change={change}
              refresh={refresh}
              notify={notify}
              goTo={(id) => (location.hash = id)}
            />
          ) : (
            <p aria-busy="true">Loading…</p>
          )}
        </main>
      </div>
      <p
        role="status"
        className={
          toast
            ? "fixed bottom-4 right-4 rounded-xl bg-stone-900 px-4 py-3 text-sm text-white shadow-lg dark:bg-stone-100 dark:text-stone-900"
            : "sr-only"
        }
      >
        {toast}
      </p>
    </div>
  );
}
