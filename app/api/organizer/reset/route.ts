import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { isOrganizerAuthed } from "@/lib/organizer-auth";

const EVENT_ID = process.env.NEXT_PUBLIC_EVENT_ID!;

export async function POST(req: Request) {
  if (!isOrganizerAuthed()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  if (body.confirm !== "RESET LIVE EVENT") {
    return NextResponse.json({ error: 'Type "RESET LIVE EVENT" to confirm.' }, { status: 400 });
  }

  await supabaseAdmin.from("winners").delete().eq("event_id", EVENT_ID);
  await supabaseAdmin.from("predictions").delete().eq("event_id", EVENT_ID);
  const { error } = await supabaseAdmin
    .from("events")
    .update({ state: "PREDICTIONS_OPEN", updated_at: new Date().toISOString() })
    .eq("id", EVENT_ID);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
