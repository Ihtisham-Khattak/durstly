import {
  SuggestionSchema,
  type Suggestion,
  type SuggestionCategory,
} from "./suggestions";
import type { LocalRuleId } from "./settings";

export interface SpellChecker {
  correct(word: string): boolean;
  suggest(word: string): string[];
  add?(word: string): unknown;
  remove?(word: string): unknown;
}

export interface AnalyzeOptions {
  text: string;
  editorId: string;
  revision: number;
  spellChecker: SpellChecker;
  personalDictionary?: ReadonlySet<string>;
  ignoredWords?: ReadonlySet<string>;
  disabledRules?: ReadonlySet<string>;
  maxSuggestions?: number;
}

interface WordToken {
  word: string;
  start: number;
  end: number;
}
interface ProtectedRange {
  start: number;
  end: number;
}

const commonTypos: Record<string, string[]> = {
  teh: ["the"],
  adn: ["and"],
  recieve: ["receive"],
  seperate: ["separate"],
  definately: ["definitely"],
  alot: ["a lot"],
};
const abbreviations = new Set([
  "etc",
  "eg",
  "ie",
  "mr",
  "mrs",
  "ms",
  "dr",
  "prof",
  "vs",
  "approx",
  "dept",
  "inc",
  "jr",
  "sr",
  "st",
]);
const wordPattern = /[\p{L}\p{M}]+(?:['’][\p{L}\p{M}]+)*/gu;
const protectedPattern =
  /```[\s\S]*?```|`[^`\n]+`|\b(?:https?:\/\/|www\.)[^\s<>()]+|[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}|(?:^|[\s([{])[@#][\p{L}\p{N}_-]+/giu;

function protectedRanges(text: string): ProtectedRange[] {
  const ranges: ProtectedRange[] = [];
  for (const match of text.matchAll(protectedPattern)) {
    const start = match.index ?? 0;
    ranges.push({ start, end: start + match[0].length });
  }
  return ranges;
}

function contains(
  ranges: readonly ProtectedRange[],
  start: number,
  end: number,
): boolean {
  return ranges.some((range) => start < range.end && end > range.start);
}

function tokenize(
  text: string,
  protectedText: readonly ProtectedRange[],
): WordToken[] {
  const words: WordToken[] = [];
  for (const match of text.matchAll(wordPattern)) {
    const word = match[0];
    const start = match.index ?? 0;
    const end = start + word.length;
    if (contains(protectedText, start, end)) continue;
    const before = text[start - 1] ?? "";
    const after = text[end] ?? "";
    if (/[\p{L}\p{N}_@#]/u.test(before) || /[\p{L}\p{N}_]/u.test(after))
      continue;
    if (/[A-Z]/.test(word.slice(1)) || /^[A-Z\d]+$/.test(word)) continue;
    words.push({ word, start, end });
  }
  return words;
}

function stableId(
  editorId: string,
  revision: number,
  category: SuggestionCategory,
  start: number,
): string {
  return `${editorId}:${revision}:${category}:${start}`;
}

function makeSuggestion(
  options: AnalyzeOptions,
  category: SuggestionCategory,
  start: number,
  end: number,
  replacement: string | undefined,
  explanation: string,
  source: "dictionary" | "rule",
  ruleId: LocalRuleId,
  confidence?: number,
): Suggestion {
  const original = options.text.slice(start, end);
  const value = {
    id: stableId(options.editorId, options.revision, category, start),
    editorId: options.editorId,
    revision: options.revision,
    category,
    severity:
      category === "spelling" || category === "grammar"
        ? ("medium" as const)
        : ("low" as const),
    start,
    end,
    original,
    replacements:
      replacement === undefined
        ? []
        : [{ text: replacement, label: replacement }],
    explanation,
    source,
    ruleId,
    ...(confidence === undefined ? {} : { confidence }),
  };
  return SuggestionSchema.parse(value);
}

export function analyzeText(options: AnalyzeOptions): Suggestion[] {
  const { text, spellChecker } = options;
  const maxSuggestions = options.maxSuggestions ?? 80;
  if (text.length === 0 || maxSuggestions <= 0) return [];
  const personal = new Set(
    [...(options.personalDictionary ?? [])].map((word) =>
      word.toLocaleLowerCase(),
    ),
  );
  const ignored = new Set(
    [...(options.ignoredWords ?? [])].map((word) => word.toLocaleLowerCase()),
  );
  const protectedText = protectedRanges(text);
  const suggestions: Suggestion[] = [];
  const add = (item: Suggestion) => {
    if (
      suggestions.length < maxSuggestions &&
      !options.disabledRules?.has(item.ruleId ?? "")
    )
      suggestions.push(item);
  };

  for (const word of tokenize(text, protectedText)) {
    const lower = word.word.toLocaleLowerCase();
    if (lower === "i" && word.word === "i") {
      add(
        makeSuggestion(
          options,
          "grammar",
          word.start,
          word.end,
          "I",
          "Capitalize the pronoun ‘I’.",
          "rule",
          "lowercase-i",
          0.97,
        ),
      );
      continue;
    }
    if (abbreviations.has(lower) || personal.has(lower) || ignored.has(lower))
      continue;
    const forced = commonTypos[lower];
    if (forced) {
      const replacement = restoreCase(forced[0]!, word.word);
      add(
        makeSuggestion(
          options,
          "spelling",
          word.start,
          word.end,
          replacement,
          "This is a common typing error.",
          "rule",
          "spelling",
          0.99,
        ),
      );
      continue;
    }
    if (!spellChecker.correct(word.word)) {
      const replacements = spellChecker
        .suggest(word.word)
        .slice(0, 5)
        .map((value) => restoreCase(value, word.word));
      add(
        makeSuggestion(
          options,
          "spelling",
          word.start,
          word.end,
          replacements[0],
          "Check the spelling of this word.",
          "dictionary",
          "spelling",
          replacements.length ? 0.85 : undefined,
        ),
      );
    }
  }

  const repeated = /\b([\p{L}][\p{L}'’]*)\s+\1\b/giu;
  for (const match of text.matchAll(repeated)) {
    const start = match.index ?? 0;
    const repeatedText = match[0];
    if (contains(protectedText, start, start + repeatedText.length)) continue;
    const first = match[1]!;
    add(
      makeSuggestion(
        options,
        "grammar",
        start,
        start + repeatedText.length,
        first,
        "This word appears twice in a row.",
        "rule",
        "repeated-word",
        0.99,
      ),
    );
  }

  for (const match of text.matchAll(/[ \t]{2,}/g)) {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    if (
      start === 0 ||
      end === text.length ||
      /\r|\n/.test(text.slice(Math.max(0, start - 1), end + 1)) ||
      contains(protectedText, start, end)
    )
      continue;
    add(
      makeSuggestion(
        options,
        "punctuation",
        start,
        end,
        " ",
        "Use one space between words.",
        "rule",
        "double-space",
        0.98,
      ),
    );
  }

  for (const match of text.matchAll(/([!?.,;:])\1+/g)) {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    if (contains(protectedText, start, end)) continue;
    add(
      makeSuggestion(
        options,
        "punctuation",
        start,
        end,
        match[1],
        "Use a single punctuation mark here.",
        "rule",
        "repeated-punctuation",
        0.96,
      ),
    );
  }

  for (const match of text.matchAll(/([,;:!?])(?=[\p{L}\p{N}])/gu)) {
    const markOffset = match.index ?? 0;
    const start = markOffset + 1;
    if (contains(protectedText, markOffset, start + 1)) continue;
    add(
      makeSuggestion(
        options,
        "punctuation",
        start,
        start,
        " ",
        "Add a space after this punctuation mark.",
        "rule",
        "missing-space",
        0.91,
      ),
    );
  }

  for (const match of text.matchAll(/(^|[.!?][\s\n]+)([\p{Ll}])/gu)) {
    const start = (match.index ?? 0) + match[1]!.length;
    const end = start + match[2]!.length;
    if (contains(protectedText, start, end)) continue;
    const misspelled = suggestions.find(
      (item) => item.start === start && item.category === "spelling",
    );
    if (misspelled) {
      misspelled.replacements = misspelled.replacements.map(({ text }) => {
        const capital = text.charAt(0).toLocaleUpperCase() + text.slice(1);
        return { text: capital, label: capital };
      });
      continue;
    }
    add(
      makeSuggestion(
        options,
        "grammar",
        start,
        end,
        match[2]!.toLocaleUpperCase(),
        "Capitalize the beginning of this sentence.",
        "rule",
        "sentence-capital",
        0.9,
      ),
    );
  }

  return suggestions
    .sort((a, b) => a.start - b.start || a.end - b.end)
    .slice(0, maxSuggestions);
}

function restoreCase(suggestion: string, original: string): string {
  if (original === original.toLocaleUpperCase())
    return suggestion.toLocaleUpperCase();
  if (original[0] === original[0]?.toLocaleUpperCase())
    return suggestion[0]!.toLocaleUpperCase() + suggestion.slice(1);
  return suggestion;
}
