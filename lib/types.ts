export type EventState =
  | "PREDICTIONS_OPEN"
  | "PREDICTIONS_LOCKED"
  | "REVEAL_PLAYING"
  | "NAME_REVEALED"
  | "WINNER_REVEALED";

export type TieHandling = "ALL_EXACT_WINNERS" | "EARLIEST_EXACT_SUBMISSION";

export interface EventRow {
  id: string;
  state: EventState;
  tie_handling: TieHandling;
  similarity_threshold: number;
  name_meaning: string | null;
  created_at: string;
  updated_at: string;
}

export interface PredictionRow {
  id: string;
  event_id: string;
  guest_id: string;
  guest_name: string;
  original_prediction: string;
  normalized_prediction: string;
  submitted_at: string;
}

export interface WinnerEntry {
  guest_name: string;
  original_prediction: string;
  similarity: number; // 1 for exact matches
}

export interface WinnerRow {
  id: string;
  event_id: string;
  result_type: "EXACT" | "CLOSEST";
  winners: WinnerEntry[];
  announced_at: string;
}
