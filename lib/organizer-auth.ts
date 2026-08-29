import "server-only";
import { cookies } from "next/headers";
import crypto from "crypto";

const COOKIE_NAME = "organizer_session";

function sign(value: string): string {
  const secret = process.env.ORGANIZER_SESSION_SECRET || "insecure-dev-secret";
  return crypto.createHmac("sha256", secret).update(value).digest("hex");
}

/** Call after a correct PIN check to establish an organizer session cookie. */
export function createOrganizerSession() {
  const payload = `organizer:${Date.now()}`;
  const token = `${Buffer.from(payload).toString("base64url")}.${sign(payload)}`;
  cookies().set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 12, // 12 hours — plenty for one event day
  });
}

export function clearOrganizerSession() {
  cookies().set(COOKIE_NAME, "", { path: "/", maxAge: 0 });
}

/** Returns true if the incoming request carries a valid organizer session cookie. */
export function isOrganizerAuthed(): boolean {
  const token = cookies().get(COOKIE_NAME)?.value;
  if (!token) return false;
  const [payloadB64, sig] = token.split(".");
  if (!payloadB64 || !sig) return false;
  const payload = Buffer.from(payloadB64, "base64url").toString("utf8");
  return sign(payload) === sig;
}

export function checkPin(candidate: string): boolean {
  const real = process.env.ORGANIZER_PIN || "";
  if (!real) return false;
  // Constant-time-ish compare
  if (candidate.length !== real.length) return false;
  return crypto.timingSafeEqual(Buffer.from(candidate), Buffer.from(real));
}
