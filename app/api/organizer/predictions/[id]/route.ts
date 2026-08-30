import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { isOrganizerAuthed } from "@/lib/organizer-auth";

export async function DELETE(
  _req: Request,
  { params }: { params: { id: string } }
) {
  if (!isOrganizerAuthed()) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401 }
    );
  }

  const { data, error } = await supabaseAdmin
    .from("predictions")
    .delete()
    .eq("id", params.id)
    .select("id")
    .maybeSingle();

  if (error) {
    return NextResponse.json(
      { error: error.message },
      { status: 500 }
    );
  }

  if (!data) {
    return NextResponse.json(
      { error: "Prediction was not found or was already deleted." },
      { status: 404 }
    );
  }

  return NextResponse.json({
    ok: true,
    deletedPredictionId: data.id,
  });
}