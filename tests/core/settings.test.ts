import { describe, expect, it } from "vitest";
import {
  analyzeText,
  containsPaymentNumber,
  isSensitiveHost,
  parseSettings,
  relocateSuggestions,
  shouldCheckSite,
} from "../../packages/core/src";

describe("settings and site policy", () => {
  it("does not check disabled sites or when global checking is paused", () => {
    const base = { enabled: true, disabledSites: ["example.test"] };
    expect(shouldCheckSite(base, "example.test")).toBe(false);
    expect(shouldCheckSite(base, "other.test")).toBe(true);
    expect(shouldCheckSite({ ...base, enabled: false }, "other.test")).toBe(
      false,
    );
  });
  it("replaces only the invalid field with its default", () => {
    const settings = parseSettings({
      theme: "neon",
      personalDictionary: ["keep"],
    });
    expect(settings.theme).toBe("system");
    expect(settings.personalDictionary).toEqual(["keep"]);
    expect(parseSettings("garbage").enabled).toBe(true);
  });
  it("refuses sensitive hosts without matching lookalikes", () => {
    for (const host of [
      "paypal.com",
      "www.paypal.com",
      "vault.bitwarden.com",
      "online-bank.example.bank",
      "netbanking.example.in",
      "accounts.google.com",
    ])
      expect(isSensitiveHost(host), host).toBe(true);
    for (const host of ["mail.google.com", "notpaypal.com", "bankside.org"])
      expect(isSensitiveHost(host), host).toBe(false);
  });
  it("detects card numbers but not ordinary figures", () => {
    expect(containsPaymentNumber("pay 4111 1111 1111 1111 now")).toBe(true);
    expect(containsPaymentNumber("order 1234567890123456")).toBe(false);
    expect(containsPaymentNumber("call +44 20 7946 0958")).toBe(false);
  });
});

const checker = {
  correct: (word: string) => !["teh", "wrold"].includes(word.toLowerCase()),
  suggest: () => ["the"],
};
const analyze = (text: string, disabledRules: string[] = []) =>
  analyzeText({
    text,
    editorId: "e",
    revision: 1,
    spellChecker: checker,
    disabledRules: new Set(disabledRules),
  });

describe("rules and suggestion tracking", () => {
  it("merges sentence capitalisation into a typo on the same word", () => {
    const found = analyze("teh end");
    expect(found).toHaveLength(1);
    expect(found[0]?.replacements[0]?.text).toBe("The");
  });
  it("omits rules the user turned off", () => {
    expect(analyze("Ok  ok")).not.toEqual([]);
    expect(analyze("Ok  ok", ["double-space", "repeated-word"])).toEqual([]);
  });
  it("moves, keeps or drops suggestions as text changes", () => {
    const list = analyze("A teh cat");
    expect(relocateSuggestions(list, "Now: A teh cat", 2)[0]).toMatchObject({
      start: 7,
      revision: 2,
    });
    expect(relocateSuggestions(list, "A the cat", 2)).toEqual([]);
    expect(relocateSuggestions(list, "teh A teh", 2)).toEqual([]);
  });
});
