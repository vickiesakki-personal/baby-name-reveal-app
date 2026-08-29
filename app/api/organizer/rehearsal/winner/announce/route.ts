import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { isOrganizerAuthed } from "@/lib/organizer-auth";
import { REHEARSAL_EVENT_ID, assertRehearsalConfigured } from "@/lib/rehearsal";

export async function POST(req: Request) {
  if (!isOrganizerAuthed()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    assertRehearsalConfigured();
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }

  const body = await req.json();
  const resultType: "EXACT" | "CLOSEST" = body.resultType;
  const winners = body.winners;
  if (!resultType || !Array.isArray(winners) || winners.length === 0) {
    return NextResponse.json({ error: "Missing winner selection." }, { status: 400 });
  }

  const { error: insertErr } = await supabaseAdmin.from("winners").insert({
    event_id: REHEARSAL_EVENT_ID,
    result_type: resultType,
    winners,
  });
  if (insertErr) return NextResponse.json({ error: insertErr.message }, { status: 500 });

  const { error: updateErr } = await supabaseAdmin
    .from("events")
    .update({ state: "WINNER_REVEALED", updated_at: new Date().toISOString() })
    .eq("id", REHEARSAL_EVENT_ID);
  if (updateErr) return NextResponse.json({ error: updateErr.message }, { status: 500 });

  return NextResponse.json({ ok: true });
}
