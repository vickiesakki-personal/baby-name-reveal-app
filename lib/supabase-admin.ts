import "server-only";
import { createClient } from "@supabase/supabase-js";

// Server-only client — uses the SERVICE ROLE key, which bypasses
// Row Level Security entirely. This file is imported only from
// app/api/** route handlers (server code) and must never be
// imported from any "use client" component or shipped to the browser.
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

if (!serviceRoleKey) {
  throw new Error("SUPABASE_SERVICE_ROLE_KEY is missing from the server environment.");
}

export const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
  auth: { persistSession: false },
});
