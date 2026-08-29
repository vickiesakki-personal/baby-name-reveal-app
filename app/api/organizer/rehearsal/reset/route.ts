import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { isOrganizerAuthed } from "@/lib/organizer-auth";
import { REHEARSAL_EVENT_ID, assertRehearsalConfigured } from "@/lib/rehearsal";

// Wipes ONLY rehearsal predictions/winners and reopens rehearsal
// predictions. Filtered strictly by REHEARSAL_EVENT_ID throughout, so
// this can never touch a row belonging to the live event.
export async function POST(req: Request) {
  if (!isOrganizerAuthed()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    assertRehearsalConfigured();
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
  const body = await req.json().catch(() => ({}));
  if (!body.confirm) {
    return NextResponse.json({ error: "Confirmation required to reset rehearsal data." }, { status: 400 });
  }

  await supabaseAdmin.from("winners").delete().eq("event_id", REHEARSAL_EVENT_ID);
  await supabaseAdmin.from("predictions").delete().eq("event_id", REHEARSAL_EVENT_ID);
  const { error } = await supabaseAdmin
    .from("events")
    .update({ state: "PREDICTIONS_OPEN", updated_at: new Date().toISOString() })
    .eq("id", REHEARSAL_EVENT_ID);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
