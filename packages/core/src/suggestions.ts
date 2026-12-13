import { z } from "zod";

export const SuggestionCategorySchema = z.enum([
  "spelling",
  "grammar",
  "punctuation",
  "style",
]);
export type SuggestionCategory = z.infer<typeof SuggestionCategorySchema>;

export const SuggestionSchema = z
  .object({
    id: z.string().min(1),
    editorId: z.string().min(1),
    revision: z.number().int().nonnegative(),
    category: SuggestionCategorySchema,
    severity: z.enum(["low", "medium", "high"]),
    start: z.number().int().nonnegative(),
    end: z.number().int().nonnegative(),
    original: z.string(),
    replacements: z
      .array(z.object({ text: z.string(), label: z.string().min(1) }))
      .max(8),
    explanation: z.string().min(1).max(300),
    source: z.enum(["dictionary", "rule", "ai"]),
    ruleId: z.string().max(60).optional(),
    confidence: z.number().min(0).max(1).optional(),
  })
  .refine(
    (suggestion) =>
      suggestion.end >= suggestion.start &&
      suggestion.end - suggestion.start === suggestion.original.length,
    {
      message: "Suggestion offsets must match the original text length.",
    },
  );
export type Suggestion = z.infer<typeof SuggestionSchema>;

export function isSuggestionCurrent(
  text: string,
  revision: number,
  suggestion: Suggestion,
): boolean {
  const parsed = SuggestionSchema.safeParse(suggestion);
  return (
    parsed.success &&
    suggestion.revision === revision &&
    suggestion.start <= suggestion.end &&
    suggestion.end <= text.length &&
    text.slice(suggestion.start, suggestion.end) === suggestion.original
  );
}

export function nonOverlappingSuggestions(
  suggestions: readonly Suggestion[],
): Suggestion[] {
  const accepted: Suggestion[] = [];
  const sorted = [...suggestions].sort(
    (a, b) => a.start - b.start || b.end - a.end || a.id.localeCompare(b.id),
  );
  let lastEnd = -1;
  for (const suggestion of sorted) {
    if (suggestion.start < lastEnd) continue;
    accepted.push(suggestion);
    lastEnd = suggestion.end;
  }
  return accepted;
}
