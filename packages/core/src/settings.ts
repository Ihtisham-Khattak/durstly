import { z } from "zod";
import { SuggestionCategorySchema } from "./suggestions";

export const EnglishVarietySchema = z.enum(["en-US", "en-GB"]);
export type EnglishVariety = z.infer<typeof EnglishVarietySchema>;

export const ToneSchema = z.enum([
  "professional",
  "formal",
  "friendly",
  "concise",
  "simplify",
  "clarity",
]);
export type Tone = z.infer<typeof ToneSchema>;

export const ThemeSchema = z.enum(["system", "light", "dark"]);
export type Theme = z.infer<typeof ThemeSchema>;

export const LOCAL_RULES = {
  spelling: "Spelling",
  "lowercase-i": "Lowercase “i”",
  "repeated-word": "Repeated words",
  "double-space": "Double spaces",
  "repeated-punctuation": "Repeated punctuation",
  "missing-space": "Missing space after punctuation",
  "sentence-capital": "Sentence capitalisation",
} as const;
export type LocalRuleId = keyof typeof LOCAL_RULES;

const SiteSettingsSchema = z.object({
  ai: z.boolean().optional(),
  automatic: z.boolean().optional(),
});
export type SiteSettings = z.infer<typeof SiteSettingsSchema>;

const words = () =>
  z.array(z.string().max(200)).max(5_000).default([]).catch([]);

/** Where the user dragged the bubble, as fractions of the free window space. */
export const BadgePositionSchema = z.object({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
});
export type BadgePosition = z.infer<typeof BadgePositionSchema>;

/** Each field falls back alone, so one bad value never resets the rest. */
export const SettingsSchema = z.object({
  enabled: z.boolean().default(true).catch(true),
  enabledOrigins: words(),
  disabledSites: words(),
  personalDictionary: words(),
  ignoredWords: words(),
  disabledRules: words(),
  hiddenCategories: z.array(SuggestionCategorySchema).default([]).catch([]),
  variety: EnglishVarietySchema.default("en-US").catch("en-US"),
  defaultTone: ToneSchema.default("professional").catch("professional"),
  customInstruction: z.string().max(1_000).default("").catch(""),
  theme: ThemeSchema.default("system").catch("system"),
  /** null keeps the bubble at the corner of the text field. */
  badgePosition: BadgePositionSchema.nullable().default(null).catch(null),
  siteSettings: z.record(z.string(), SiteSettingsSchema).default({}).catch({}),
});
export type Settings = z.infer<typeof SettingsSchema>;

export function parseSettings(raw: unknown): Settings {
  return SettingsSchema.parse(
    typeof raw === "object" && raw !== null ? raw : {},
  );
}

const sensitiveDomains = [
  "1password.com",
  "bitwarden.com",
  "dashlane.com",
  "lastpass.com",
  "paypal.com",
  "wise.com",
  "revolut.com",
  "checkout.stripe.com",
  "accounts.google.com",
  "appleid.apple.com",
  "login.microsoftonline.com",
  "login.live.com",
];

/**
 * Sites ClearWrite refuses to run on. Deliberately short and not exhaustive:
 * field-level exclusion and per-site opt-in remain the main protections.
 */
export function isSensitiveHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  return (
    sensitiveDomains.some(
      (domain) => host === domain || host.endsWith(`.${domain}`),
    ) ||
    host.endsWith(".bank") ||
    host.split(".").some((label) => /^(online|net|e)?banking$/.test(label))
  );
}

export function shouldCheckSite(
  settings: Pick<Settings, "enabled" | "disabledSites">,
  hostname: string,
): boolean {
  return (
    settings.enabled &&
    !settings.disabledSites.includes(hostname) &&
    !isSensitiveHost(hostname)
  );
}
