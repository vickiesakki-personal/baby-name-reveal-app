import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { isOrganizerAuthed } from "@/lib/organizer-auth";
import { REHEARSAL_EVENT_ID, assertRehearsalConfigured, SAMPLE_PREDICTIONS } from "@/lib/rehearsal";
import { normalizeGuess } from "@/lib/similarity";

// Rehearsal-only: seeds ~9 canned test guests (exact matches in
// different cases, near matches, and unrelated guesses). Idempotent —
// re-running it won't create duplicates, thanks to fixed sample ids
// and the (event_id, guest_id) unique constraint.
export async function POST() {
  if (!isOrganizerAuthed()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    assertRehearsalConfigured();
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }

  const rows = SAMPLE_PREDICTIONS.map((s) => ({
    event_id: REHEARSAL_EVENT_ID,
    guest_id: s.guestId,
    guest_name: s.guestName,
    original_prediction: s.prediction,
    normalized_prediction: normalizeGuess(s.prediction),
  }));

  const { error } = await supabaseAdmin
    .from("predictions")
    .upsert(rows, { onConflict: "event_id,guest_id" });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, count: rows.length });
}
