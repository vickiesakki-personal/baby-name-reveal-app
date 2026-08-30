import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { isOrganizerAuthed } from "@/lib/organizer-auth";
import { computeWinnerSuggestion } from "@/lib/winner";

const EVENT_ID = process.env.NEXT_PUBLIC_EVENT_ID!;

// Organizer-only preview of the suggested winner(s).
// Does NOT publish anything to guests — that only happens via /winner/announce.
export async function GET() {
  if (!isOrganizerAuthed()) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401 }
    );
  }

  const [
    { data: event, error: eventErr },
    { data: secret, error: secretErr },
    { data: predictions, error: predErr },
  ] = await Promise.all([
    supabaseAdmin
      .from("events")
      .select("state,tie_handling,similarity_threshold")
      .eq("id", EVENT_ID)
      .single(),

    supabaseAdmin
      .from("event_secret")
      .select("secret_name")
      .eq("event_id", EVENT_ID)
      .single(),

    supabaseAdmin
      .from("predictions")
      .select("*")
      .eq("event_id", EVENT_ID)
      .order("submitted_at", { ascending: true }),
  ]);

  if (eventErr || secretErr || predErr) {
    return NextResponse.json(
      { error: (eventErr || secretErr || predErr)!.message },
      { status: 500 }
    );
  }

  if (!["NAME_REVEALED", "WINNER_REVEALED"].includes(event.state)) {
    return NextResponse.json(
      {
        error: `Winner calculation is not available while event is in ${event.state} state.`,
      },
      { status: 409 }
    );
  }

  const result = computeWinnerSuggestion(
    predictions || [],
    secret.secret_name,
    event.tie_handling,
    event.similarity_threshold ?? 0.55
  );

  return NextResponse.json(result);
}