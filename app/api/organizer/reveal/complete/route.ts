import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { isOrganizerAuthed } from "@/lib/organizer-auth";

const EVENT_ID = process.env.NEXT_PUBLIC_EVENT_ID!;

// Called either automatically when the video ends on the display screen,
// or manually by the organizer as a fallback. Moves state to NAME_REVEALED,
// which is what unlocks /api/reveal-name for everyone.
export async function POST() {
  const { error } = await supabaseAdmin
    .from("events")
    .update({ state: "NAME_REVEALED", updated_at: new Date().toISOString() })
    .eq("id", EVENT_ID)
    .eq("state", "REVEAL_PLAYING");

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
