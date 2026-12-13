import type { ReactNode } from "react";
import type { Settings } from "@clearwrite/core";
import type { ExtensionState } from "../../platform/messages";
import { Card, SectionTitle } from "../ui";

export interface PageProps {
  state: ExtensionState;
  change: (
    update: (settings: Settings) => Partial<Settings>,
  ) => Promise<unknown>;
  refresh: () => Promise<void>;
  notify: (message: string) => void;
  goTo: (page: PageId) => void;
}

export type PageId =
  | "overview"
  | "providers"
  | "writing"
  | "dictionary"
  | "websites"
  | "shortcuts"
  | "appearance"
  | "privacy"
  | "about";

export function Section({
  title,
  detail,
  children,
}: {
  title: string;
  detail?: string;
  children: ReactNode;
}) {
  return (
    <Card className="p-5">
      <SectionTitle title={title} {...(detail ? { detail } : {})} />
      <div className="space-y-4">{children}</div>
    </Card>
  );
}

export const muted = "text-xs leading-5 text-stone-600 dark:text-stone-400";
export const linkStyle =
  "font-semibold text-emerald-800 underline underline-offset-2 dark:text-emerald-300";
