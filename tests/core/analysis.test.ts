import { describe, expect, it } from "vitest";
import {
  analyzeText,
  applyFixAll,
  applySuggestion,
  undoEdit,
  type SpellChecker,
} from "../../packages/core/src/index";
const checker: SpellChecker = {
  correct: (word) => !["mispelled"].includes(word.toLowerCase()),
  suggest: () => ["misspelled"],
};
function analyze(text: string, revision = 2) {
  return analyzeText({
    text,
    editorId: "test",
    revision,
    spellChecker: checker,
  });
}
describe("local text analysis and replacement", () => {
  it("finds typos and repeated words with UTF-16 offsets around emoji", () => {
    const text = "😀 teh teh";
    const suggestions = analyze(text);
    expect(
      suggestions.some((item) => item.original === "teh" && item.start === 3),
    ).toBe(true);
    expect(
      suggestions.some(
        (item) => item.category === "grammar" && item.original === "teh teh",
      ),
    ).toBe(true);
  });
  it("ignores URL, email, code, identifiers, usernames, hashtags and abbreviations", () => {
    expect(
      analyze(
        "https://mispelled.example a@mispelled.example `mispelled` foo_mispelled @mispelled #mispelled etc",
      ),
    ).toEqual([]);
  });
  it("respects personal and ignored dictionaries", () => {
    const results = analyzeText({
      text: "A mispelled",
      editorId: "x",
      revision: 1,
      spellChecker: checker,
      personalDictionary: new Set(["mispelled"]),
    });
    expect(
      results.some((item) => item.original.toLowerCase() === "mispelled"),
    ).toBe(false);
  });
  it("rejects stale suggestions and supports fix all and guarded undo", () => {
    const text = "teh  cat";
    const list = analyze(text);
    const typo = list.find((item) => item.original === "teh")!;
    expect(applySuggestion("the  cat", 2, typo)).toBeNull();
    const fixed = applyFixAll(text, 2, list);
    // The typo opens the sentence, so its fix is capitalised too.
    expect(fixed.text).toBe("The cat");
    expect(undoEdit("The cat", fixed.applied[0]!)).toBe("The  cat");
    expect(undoEdit("changed", fixed.applied[0]!)).toBeNull();
  });
});
