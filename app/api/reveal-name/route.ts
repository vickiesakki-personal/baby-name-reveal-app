import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";

const EVENT_ID = process.env.NEXT_PUBLIC_EVENT_ID!;

// The ONLY endpoint that can ever return the secret name.
// It re-checks the event's current state on every single request,
// server-side, straight from the database — so the name is
// physically impossible to obtain (via page source, DevTools,
// network tab, etc.) until the organizer has moved the event
// state to NAME_REVEALED or later.
export async function GET() {
  const { data: event, error } = await supabaseAdmin
    .from("events")
    .select("state,name_meaning")
    .eq("id", EVENT_ID)
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  if (event.state !== "NAME_REVEALED" && event.state !== "WINNER_REVEALED") {
    return NextResponse.json({ error: "Not revealed yet." }, { status: 403 });
  }

  const { data: secret, error: secretErr } = await supabaseAdmin
    .from("event_secret")
    .select("secret_name")
    .eq("event_id", EVENT_ID)
    .single();

  if (secretErr) return NextResponse.json({ error: secretErr.message }, { status: 500 });

  return NextResponse.json({ name: secret.secret_name, meaning: event.name_meaning || "" });
}
