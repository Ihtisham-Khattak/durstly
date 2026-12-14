import {
  BadgePositionSchema,
  ProviderConfigSchema,
  WritingActionSchema,
  type ProviderConfig,
  type Settings,
  type Suggestion,
} from "@clearwrite/core";
import { z } from "zod";

const requestId = z.string().min(1).max(100);
const editorId = z.string().min(1).max(100);
const revision = z.number().int().nonnegative();

export const RequestSchema = z.discriminatedUnion("type", [
  // Extension pages and enabled web pages.
  z.object({ type: z.literal("state:get") }),
  z.object({
    type: z.literal("words:add"),
    list: z.enum(["personalDictionary", "ignoredWords"]),
    word: z.string().min(1).max(100),
  }),
  z.object({ type: z.literal("rules:disable"), ruleId: z.string().max(60) }),
  z.object({
    type: z.literal("badge:move"),
    position: BadgePositionSchema.nullable(),
  }),
  z.object({
    type: z.literal("local:analyze"),
    text: z.string().max(50_000),
    editorId,
    revision,
  }),
  z.object({
    type: z.literal("ai:writing"),
    action: WritingActionSchema,
    text: z.string().min(1).max(20_000),
    editorId,
    revision,
    requestId,
    custom: z.string().max(1_000).optional(),
    automatic: z.boolean().optional(),
  }),
  z.object({ type: z.literal("ai:cancel"), requestId }),
  z.object({ type: z.literal("options:open") }),
  // Extension pages only.
  z.object({
    type: z.literal("provider:save-key"),
    key: z.string().min(10).max(500),
    sessionOnly: z.boolean(),
  }),
  z.object({ type: z.literal("provider:remove-key") }),
  z.object({
    type: z.literal("provider:configure"),
    config: ProviderConfigSchema,
  }),
  z.object({ type: z.literal("provider:test") }),
  z.object({ type: z.literal("provider:models") }),
  z.object({ type: z.literal("provider:speed-test") }),
  z.object({ type: z.literal("data:clear") }),
]);
export type Request = z.infer<typeof RequestSchema>;

export interface ExtensionState {
  settings: Settings;
  ai: ProviderConfig | null;
  key: { present: boolean; sessionOnly: boolean; hint: string };
}

/** The subset of state an enabled web page is allowed to see. */
export interface PageState {
  active: boolean;
  preferences: Pick<
    Settings,
    | "personalDictionary"
    | "ignoredWords"
    | "disabledRules"
    | "hiddenCategories"
    | "variety"
    | "defaultTone"
    | "customInstruction"
    | "theme"
    | "badgePosition"
  >;
  ai: {
    available: boolean;
    automatic: boolean;
    autoCheckDebounceMs: number;
    minimumParagraphLength: number;
  };
}

export type Reply<T = unknown> =
  { ok: true; data: T } | { ok: false; error: string; code?: string };

export interface AnalyzeData {
  suggestions: Suggestion[];
}
export interface AnswerMeta {
  /** The model that answered, which a router chooses per request. */
  model: string;
  ms: number;
  /** Served from memory without a request. */
  cached: boolean;
}
export interface WritingData {
  meta?: AnswerMeta;
  suggestions?: Suggestion[];
  text?: string;
  warnings?: string[];
}

export type Command =
  | "open-assistant"
  | "fix-grammar"
  | "rephrase-selection"
  | "dismiss-suggestion";
export type BackgroundEvent =
  | { type: "state:changed" }
  | { type: "command"; command: Command }
  | { type: "ai:progress"; requestId: string; text: string };
