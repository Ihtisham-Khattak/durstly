import type { Suggestion } from "./suggestions";

/**
 * Carries suggestions over to edited text: kept in place when the span still
 * matches, moved when the original now occurs exactly once, otherwise dropped.
 */
export function relocateSuggestions(
  suggestions: readonly Suggestion[],
  text: string,
  revision: number,
): Suggestion[] {
  return suggestions.flatMap((item) => {
    let start = item.start;
    if (text.slice(start, item.end) !== item.original) {
      start = text.indexOf(item.original);
      if (
        !item.original ||
        start < 0 ||
        text.indexOf(item.original, start + 1) >= 0
      )
        return [];
    }
    return [
      {
        ...item,
        id: `${item.editorId}:${revision}:${item.source}:${start}`,
        revision,
        start,
        end: start + item.original.length,
      },
    ];
  });
}
