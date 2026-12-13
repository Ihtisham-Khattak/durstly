import {
  analyzeText,
  type EnglishVariety,
  type Settings,
  type SpellChecker,
  type Suggestion,
} from "@clearwrite/core";
import nspell from "nspell";

/** nspell suggestions are slow; cap new lookups per pass and remember them. */
const NEW_LOOKUPS_PER_PASS = 25;
const REMEMBERED_WORDS = 2_000;

export interface Dictionary {
  aff: string;
  dic: string;
}

export function createLocalAnalyzer(
  load: (variety: EnglishVariety) => Promise<Dictionary>,
) {
  let loaded:
    { variety: EnglishVariety; checker: Promise<SpellChecker> } | undefined;
  let lookups = 0;
  const build = async (variety: EnglishVariety): Promise<SpellChecker> => {
    const spell = nspell(await load(variety));
    const known = new Map<string, string[]>();
    return {
      correct: (word) => spell.correct(word),
      suggest: (word) => {
        const cached = known.get(word);
        if (cached) return cached;
        if (lookups >= NEW_LOOKUPS_PER_PASS) return [];
        lookups++;
        // Swapped letters are a common slip that nspell often misses.
        const swapped: string[] = [];
        for (let i = 0; i < word.length - 1; i++) {
          const next =
            word.slice(0, i) + word[i + 1]! + word[i]! + word.slice(i + 2);
          if (next !== word && spell.correct(next)) swapped.push(next);
        }
        const result = [...new Set([...swapped, ...spell.suggest(word)])];
        known.set(word, result);
        if (known.size > REMEMBERED_WORDS)
          known.delete(known.keys().next().value!);
        return result;
      },
    };
  };
  return async function analyze(
    input: { text: string; editorId: string; revision: number },
    settings: Settings,
  ): Promise<Suggestion[]> {
    if (loaded?.variety !== settings.variety) {
      const checker = build(settings.variety);
      loaded = { variety: settings.variety, checker };
      checker.catch(() => (loaded = undefined));
    }
    const spellChecker = await loaded.checker;
    lookups = 0;
    return analyzeText({
      ...input,
      spellChecker,
      personalDictionary: new Set(settings.personalDictionary),
      ignoredWords: new Set(settings.ignoredWords),
      disabledRules: new Set(settings.disabledRules),
    });
  };
}
