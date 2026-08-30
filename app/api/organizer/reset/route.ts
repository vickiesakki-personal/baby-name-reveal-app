import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { isOrganizerAuthed } from "@/lib/organizer-auth";

const EVENT_ID = process.env.NEXT_PUBLIC_EVENT_ID!;

export async function POST(req: Request) {
  if (!isOrganizerAuthed()) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401 }
    );
  }

  const body = await req.json().catch(() => ({}));

  if (body.confirm !== "RESET LIVE EVENT") {
    return NextResponse.json(
      { error: 'Type "RESET LIVE EVENT" to confirm.' },
      { status: 400 }
    );
  }

  // Remove any previously announced winners.
  const { error: winnerDeleteErr } = await supabaseAdmin
    .from("winners")
    .delete()
    .eq("event_id", EVENT_ID);

  if (winnerDeleteErr) {
    return NextResponse.json(
      { error: winnerDeleteErr.message },
      { status: 500 }
    );
  }

  // Remove all guest predictions.
  const { error: predictionDeleteErr } = await supabaseAdmin
    .from("predictions")
    .delete()
    .eq("event_id", EVENT_ID);

  if (predictionDeleteErr) {
    return NextResponse.json(
      { error: predictionDeleteErr.message },
      { status: 500 }
    );
  }

  // Return the live event to its starting state.
  const { data, error: eventUpdateErr } = await supabaseAdmin
    .from("events")
    .update({
      state: "PREDICTIONS_OPEN",
      updated_at: new Date().toISOString(),
    })
    .eq("id", EVENT_ID)
    .select("id, state")
    .maybeSingle();

  if (eventUpdateErr) {
    return NextResponse.json(
      { error: eventUpdateErr.message },
      { status: 500 }
    );
  }

  if (!data) {
    return NextResponse.json(
      { error: "Live event was not found or could not be reset." },
      { status: 500 }
    );
  }

  return NextResponse.json({
    ok: true,
    event: data,
  });
}