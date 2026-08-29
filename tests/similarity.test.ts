import { describe, it, expect } from "vitest";
import { normalizeGuess, similarity } from "../lib/similarity";

describe("normalizeGuess — case-insensitive, whitespace-safe normalization", () => {
  it("treats every case variation of EMAYA as identical", () => {
    const variants = ["EMAYA", "emaya", "Emaya", "eMaYa", "EmAyA"];
    const normalized = variants.map(normalizeGuess);
    expect(new Set(normalized).size).toBe(1);
    expect(normalized[0]).toBe("emaya");
  });

  it("trims leading and trailing whitespace", () => {
    expect(normalizeGuess("  EMAYA  ")).toBe("emaya");
    expect(normalizeGuess("   Emaya   ")).toBe("emaya");
  });

  it("collapses repeated internal whitespace into a single space", () => {
    expect(normalizeGuess("Anu   Priya")).toBe("anu priya");
    expect(normalizeGuess("Anu\t\tPriya")).toBe("anu priya");
  });

  it("does NOT remove legitimate internal spaces (no over-normalization)", () => {
    expect(normalizeGuess("Anu Priya")).not.toBe("anupriya");
    expect(normalizeGuess("Anu Priya")).toBe("anu priya");
  });

  it("strips punctuation but keeps letters/numbers/spaces", () => {
    expect(normalizeGuess("Emaya!")).toBe("emaya");
    expect(normalizeGuess("Emaya?")).toBe("emaya");
    expect(normalizeGuess("E-maya")).toBe("emaya");
  });

  it("combined worst case still normalizes correctly", () => {
    expect(normalizeGuess("   EmAyA  ")).toBe("emaya");
  });
});

describe("similarity — case-insensitive Levenshtein matching", () => {
  it("gives identical similarity scores regardless of case", () => {
    const a = similarity("EMAIA", "EMAYA");
    const b = similarity("emaia", "emaya");
    const c = similarity("Emaia", "Emaya");
    expect(a).toBeCloseTo(b, 10);
    expect(b).toBeCloseTo(c, 10);
  });

  it("scores an exact case-insensitive match as 1", () => {
    expect(similarity("EMAYA", "emaya")).toBe(1);
    expect(similarity("  EMAYA  ", "Emaya")).toBe(1);
    expect(similarity("eMaYa", "EMAYA")).toBe(1);
  });

  it("scores near-misses below 1 but reasonably high", () => {
    const s = similarity("EMAIA", "EMAYA");
    expect(s).toBeGreaterThan(0.7);
    expect(s).toBeLessThan(1);
  });

  it("does not treat unrelated names as meaningfully close", () => {
    const s = similarity("Suresh", "EMAYA");
    expect(s).toBeLessThan(0.4);
  });
});
