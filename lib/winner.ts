import { normalizeGuess, similarity } from "./similarity";
import type { TieHandling } from "./types";

export interface ScorablePrediction {
  guest_name: string;
  original_prediction: string;
  normalized_prediction: string;
  submitted_at: string;
}

export interface ScoredPrediction {
  guest_name: string;
  original_prediction: string;
  submitted_at: string;
  similarity: number; // 1 = exact match (fully case/whitespace-insensitive)
}

export type WinnerResultType = "EXACT" | "CLOSEST" | "NONE";

export interface WinnerSuggestion {
  resultType: WinnerResultType;
  suggested: ScoredPrediction[];
}

/**
 * Pure, side-effect-free winner calculation — used by both the live and
 * rehearsal winner/calculate API routes, and covered directly by
 * automated tests (see tests/winner.test.ts) with no database required.
 *
 * Matching rules:
 *  1. Normalize every prediction and the secret name the same way
 *     (lowercase, trimmed, internal whitespace collapsed, punctuation
 *     stripped) so "EMAYA", "emaya", "Emaya", "eMaYa", "  EMAYA  " are
 *     all treated as the exact same prediction.
 *  2. Any normalized exact match gets similarity = 1 and wins outright.
 *     - Multiple exact matches: resolved via `tieHandling`
 *       (ALL_EXACT_WINNERS by default, or EARLIEST_EXACT_SUBMISSION).
 *  3. If nobody matches exactly, the closest prediction(s) at or above
 *     `similarityThreshold` (normalized Levenshtein similarity) are
 *     suggested instead. Below the threshold, nothing is suggested —
 *     unrelated names never get treated as a meaningful "closest match"
 *     just because they share a letter or two.
 */
export function computeWinnerSuggestion(
  predictions: ScorablePrediction[],
  secretName: string,
  tieHandling: TieHandling,
  similarityThreshold: number
): WinnerSuggestion {
  const secretNorm = normalizeGuess(secretName);

  const scored: ScoredPrediction[] = predictions.map((p) => ({
    guest_name: p.guest_name,
    original_prediction: p.original_prediction,
    submitted_at: p.submitted_at,
    similarity: p.normalized_prediction === secretNorm ? 1 : similarity(p.normalized_prediction, secretNorm),
  }));

  const exactMatches = scored.filter((s) => s.similarity === 1);

  if (exactMatches.length > 0) {
    let winners = exactMatches;
    if (exactMatches.length > 1 && tieHandling === "EARLIEST_EXACT_SUBMISSION") {
      const earliest = exactMatches.reduce((a, b) => (a.submitted_at < b.submitted_at ? a : b));
      winners = [earliest];
    }
    return { resultType: "EXACT", suggested: winners };
  }

  const above = scored.filter((s) => s.similarity >= similarityThreshold);
  if (above.length === 0) {
    return { resultType: "NONE", suggested: [] };
  }
  const best = Math.max(...above.map((s) => s.similarity));
  const closest = above.filter((s) => s.similarity === best);

  return { resultType: "CLOSEST", suggested: closest };
}
