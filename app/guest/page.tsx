"use client";
import { useEffect, useState } from "react";
import { supabase, EVENT_ID } from "@/lib/supabase-client";
import Petals from "@/components/Petals";
import type { EventState } from "@/lib/types";

function getGuestId(): string {
  if (typeof window === "undefined") return "";
  let id = localStorage.getItem("baby_reveal_guest_id");
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem("baby_reveal_guest_id", id);
  }
  return id;
}

export default function GuestPage() {
  const [state, setState] = useState<EventState | null>(null);
  const [loading, setLoading] = useState(true);
  const [guestName, setGuestName] = useState("");
  const [prediction, setPrediction] = useState("");
  const [submitted, setSubmitted] = useState<{ guestName: string; prediction: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    // Restore locally-remembered submission (survives refresh).
    const saved = localStorage.getItem("baby_reveal_submission");
    if (saved) setSubmitted(JSON.parse(saved));

    async function loadState() {
      const res = await fetch("/api/event-state");
      const data = await res.json();
      setState(data.event?.state ?? null);
      setLoading(false);
    }
    loadState();

    const channel = supabase
      .channel("guest-event-state")
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "events", filter: `id=eq.${EVENT_ID}` },
        (payload) => setState((payload.new as any).state)
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!guestName.trim() || !prediction.trim()) {
      setError("Please fill in both your name and your guess.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/predictions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          guestId: getGuestId(),
          guestName: guestName.trim(),
          prediction: prediction.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Something went wrong.");
        if (data.closed) setState("PREDICTIONS_LOCKED");
        setSubmitting(false);
        return;
      }
      const result = { guestName: guestName.trim(), prediction: prediction.trim() };
      setSubmitted(result);
      localStorage.setItem("baby_reveal_submission", JSON.stringify(result));
    } catch {
      setError("Network error — please check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-ivory">
        <p className="text-goldDark font-display text-xl animate-shimmer">Loading…</p>
      </main>
    );
  }

  const predictionsClosed = state && state !== "PREDICTIONS_OPEN" && !submitted;

  return (
    <main className="relative min-h-screen bg-gradient-to-b from-ivory via-blush/40 to-ivory flex items-center justify-center px-6 py-10">
      <Petals count={8} />
      <div className="relative z-10 w-full max-w-sm card-glass rounded-3xl shadow-xl p-7 text-center">
        {predictionsClosed ? (
          <div className="space-y-4 py-6">
            <div className="text-4xl">🔒</div>
            <h1 className="font-display text-2xl text-goldDark">Predictions are now closed 🔒</h1>
            <p className="text-gray-600">The big reveal is about to begin.</p>
          </div>
        ) : submitted ? (
          <div className="space-y-4 py-4">
            <div className="text-4xl">✨</div>
            <h1 className="font-display text-2xl text-goldDark">Your prediction is locked! ✨</h1>
            <p className="text-gray-600">Now keep it a secret…<br />The reveal is coming soon.</p>
            <div className="gold-divider" />
            <div className="text-sm text-gray-500">You predicted, {submitted.guestName}:</div>
            <div className="font-display text-2xl text-temple">{submitted.prediction}</div>
          </div>
        ) : (
          <>
            <h1 className="font-display text-3xl text-goldDark leading-snug">
              Guess Our Little Princess&rsquo;s Name 🌸
            </h1>
            <p className="text-gray-500 mt-1 mb-6">What&rsquo;s your prediction?</p>
            <form onSubmit={handleSubmit} className="space-y-4 text-left">
              <div>
                <label className="text-xs uppercase tracking-wide text-gray-500">Your Name</label>
                <input
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  maxLength={60}
                  className="mt-1 w-full rounded-xl border border-gold/40 bg-white/80 px-4 py-3 outline-none focus:ring-2 focus:ring-gold"
                  placeholder="e.g. Your Name"
                />
              </div>
              <div>
                <label className="text-xs uppercase tracking-wide text-gray-500">Your Guess</label>
                <input
                  value={prediction}
                  onChange={(e) => setPrediction(e.target.value)}
                  maxLength={60}
                  className="mt-1 w-full rounded-xl border border-gold/40 bg-white/80 px-4 py-3 outline-none focus:ring-2 focus:ring-gold"
                  placeholder="e.g. Baby Name"
                />
              </div>
              {error && <p className="text-sm text-red-500">{error}</p>}
              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-full bg-gold hover:bg-goldDark transition text-white font-medium py-3 disabled:opacity-60"
              >
                {submitting ? "Submitting…" : "SUBMIT MY GUESS"}
              </button>
            </form>
          </>
        )}
      </div>
    </main>
  );
}
