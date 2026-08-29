import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { isOrganizerAuthed } from "@/lib/organizer-auth";
import { REHEARSAL_EVENT_ID, assertRehearsalConfigured } from "@/lib/rehearsal";

// Organizer-triggered (rehearsal has no public display auto-calling this).
export async function POST() {
  if (!isOrganizerAuthed()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    assertRehearsalConfigured();
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }

  const { error } = await supabaseAdmin
    .from("events")
    .update({ state: "NAME_REVEALED", updated_at: new Date().toISOString() })
    .eq("id", REHEARSAL_EVENT_ID)
    .eq("state", "REVEAL_PLAYING");

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
