import { describe, it, expect } from "vitest";
import { computeWinnerSuggestion, type ScorablePrediction } from "../lib/winner";
import { normalizeGuess } from "../lib/similarity";

function pred(guest_name: string, original_prediction: string, submitted_at: string): ScorablePrediction {
  return {
    guest_name,
    original_prediction,
    normalized_prediction: normalizeGuess(original_prediction),
    submitted_at,
  };
}

const SECRET = "EMAYA";

describe("computeWinnerSuggestion — exact match, case-insensitive", () => {
  it("finds a single exact match regardless of case/whitespace", () => {
    const predictions = [
      pred("Anitha", "EMAYA", "2026-01-01T10:00:00Z"),
      pred("Karthik", "MAYA", "2026-01-01T10:01:00Z"),
    ];
    const result = computeWinnerSuggestion(predictions, SECRET, "ALL_EXACT_WINNERS", 0.55);
    expect(result.resultType).toBe("EXACT");
    expect(result.suggested).toHaveLength(1);
    expect(result.suggested[0].guest_name).toBe("Anitha");
    expect(result.suggested[0].similarity).toBe(1);
  });

  it("treats EMAYA / emaya / Emaya / eMaYa / '  EMAYA  ' as the same exact match", () => {
    const predictions = [
      pred("A", "EMAYA", "2026-01-01T10:00:00Z"),
      pred("B", "emaya", "2026-01-01T10:01:00Z"),
      pred("C", "Emaya", "2026-01-01T10:02:00Z"),
      pred("D", "eMaYa", "2026-01-01T10:03:00Z"),
      pred("E", "  EMAYA  ", "2026-01-01T10:04:00Z"),
    ];
    const result = computeWinnerSuggestion(predictions, SECRET, "ALL_EXACT_WINNERS", 0.55);
    expect(result.resultType).toBe("EXACT");
    expect(result.suggested).toHaveLength(5);
    expect(result.suggested.every((s) => s.similarity === 1)).toBe(true);
  });

  it("preserves each guest's original spelling/casing for display", () => {
    const predictions = [pred("Priya", "eMaYa", "2026-01-01T10:00:00Z")];
    const result = computeWinnerSuggestion(predictions, SECRET, "ALL_EXACT_WINNERS", 0.55);
    expect(result.suggested[0].original_prediction).toBe("eMaYa");
  });
});

describe("computeWinnerSuggestion — tie handling", () => {
  const multiExact = [
    pred("Anitha", "EMAYA", "2026-01-01T10:02:00Z"),
    pred("Priya", "Emaya", "2026-01-01T10:00:00Z"), // earliest
    pred("Karthik", "emaya", "2026-01-01T10:05:00Z"),
  ];

  it("ALL_EXACT_WINNERS (default) returns every exact match", () => {
    const result = computeWinnerSuggestion(multiExact, SECRET, "ALL_EXACT_WINNERS", 0.55);
    expect(result.resultType).toBe("EXACT");
    expect(result.suggested).toHaveLength(3);
  });

  it("EARLIEST_EXACT_SUBMISSION returns only the earliest submitter", () => {
    const result = computeWinnerSuggestion(multiExact, SECRET, "EARLIEST_EXACT_SUBMISSION", 0.55);
    expect(result.resultType).toBe("EXACT");
    expect(result.suggested).toHaveLength(1);
    expect(result.suggested[0].guest_name).toBe("Priya");
  });

  it("never randomly picks among exact winners", () => {
    // Run several times — result must be deterministic, not random.
    const runs = Array.from({ length: 5 }, () =>
      computeWinnerSuggestion(multiExact, SECRET, "EARLIEST_EXACT_SUBMISSION", 0.55).suggested[0].guest_name
    );
    expect(new Set(runs).size).toBe(1);
    expect(runs[0]).toBe("Priya");
  });
});

describe("computeWinnerSuggestion — closest-match fallback", () => {
  it("falls back to closest match (case-insensitively) when nobody is exact", () => {
    const predictions = [
      pred("Ravi", "EMAIA", "2026-01-01T10:00:00Z"),
      pred("Meena", "emiya", "2026-01-01T10:01:00Z"),
      pred("Arun", "maya", "2026-01-01T10:02:00Z"),
    ];
    const result = computeWinnerSuggestion(predictions, SECRET, "ALL_EXACT_WINNERS", 0.55);
    expect(result.resultType).toBe("CLOSEST");
    expect(result.suggested.length).toBeGreaterThan(0);
    expect(result.suggested.every((s) => s.similarity < 1)).toBe(true);
  });

  it("gives EMAIA/emaia/Emaia the same similarity score against the secret", () => {
    const predictions = [
      pred("A", "EMAIA", "2026-01-01T10:00:00Z"),
      pred("B", "emaia", "2026-01-01T10:01:00Z"),
      pred("C", "Emaia", "2026-01-01T10:02:00Z"),
    ];
    const result = computeWinnerSuggestion(predictions, SECRET, "ALL_EXACT_WINNERS", 0.55);
    const scores = result.suggested.map((s) => s.similarity);
    expect(new Set(scores).size).toBe(1);
  });

  it("respects the similarity threshold — unrelated names are excluded, not force-ranked", () => {
    const predictions = [pred("Suresh", "Bob", "2026-01-01T10:00:00Z")];
    const result = computeWinnerSuggestion(predictions, SECRET, "ALL_EXACT_WINNERS", 0.55);
    expect(result.resultType).toBe("NONE");
    expect(result.suggested).toHaveLength(0);
  });

  it("returns NONE (not a forced pick) when no predictions exist", () => {
    const result = computeWinnerSuggestion([], SECRET, "ALL_EXACT_WINNERS", 0.55);
    expect(result.resultType).toBe("NONE");
  });

  it("a lower threshold surfaces more borderline candidates", () => {
    const predictions = [pred("Divya", "EMAIYA", "2026-01-01T10:00:00Z")];
    const strict = computeWinnerSuggestion(predictions, SECRET, "ALL_EXACT_WINNERS", 0.95);
    const lenient = computeWinnerSuggestion(predictions, SECRET, "ALL_EXACT_WINNERS", 0.3);
    expect(strict.resultType).toBe("NONE");
    expect(lenient.resultType).toBe("CLOSEST");
  });
});

describe("computeWinnerSuggestion — exact match always wins over closest", () => {
  it("prioritizes any exact match over a higher volume of near-misses", () => {
    const predictions = [
      pred("NearA", "EMAIA", "2026-01-01T10:00:00Z"),
      pred("NearB", "EMAIYA", "2026-01-01T10:01:00Z"),
      pred("ExactC", "  emaya  ", "2026-01-01T10:02:00Z"),
    ];
    const result = computeWinnerSuggestion(predictions, SECRET, "ALL_EXACT_WINNERS", 0.55);
    expect(result.resultType).toBe("EXACT");
    expect(result.suggested).toHaveLength(1);
    expect(result.suggested[0].guest_name).toBe("ExactC");
  });
});
