import nspell from "nspell";
import aff from "../generated-dictionary/en.aff?raw";
import dic from "../generated-dictionary/en.dic?raw";
import type { SpellChecker } from "@clearwrite/core";

export function createSpellChecker(): SpellChecker {
  const checker = nspell({ aff, dic });
  return {
    correct: (word) => checker.correct(word),
    suggest: (word) => checker.suggest(word),
    add: (word) => checker.add(word),
    remove: (word) => checker.remove(word),
  };
}
