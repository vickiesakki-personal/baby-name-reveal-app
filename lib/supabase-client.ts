"use client";
import { createClient } from "@supabase/supabase-js";

// Browser client — uses the ANON key only.
// This key is safe to expose; RLS policies (see supabase/schema.sql)
// restrict it to read-only access on events/predictions/winners,
// and NO access at all to the event_secret table.
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  realtime: { params: { eventsPerSecond: 10 } },
});

export const EVENT_ID = process.env.NEXT_PUBLIC_EVENT_ID!;
