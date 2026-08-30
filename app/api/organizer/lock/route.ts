import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { isOrganizerAuthed } from "@/lib/organizer-auth";

const EVENT_ID = process.env.NEXT_PUBLIC_EVENT_ID!;

export async function POST() {
  if (!isOrganizerAuthed()) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401 }
    );
  }

  const { data, error } = await supabaseAdmin
    .from("events")
    .update({
      state: "PREDICTIONS_LOCKED",
      updated_at: new Date().toISOString(),
    })
    .eq("id", EVENT_ID)
    .eq("state", "PREDICTIONS_OPEN")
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
        error: "Event was not locked. It may no longer be in PREDICTIONS_OPEN state.",
      },
      { status: 409 }
    );
  }

  return NextResponse.json({
    ok: true,
    event: data,
  });
}