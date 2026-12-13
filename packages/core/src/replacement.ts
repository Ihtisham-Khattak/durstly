import {
  isSuggestionCurrent,
  nonOverlappingSuggestions,
  type Suggestion,
} from "./suggestions";

export interface AppliedEdit {
  start: number;
  end: number;
  original: string;
  replacement: string;
  suggestionId: string;
}
export interface ReplaceResult {
  text: string;
  applied: AppliedEdit[];
  rejected: Suggestion[];
}

export function applySuggestion(
  text: string,
  revision: number,
  suggestion: Suggestion,
  replacement = suggestion.replacements[0]?.text,
): ReplaceResult | null {
  if (
    replacement === undefined ||
    !isSuggestionCurrent(text, revision, suggestion)
  )
    return null;
  return {
    text:
      text.slice(0, suggestion.start) +
      replacement +
      text.slice(suggestion.end),
    applied: [
      {
        start: suggestion.start,
        end: suggestion.end,
        original: suggestion.original,
        replacement,
        suggestionId: suggestion.id,
      },
    ],
    rejected: [],
  };
}

export function applyFixAll(
  text: string,
  revision: number,
  suggestions: readonly Suggestion[],
): ReplaceResult {
  const valid = suggestions.filter(
    (item) =>
      isSuggestionCurrent(text, revision, item) &&
      item.replacements[0] !== undefined,
  );
  const nonOverlapping = nonOverlappingSuggestions(valid);
  const acceptedIds = new Set(nonOverlapping.map((item) => item.id));
  const rejected = suggestions.filter((item) => !acceptedIds.has(item.id));
  const applied: AppliedEdit[] = [];
  let result = text;
  for (const suggestion of [...nonOverlapping].sort(
    (a, b) => b.start - a.start || b.end - a.end,
  )) {
    const replacement = suggestion.replacements[0]!.text;
    result =
      result.slice(0, suggestion.start) +
      replacement +
      result.slice(suggestion.end);
    applied.push({
      start: suggestion.start,
      end: suggestion.end,
      original: suggestion.original,
      replacement,
      suggestionId: suggestion.id,
    });
  }
  return { text: result, applied, rejected };
}

export function undoEdit(text: string, edit: AppliedEdit): string | null {
  const after = edit.replacement;
  const end = edit.start + after.length;
  if (
    edit.start < 0 ||
    end > text.length ||
    text.slice(edit.start, end) !== after
  )
    return null;
  return text.slice(0, edit.start) + edit.original + text.slice(end);
}
