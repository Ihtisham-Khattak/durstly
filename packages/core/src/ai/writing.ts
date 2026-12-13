import { z } from "zod";
import { SuggestionSchema, type Suggestion } from "../suggestions";
import type { EnglishVariety } from "../settings";
import { ProviderError, type GenerationRequest } from "./contracts";
import { composePrompt, type WritingAction } from "./prompts";

export const MAX_WRITING_INPUT = 20_000;

export interface WritingRequestOptions {
  action: WritingAction;
  text: string;
  modelId: string;
  freeOnly: boolean;
  custom?: string | undefined;
  variety?: EnglishVariety | undefined;
  timeoutMs?: number | undefined;
}

export function buildWritingRequest(
  options: WritingRequestOptions,
): GenerationRequest {
  const { action, text, custom, variety } = options;
  return {
    modelId: options.modelId,
    ...composePrompt(action, text, {
      ...(custom ? { custom } : {}),
      ...(variety ? { variety } : {}),
    }),
    // A ceiling, not a target: reasoning models spend part of it before answering.
    maxOutputTokens: Math.min(8_000, Math.max(2_000, text.length)),
    temperature: 0.2,
    jsonMode: action === "grammar",
    freeOnly: options.freeOnly,
    timeoutMs: options.timeoutMs ?? 45_000,
  };
}

const IssueSchema = z.object({
  original: z.string().min(1).max(1_000),
  replacement: z.string().max(2_000),
  category: z.enum(["grammar", "punctuation", "style"]).catch("grammar"),
  explanation: z
    .string()
    .min(1)
    .transform((value) => value.slice(0, 300)),
});
const IssueListSchema = z.object({ issues: z.array(z.unknown()).max(200) });

function extractJson(raw: string): unknown {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1];
  const braced = raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1);
  for (const candidate of [raw, fenced, braced]) {
    if (!candidate) continue;
    try {
      return JSON.parse(candidate) as unknown;
    } catch {
      /* try the next, looser candidate */
    }
  }
  return undefined;
}

const letter = /[\p{L}\p{N}]/u;
function splitsWord(source: string, start: number, end: number): boolean {
  return (
    (letter.test(source[start] ?? "") &&
      letter.test(source[start - 1] ?? "")) ||
    (letter.test(source[end - 1] ?? "") && letter.test(source[end] ?? ""))
  );
}

/**
 * Model output is turned into suggestions only where `original` occurs exactly
 * once in the source. Model-supplied offsets are never read.
 */
export function parseGrammarIssues(
  raw: string,
  source: string,
  editorId: string,
  revision: number,
): Suggestion[] {
  const list = IssueListSchema.safeParse(extractJson(raw));
  if (!list.success)
    throw new ProviderError(
      "invalid_response",
      "The model did not return a readable result. Try again or choose another model.",
    );
  const suggestions: Suggestion[] = [];
  for (const item of list.data.issues) {
    const issue = IssueSchema.safeParse(item);
    if (!issue.success) continue;
    const { original, replacement, category, explanation } = issue.data;
    const start = source.indexOf(original);
    const end = start + original.length;
    if (
      original === replacement ||
      start < 0 ||
      source.indexOf(original, start + 1) >= 0 ||
      splitsWord(source, start, end) ||
      suggestions.some((other) => start < other.end && end > other.start)
    )
      continue;
    const candidate = SuggestionSchema.safeParse({
      id: `${editorId}:${revision}:ai:${start}`,
      editorId,
      revision,
      category,
      severity: "medium",
      start,
      end,
      original,
      replacements: [{ text: replacement, label: replacement || "Delete" }],
      explanation,
      source: "ai",
      ruleId: `ai-${category}`,
      confidence: 0.7,
    });
    if (candidate.success) suggestions.push(candidate.data);
  }
  return suggestions;
}

export interface Rewrite {
  text: string;
  /** Human-readable cautions to show next to the preview. */
  warnings: string[];
}

const protectedDetail =
  /https?:\/\/[^\s<>()]+|[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.\p{L}{2,}|@[\p{L}\p{N}_.-]*[\p{L}\p{N}_]|\d+(?:[.,:/-]\d+)*/gu;

export function parseRewrite(raw: string, source: string): Rewrite {
  let text = raw.trim();
  const trimmedSource = source.trim();
  const unwrap = (pattern: RegExp, sourceLooksSame: RegExp) => {
    const inner = text.match(pattern)?.[1];
    if (inner !== undefined && !sourceLooksSame.test(trimmedSource))
      text = inner.trim();
  };
  unwrap(/^```[\w-]*\n?([\s\S]*?)\n?```$/, /^```/);
  unwrap(/^<text(?:_\d+)?>\n?([\s\S]*?)\n?<\/text(?:_\d+)?>$/, /^<text/);
  unwrap(/^"([^"]*)"$/, /^"/);
  unwrap(/^“([^“”]*)”$/, /^“/);
  if (!text)
    throw new ProviderError(
      "invalid_response",
      "The model returned an empty rewrite. Try again or choose another model.",
    );
  const missing = [
    ...new Set(trimmedSource.match(protectedDetail) ?? []),
  ].filter((detail) => !text.includes(detail));
  const warnings = missing.length
    ? [`Check these details, which changed: ${missing.slice(0, 5).join(", ")}`]
    : [];
  // Models trim; the surrounding whitespace belongs to the user's draft.
  const lead = source.match(/^\s*/)![0];
  const tail = source.match(/\s*$/)![0];
  return { text: `${lead}${text}${tail}`, warnings };
}
