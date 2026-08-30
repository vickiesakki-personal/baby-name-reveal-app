import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";

const EVENT_ID = process.env.NEXT_PUBLIC_EVENT_ID!;

// Called automatically when the reveal video ends on the display screen.
// Moves the event from REVEAL_PLAYING to NAME_REVEALED.
export async function POST() {
  const { data, error } = await supabaseAdmin
    .from("events")
    .update({
      state: "NAME_REVEALED",
      updated_at: new Date().toISOString(),
    })
    .eq("id", EVENT_ID)
    .eq("state", "REVEAL_PLAYING")
    .select("id, state")
    .maybeSingle();

  if (error) {
    return NextResponse.json(
      { error: error.message },
      { status: 500 }
    );
  }

  if (!data) {
    return NextResponse.json(
      {
        error: "Reveal could not be completed. Event may no longer be in REVEAL_PLAYING state.",
      },
      { status: 409 }
    );
  }

  return NextResponse.json({
    ok: true,
    event: data,
  });
}