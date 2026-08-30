import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const EVENT_ID = process.env.NEXT_PUBLIC_EVENT_ID!;

// Public: returns event state only. Never touches event_secret.
export async function GET() {
  const { data, error } = await supabaseAdmin
    .from("events")
    .select("id,state,tie_handling,similarity_threshold,name_meaning,updated_at")
    .eq("id", EVENT_ID)
    .single();

  if (error) {
    return NextResponse.json(
      { error: error.message },
      {
        status: 500,
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
        },
      }
    );
  }

  return NextResponse.json(
    { event: data },
    {
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
      },
    }
  );
}