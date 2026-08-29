import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { normalizeGuess } from "@/lib/similarity";

const EVENT_ID = process.env.NEXT_PUBLIC_EVENT_ID!;

// Very small in-memory rate limiter (best-effort; fine for a single-event party app).
const recentSubmissions = new Map<string, number>();
function rateLimited(ip: string): boolean {
  const now = Date.now();
  const last = recentSubmissions.get(ip);
  recentSubmissions.set(ip, now);
  return !!last && now - last < 3000; // 1 submission / 3s per IP
}

function sanitize(text: string): string {
  // Strip any HTML tags / angle brackets so guest text can never inject markup.
  return text.replace(/<[^>]*>/g, "").trim();
}

// Lightweight, non-sensitive reachability check used by the organizer's
// readiness panel ("guest submission API operational"). Returns no
// guest data — just confirms the route is alive and reports the
// current live event state (already public via /api/event-state).
export async function GET() {
  const { data: event, error } = await supabaseAdmin
    .from("events")
    .select("state")
    .eq("id", EVENT_ID)
    .single();
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, state: event.state });
}

export async function POST(req: Request) {
  try {
    const ip = req.headers.get("x-forwarded-for") || "unknown";
    if (rateLimited(ip)) {
      return NextResponse.json({ error: "Please slow down and try again." }, { status: 429 });
    }

    const body = await req.json();
    const guestId: string = (body.guestId || "").toString().slice(0, 100);
    const guestNameRaw: string = (body.guestName || "").toString().slice(0, 60);
    const predictionRaw: string = (body.prediction || "").toString().slice(0, 60);

    const guestName = sanitize(guestNameRaw);
    const prediction = sanitize(predictionRaw);

    if (!guestId || guestName.length < 1 || prediction.length < 1) {
      return NextResponse.json({ error: "Please fill in both your name and your guess." }, { status: 400 });
    }

    // Only accept submissions while predictions are open.
    const { data: event, error: eventErr } = await supabaseAdmin
      .from("events")
      .select("state")
      .eq("id", EVENT_ID)
      .single();

    if (eventErr) return NextResponse.json({ error: eventErr.message }, { status: 500 });
    if (event.state !== "PREDICTIONS_OPEN") {
      return NextResponse.json({ error: "Predictions are closed.", closed: true }, { status: 409 });
    }

    const normalized = normalizeGuess(prediction);

    const { data, error } = await supabaseAdmin
      .from("predictions")
      .insert({
        event_id: EVENT_ID,
        guest_id: guestId,
        guest_name: guestName,
        original_prediction: prediction,
        normalized_prediction: normalized,
      })
      .select()
      .single();

    if (error) {
      // Unique violation = this browser already submitted for this event.
      if ((error as any).code === "23505") {
        return NextResponse.json({ error: "You've already submitted a prediction from this device.", duplicate: true }, { status: 409 });
      }
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ prediction: data });
  } catch (e: any) {
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
