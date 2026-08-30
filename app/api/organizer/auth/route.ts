import { NextResponse } from "next/server";
import {
  checkPin,
  createOrganizerSession,
  clearOrganizerSession,
} from "@/lib/organizer-auth";

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const pin = body.pin;

  if (typeof pin !== "string" || !checkPin(pin)) {
    return NextResponse.json(
      { error: "Incorrect PIN." },
      { status: 401 }
    );
  }

  createOrganizerSession();

  return NextResponse.json({ ok: true });
}

export async function DELETE() {
  clearOrganizerSession();

  return NextResponse.json({ ok: true });
}