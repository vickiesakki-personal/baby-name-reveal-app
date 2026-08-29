import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { isOrganizerAuthed } from "@/lib/organizer-auth";
import { computeWinnerSuggestion } from "@/lib/winner";
import { REHEARSAL_EVENT_ID, assertRehearsalConfigured } from "@/lib/rehearsal";

export async function GET() {
  if (!isOrganizerAuthed()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    assertRehearsalConfigured();
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }

  const [{ data: event, error: eventErr }, { data: secret, error: secretErr }, { data: predictions, error: predErr }] =
    await Promise.all([
      supabaseAdmin.from("events").select("tie_handling,similarity_threshold").eq("id", REHEARSAL_EVENT_ID).single(),
      supabaseAdmin.from("event_secret").select("secret_name").eq("event_id", REHEARSAL_EVENT_ID).single(),
      supabaseAdmin.from("predictions").select("*").eq("event_id", REHEARSAL_EVENT_ID).order("submitted_at", { ascending: true }),
    ]);

  if (eventErr || secretErr || predErr) {
    return NextResponse.json({ error: (eventErr || secretErr || predErr)!.message }, { status: 500 });
  }

  const result = computeWinnerSuggestion(
    predictions || [],
    secret.secret_name,
    event.tie_handling,
    event.similarity_threshold ?? 0.55
  );

  return NextResponse.json(result);
}
