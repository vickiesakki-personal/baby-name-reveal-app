import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { isOrganizerAuthed } from "@/lib/organizer-auth";

const EVENT_ID = process.env.NEXT_PUBLIC_EVENT_ID!;

// Publishes the final winner(s) chosen by the organizer.
export async function POST(req: Request) {
  if (!isOrganizerAuthed()) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401 }
    );
  }

  const body = await req.json().catch(() => ({}));

  const resultType = body.resultType;
  const winners = body.winners;

  if (
    !["EXACT", "CLOSEST"].includes(resultType) ||
    !Array.isArray(winners) ||
    winners.length === 0
  ) {
    return NextResponse.json(
      { error: "Missing or invalid winner selection." },
      { status: 400 }
    );
  }

  // Winner should only be announced after the baby's name is revealed.
  const { data: event, error: eventErr } = await supabaseAdmin
    .from("events")
    .select("id, state")
    .eq("id", EVENT_ID)
    .maybeSingle();

  if (eventErr) {
    return NextResponse.json(
      { error: eventErr.message },
      { status: 500 }
    );
  }

  if (!event) {
    return NextResponse.json(
      { error: "Live event was not found." },
      { status: 404 }
    );
  }

  if (event.state !== "NAME_REVEALED") {
    return NextResponse.json(
      {
        error: `Winner cannot be announced while event is in ${event.state} state.`,
      },
      { status: 409 }
    );
  }

  const { error: insertErr } = await supabaseAdmin
    .from("winners")
    .insert({
      event_id: EVENT_ID,
      result_type: resultType,
      winners,
    });

  if (insertErr) {
    return NextResponse.json(
      { error: insertErr.message },
      { status: 500 }
    );
  }

  const { data: updatedEvent, error: updateErr } = await supabaseAdmin
    .from("events")
    .update({
      state: "WINNER_REVEALED",
      updated_at: new Date().toISOString(),
    })
    .eq("id", EVENT_ID)
    .eq("state", "NAME_REVEALED")
    .select("id, state")
    .maybeSingle();

  if (updateErr) {
    return NextResponse.json(
      { error: updateErr.message },
      { status: 500 }
    );
  }

  if (!updatedEvent) {
    return NextResponse.json(
      {
        error: "Winner was saved, but event state could not be changed to WINNER_REVEALED.",
      },
      { status: 409 }
    );
  }

  return NextResponse.json({
    ok: true,
    event: updatedEvent,
  });
}