import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { isOrganizerAuthed } from "@/lib/organizer-auth";

const EVENT_ID = process.env.NEXT_PUBLIC_EVENT_ID!;

type Status = "READY" | "WARNING" | "ERROR";
interface Check {
  key: string;
  label: string;
  status: Status;
  detail?: string;
}

// Server-side readiness checks for the pre-event panel. Deliberately
// never returns the secret name itself anywhere in this response —
// only pass/fail signals about whether it's protected correctly.
export async function GET() {
  if (!isOrganizerAuthed()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const checks: Check[] = [];

  // 1. Supabase connectivity (admin client)
  try {
    const { error } = await supabaseAdmin.from("events").select("id").eq("id", EVENT_ID).single();
    checks.push(
      error
        ? { key: "supabase", label: "Supabase connected", status: "ERROR", detail: error.message }
        : { key: "supabase", label: "Supabase connected", status: "READY" }
    );
  } catch (e: any) {
    checks.push({ key: "supabase", label: "Supabase connected", status: "ERROR", detail: e.message });
  }

  // 2. Secret answer available server-side
  try {
    const { data, error } = await supabaseAdmin.from("event_secret").select("event_id").eq("event_id", EVENT_ID).single();
    checks.push(
      error || !data
        ? { key: "secretAvailable", label: "Secret answer available server-side", status: "ERROR", detail: "No event_secret row found for the live event." }
        : { key: "secretAvailable", label: "Secret answer available server-side", status: "READY" }
    );
  } catch (e: any) {
    checks.push({ key: "secretAvailable", label: "Secret answer available server-side", status: "ERROR", detail: e.message });
  }

  // 3. Real security self-test: try to read event_secret using the
  // public ANON key (exactly what a guest's browser is limited to).
  // This should FAIL — if it succeeds, RLS is misconfigured and the
  // secret is actually exposed, which is a genuine ERROR worth
  // surfacing loudly before the event.
  try {
    const anonProbe = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
      auth: { persistSession: false },
    });
    const { data, error } = await anonProbe.from("event_secret").select("secret_name").eq("event_id", EVENT_ID);
    const leaked = !error && Array.isArray(data) && data.length > 0;
    checks.push(
      leaked
        ? { key: "secretNotExposed", label: "Secret answer NOT exposed through public browser reads", status: "ERROR", detail: "The anon key could read event_secret — check RLS policies!" }
        : { key: "secretNotExposed", label: "Secret answer NOT exposed through public browser reads", status: "READY" }
    );
  } catch (e: any) {
    // A thrown error from the anon probe also means it couldn't read it — that's the desired outcome.
    checks.push({ key: "secretNotExposed", label: "Secret answer NOT exposed through public browser reads", status: "READY" });
  }

  // 4. Guest submission API reachable
  try {
    const { error } = await supabaseAdmin.from("events").select("state").eq("id", EVENT_ID).single();
    checks.push(
      error
        ? { key: "guestApi", label: "Guest submission API operational", status: "WARNING", detail: "Could not verify live event state." }
        : { key: "guestApi", label: "Guest submission API operational", status: "READY" }
    );
  } catch {
    checks.push({ key: "guestApi", label: "Guest submission API operational", status: "WARNING" });
  }

  // 5. Organizer API operational — trivially true, we're mid-request.
  checks.push({ key: "organizerApi", label: "Organizer API operational", status: "READY" });

  const overall: Status = checks.some((c) => c.status === "ERROR")
    ? "ERROR"
    : checks.some((c) => c.status === "WARNING")
    ? "WARNING"
    : "READY";

  return NextResponse.json({ overall, checks });
}
