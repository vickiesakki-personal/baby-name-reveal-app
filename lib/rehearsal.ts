import "server-only";

// Deliberately NOT NEXT_PUBLIC_ — only ever read on the server, inside
// the auth-gated /api/organizer/rehearsal/* route handlers. The guest
// and display pages have no way to discover or reach this id.
export const REHEARSAL_EVENT_ID = process.env.REHEARSAL_EVENT_ID || "";

export function assertRehearsalConfigured() {
  if (!REHEARSAL_EVENT_ID) {
    throw new Error("REHEARSAL_EVENT_ID is not set in the server environment.");
  }
}

/**
 * ~9 canned sample guests for GENERATE SAMPLE PREDICTIONS, covering:
 * an exact uppercase match, an exact lowercase match, an exact
 * mixed-case match, several near matches, and a few clearly different
 * guesses — enough to rehearse both exact-match and closest-match logic.
 * guest_id values are fixed/deterministic so re-clicking the button is
 * idempotent (upsert) instead of creating duplicates.
 */
export const SAMPLE_PREDICTIONS: { guestId: string; guestName: string; prediction: string }[] = [
  { guestId: "sample-anitha", guestName: "Anitha", prediction: "EMAYA" },
  { guestId: "sample-karthik", guestName: "Karthik", prediction: "emaya" },
  { guestId: "sample-priya", guestName: "Priya", prediction: "Emaya" },
  { guestId: "sample-ravi", guestName: "Ravi", prediction: "EMAIA" },
  { guestId: "sample-meena", guestName: "Meena", prediction: "EMIYA" },
  { guestId: "sample-arun", guestName: "Arun", prediction: "MAYA" },
  { guestId: "sample-divya", guestName: "Divya", prediction: "EMAIYA" },
  { guestId: "sample-suresh", guestName: "Suresh", prediction: "AMAYA" },
  { guestId: "sample-lakshmi", guestName: "Lakshmi", prediction: "eMaYa" },
];
