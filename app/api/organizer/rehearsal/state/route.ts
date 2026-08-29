import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { isOrganizerAuthed } from "@/lib/organizer-auth";
import { REHEARSAL_EVENT_ID, assertRehearsalConfigured } from "@/lib/rehearsal";

// Returns everything the rehearsal panel needs in one call: current
// rehearsal state, its predictions, and its winner (if announced).
// Auth-gated — rehearsal data is organizer-only, it never reaches the
// public guest/display screens.
export async function GET() {
  if (!isOrganizerAuthed()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    assertRehearsalConfigured();
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }

  const [{ data: event, error: eventErr }, { data: predictions, error: predErr }, { data: winner }] = await Promise.all([
    supabaseAdmin.from("events").select("*").eq("id", REHEARSAL_EVENT_ID).maybeSingle(),
    supabaseAdmin
      .from("predictions")
      .select("*")
      .eq("event_id", REHEARSAL_EVENT_ID)
      .order("submitted_at", { ascending: false }),
    supabaseAdmin.from("winners").select("*").eq("event_id", REHEARSAL_EVENT_ID).limit(1).maybeSingle(),
  ]);

  if (eventErr || predErr) {
    return NextResponse.json({ error: (eventErr || predErr)!.message }, { status: 500 });
  }
  if (!event) {
    return NextResponse.json({ error: "Rehearsal event not found. Run supabase/schema.sql's rehearsal seed block." }, { status: 500 });
  }

  // Only surface the rehearsal secret to this already-authenticated
  // organizer request, and only once the rehearsal state has actually
  // reached NAME_REVEALED/WINNER_REVEALED — mirroring the exact same
  // state-gated pattern used by the public /api/reveal-name endpoint.
  let reveal: { name: string; meaning: string } | null = null;
  if (event.state === "NAME_REVEALED" || event.state === "WINNER_REVEALED") {
    const { data: secret } = await supabaseAdmin
      .from("event_secret")
      .select("secret_name")
      .eq("event_id", REHEARSAL_EVENT_ID)
      .single();
    if (secret) reveal = { name: secret.secret_name, meaning: event.name_meaning || "" };
  }

  return NextResponse.json({ event, predictions: predictions || [], winner: winner || null, reveal });
}
