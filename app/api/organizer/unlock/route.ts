import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { isOrganizerAuthed } from "@/lib/organizer-auth";

const EVENT_ID = process.env.NEXT_PUBLIC_EVENT_ID!;

export async function POST(req: Request) {
  if (!isOrganizerAuthed()) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401 }
    );
  }

  const body = await req.json().catch(() => ({}));

  if (!body.confirm) {
    return NextResponse.json(
      { error: "Confirmation required to reopen predictions." },
      { status: 400 }
    );
  }

  const { data, error } = await supabaseAdmin
    .from("events")
    .update({
      state: "PREDICTIONS_OPEN",
      updated_at: new Date().toISOString(),
    })
    .eq("id", EVENT_ID)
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
      { error: "Live event row was not found or updated." },
      { status: 500 }
    );
  }

  return NextResponse.json({
    ok: true,
    event: data,
  });
}