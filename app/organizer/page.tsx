"use client";
import { useEffect, useRef, useState } from "react";
import { supabase, EVENT_ID } from "@/lib/supabase-client";
import type { EventState, PredictionRow, WinnerRow } from "@/lib/types";

const REVEAL_VIDEO_URL = process.env.NEXT_PUBLIC_REVEAL_VIDEO_URL || "/reveal-video.mp4";

export default function OrganizerPage() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [pin, setPin] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    // Cheap check: try a lock-adjacent no-op call pattern isn't ideal; instead
    // we just attempt to load organizer-only data and let 401s decide.
    fetch("/api/organizer/winner/calculate").then((r) => setAuthed(r.status !== 401));
  }, []);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setAuthError(null);
    const res = await fetch("/api/organizer/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pin }),
    });
    if (!res.ok) {
      setAuthError("Incorrect PIN. Please try again.");
      return;
    }
    setAuthed(true);
  }

  if (authed === null) {
    return <main className="min-h-screen flex items-center justify-center bg-gray-50 text-gray-400">Loading…</main>;
  }

  if (!authed) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-gray-50 px-6">
        <form onSubmit={handleLogin} className="bg-white shadow-lg rounded-2xl p-8 w-full max-w-xs space-y-4">
          <h1 className="text-xl font-semibold text-gray-800 text-center">Organizer Login</h1>
          <input
            type="password"
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            placeholder="Enter PIN"
            className="w-full border border-gray-300 rounded-lg px-4 py-2 outline-none focus:ring-2 focus:ring-gold"
          />
          {authError && <p className="text-sm text-red-500">{authError}</p>}
          <button type="submit" className="w-full bg-goldDark text-white rounded-lg py-2 font-medium">
            Unlock Dashboard
          </button>
        </form>
      </main>
    );
  }

  return <ModeShell />;
}

// ============================================================
// Mode shell: switches between the LIVE dashboard and the
// isolated REHEARSAL panel. This is purely a client-side view
// toggle — it never affects which backend data is being read or
// written; each panel below only ever talks to its own routes
// (/api/organizer/* for live, /api/organizer/rehearsal/* for
// rehearsal), so there is no code path by which switching tabs
// here could mix the two up.
// ============================================================
function ModeShell() {
  const [mode, setMode] = useState<"live" | "rehearsal">("live");

  return (
    <main className="min-h-screen bg-gray-50">
      <div
        className={`sticky top-0 z-30 px-4 md:px-8 py-2.5 flex items-center justify-between text-sm font-medium ${
          mode === "live" ? "bg-goldDark text-white" : "bg-indigo-600 text-white"
        }`}
      >
        <span className="tracking-wide">{mode === "live" ? "🟡 LIVE MODE" : "🧪 REHEARSAL MODE"}</span>
        {mode === "live" ? (
          <button onClick={() => setMode("rehearsal")} className="underline underline-offset-2">
            Start Rehearsal
          </button>
        ) : (
          <button onClick={() => setMode("live")} className="underline underline-offset-2">
            Exit Rehearsal — Back to Live
          </button>
        )}
      </div>
      <div className="p-4 md:p-8">
        <div className="max-w-5xl mx-auto">
          {mode === "live" ? <LiveDashboard /> : <RehearsalPanel />}
        </div>
      </div>
    </main>
  );
}

// ============================================================
// LIVE dashboard — controls the real event guests are using.
// ============================================================
function LiveDashboard() {
  const [state, setState] = useState<EventState>("PREDICTIONS_OPEN");
  const [predictions, setPredictions] = useState<PredictionRow[]>([]);
  const [winnerRow, setWinnerRow] = useState<WinnerRow | null>(null);
  const [confirmModal, setConfirmModal] = useState<null | "lock" | "unlock" | "reset">(null);
  const [resetText, setResetText] = useState("");
  const [suggestion, setSuggestion] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [displayConnected, setDisplayConnected] = useState(false);

  async function refresh() {
    const [stateRes, predRes, winRes] = await Promise.all([
      fetch("/api/event-state", { cache: "no-store" }).then((r) => r.json()),
      supabase.from("predictions").select("*").eq("event_id", EVENT_ID).order("submitted_at", { ascending: false }),
      supabase.from("winners").select("*").eq("event_id", EVENT_ID).limit(1).maybeSingle(),
    ]);
    setState(stateRes.event?.state ?? "PREDICTIONS_OPEN");
    setPredictions(predRes.data ?? []);
    if (winRes.data) setWinnerRow(winRes.data as any);
  }

  useEffect(() => {
    refresh();
    const channel = supabase
      .channel("organizer-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "events", filter: `id=eq.${EVENT_ID}` }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "predictions", filter: `event_id=eq.${EVENT_ID}` }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "winners", filter: `event_id=eq.${EVENT_ID}` }, refresh)
      .subscribe();

    // Presence: detect whether an /display screen is actually open somewhere.
    const presenceChannel = supabase.channel("display-presence");
    presenceChannel
      .on("presence", { event: "sync" }, () => {
        const state = presenceChannel.presenceState();
        setDisplayConnected(Object.keys(state).length > 0);
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
      supabase.removeChannel(presenceChannel);
    };
  }, []);

  async function call(url: string, body?: any) {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body || {}),
      });
      const data = await res.json();
      if (!res.ok) setMsg(data.error || "Something went wrong.");
      return data;
    } finally {
      setBusy(false);
    }
  }

  async function doLock() {
    await call("/api/organizer/lock");
    setConfirmModal(null);
    refresh();
  }
  async function doUnlock() {
    await call("/api/organizer/unlock", { confirm: true });
    setConfirmModal(null);
    refresh();
  }
  async function playReveal() {
    await call("/api/organizer/reveal/start");
    refresh();
  }
  async function loadSuggestion() {
    setBusy(true);
    const res = await fetch("/api/organizer/winner/calculate");
    const data = await res.json();
    setSuggestion(data);
    setBusy(false);
  }
  async function announce(sel: any) {
    await call("/api/organizer/winner/announce", { resultType: sel.resultType, winners: sel.suggested });
    refresh();
  }
  async function deletePrediction(id: string) {
    await fetch(`/api/organizer/predictions/${id}`, { method: "DELETE" });
    refresh();
  }
  async function doReset() {
    await call("/api/organizer/reset", { confirm: resetText });
    setConfirmModal(null);
    setResetText("");
    refresh();
  }

  return (
    <div className="space-y-6">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold text-gray-800">Organizer Dashboard</h1>
        <span className="text-xs px-3 py-1 rounded-full bg-gray-200 text-gray-600">{state}</span>
      </header>

      {msg && <div className="bg-red-50 text-red-600 text-sm px-4 py-2 rounded-lg">{msg}</div>}

      <ReadinessPanel displayConnected={displayConnected} realtimeChannel={supabase} />

      {/* Stats + controls */}
      <section className="bg-white rounded-xl shadow p-5 grid md:grid-cols-2 gap-6">
        <div>
          <p className="text-3xl font-bold text-gray-800">{predictions.length}</p>
          <p className="text-sm text-gray-500">Total predictions</p>
        </div>
        <div className="flex flex-wrap gap-2 items-start justify-start md:justify-end">
          <button
            disabled={state !== "PREDICTIONS_OPEN" || busy}
            onClick={() => setConfirmModal("lock")}
            className="px-4 py-2 rounded-lg bg-goldDark text-white text-sm disabled:opacity-40"
          >
            LOCK GUESSES
          </button>
          <button
            disabled={state === "PREDICTIONS_OPEN" || busy}
            onClick={() => setConfirmModal("unlock")}
            className="px-4 py-2 rounded-lg bg-gray-200 text-gray-700 text-sm disabled:opacity-40"
          >
            UNLOCK GUESSES
          </button>
          <button
            disabled={state !== "PREDICTIONS_LOCKED" || busy}
            onClick={playReveal}
            className="px-4 py-2 rounded-lg bg-temple text-white text-sm disabled:opacity-40"
          >
            PLAY REVEAL VIDEO
          </button>
        </div>
      </section>

      {/* Winner section */}
      {(state === "NAME_REVEALED" || state === "WINNER_REVEALED") && (
        <section className="bg-white rounded-xl shadow p-5 space-y-4">
          <h2 className="font-medium text-gray-700">Winner</h2>
          {state === "WINNER_REVEALED" ? (
            <p className="text-sm text-green-600">Winner has been announced on the display screen.</p>
          ) : (
            <>
              <button onClick={loadSuggestion} disabled={busy} className="px-4 py-2 rounded-lg bg-gray-800 text-white text-sm">
                Calculate Suggested Winner
              </button>
              {suggestion && <SuggestionBlock suggestion={suggestion} busy={busy} onAnnounce={() => announce(suggestion)} />}
            </>
          )}
        </section>
      )}

      {/* Live prediction list */}
      <section className="bg-white rounded-xl shadow p-5">
        <h2 className="font-medium text-gray-700 mb-3">Live Predictions</h2>
        <PredictionTable predictions={predictions} allowDelete={state === "PREDICTIONS_OPEN"} onDelete={deletePrediction} />
      </section>

      {/* Danger zone */}
      <section className="bg-white rounded-xl shadow p-5">
        <h2 className="font-medium text-gray-700 mb-3">Danger Zone</h2>
        <button onClick={() => setConfirmModal("reset")} className="px-4 py-2 rounded-lg bg-red-50 text-red-600 text-sm">
          RESET LIVE EVENT
        </button>
      </section>

      {/* Confirm modals */}
      {confirmModal === "lock" && (
        <Modal
          title="Lock all predictions?"
          body="Guests will no longer be able to submit guesses."
          confirmLabel="LOCK PREDICTIONS"
          onCancel={() => setConfirmModal(null)}
          onConfirm={doLock}
        />
      )}
      {confirmModal === "unlock" && (
        <Modal
          title="Reopen predictions?"
          body="Guests will be able to submit guesses again."
          confirmLabel="UNLOCK PREDICTIONS"
          onCancel={() => setConfirmModal(null)}
          onConfirm={doUnlock}
        />
      )}
      {confirmModal === "reset" && (
        <Modal
          title="Reset the LIVE event?"
          body='This permanently deletes ALL live predictions and the live winner, and reopens live predictions. This does not touch rehearsal data. Type "RESET LIVE EVENT" below to confirm.'
          confirmLabel="RESET LIVE EVENT"
          onCancel={() => setConfirmModal(null)}
          onConfirm={doReset}
          extra={
            <input
              value={resetText}
              onChange={(e) => setResetText(e.target.value)}
              placeholder='Type "RESET LIVE EVENT"'
              className="mt-3 w-full border rounded-lg px-3 py-2 text-sm"
            />
          }
          confirmDisabled={resetText !== "RESET LIVE EVENT"}
        />
      )}
    </div>
  );
}

// ============================================================
// REHEARSAL panel — fully isolated: talks only to
// /api/organizer/rehearsal/*, which only ever reads/writes the
// separate REHEARSAL_EVENT_ID row/records server-side. There is
// no shared state, no shared prediction list, and no shared
// winner between this panel and LiveDashboard above.
// ============================================================
function RehearsalPanel() {
  const [event, setEvent] = useState<any>(null);
  const [predictions, setPredictions] = useState<PredictionRow[]>([]);
  const [winner, setWinner] = useState<WinnerRow | null>(null);
  const [reveal, setReveal] = useState<{ name: string; meaning: string } | null>(null);
  const [suggestion, setSuggestion] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [confirmModal, setConfirmModal] = useState<null | "unlock" | "reset">(null);

  async function refresh() {
    const res = await fetch("/api/organizer/rehearsal/state");
    const data = await res.json();
    if (!res.ok) {
      setMsg(data.error || "Could not load rehearsal state.");
      return;
    }
    setEvent(data.event);
    setPredictions(data.predictions || []);
    setWinner(data.winner || null);
    setReveal(data.reveal || null);
  }

  useEffect(() => {
    refresh();
  }, []);

  async function call(url: string, body?: any) {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body || {}),
      });
      const data = await res.json();
      if (!res.ok) setMsg(data.error || "Something went wrong.");
      return data;
    } finally {
      setBusy(false);
    }
  }

  const state: EventState = event?.state ?? "PREDICTIONS_OPEN";

  async function generateSamples() {
    await call("/api/organizer/rehearsal/generate-samples");
    refresh();
  }
  async function doLock() {
    await call("/api/organizer/rehearsal/lock");
    refresh();
  }
  async function doUnlock() {
    await call("/api/organizer/rehearsal/unlock", { confirm: true });
    setConfirmModal(null);
    refresh();
  }
  async function playReveal() {
    await call("/api/organizer/rehearsal/reveal/start");
    refresh();
  }
  async function completeReveal() {
    await call("/api/organizer/rehearsal/reveal/complete");
    refresh();
  }
  async function loadSuggestion() {
    setBusy(true);
    const res = await fetch("/api/organizer/rehearsal/winner/calculate");
    const data = await res.json();
    setSuggestion(data);
    setBusy(false);
  }
  async function announce(sel: any) {
    await call("/api/organizer/rehearsal/winner/announce", { resultType: sel.resultType, winners: sel.suggested });
    refresh();
  }
  async function doReset() {
    await call("/api/organizer/rehearsal/reset", { confirm: true });
    setConfirmModal(null);
    setSuggestion(null);
    refresh();
  }

  return (
    <div className="space-y-6">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold text-gray-800">Rehearsal</h1>
        <span className="text-xs px-3 py-1 rounded-full bg-indigo-100 text-indigo-700">{state}</span>
      </header>

      <p className="text-sm text-indigo-700 bg-indigo-50 rounded-lg px-4 py-3">
        This entire panel operates on a separate, isolated rehearsal event. Nothing here can modify, delete, or
        affect the live event&rsquo;s predictions, state, or winner.
      </p>

      {msg && <div className="bg-red-50 text-red-600 text-sm px-4 py-2 rounded-lg">{msg}</div>}

      <section className="bg-white rounded-xl shadow p-5 flex flex-wrap gap-2">
        <button
          disabled={state !== "PREDICTIONS_OPEN" || busy}
          onClick={generateSamples}
          className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm disabled:opacity-40"
        >
          GENERATE SAMPLE PREDICTIONS
        </button>
        <button
          disabled={state !== "PREDICTIONS_OPEN" || busy}
          onClick={doLock}
          className="px-4 py-2 rounded-lg bg-goldDark text-white text-sm disabled:opacity-40"
        >
          LOCK GUESSES
        </button>
        <button
          disabled={state === "PREDICTIONS_OPEN" || busy}
          onClick={() => setConfirmModal("unlock")}
          className="px-4 py-2 rounded-lg bg-gray-200 text-gray-700 text-sm disabled:opacity-40"
        >
          UNLOCK GUESSES
        </button>
        <button
          disabled={state !== "PREDICTIONS_LOCKED" || busy}
          onClick={playReveal}
          className="px-4 py-2 rounded-lg bg-temple text-white text-sm disabled:opacity-40"
        >
          PLAY REVEAL VIDEO
        </button>
        <button onClick={() => setConfirmModal("reset")} className="px-4 py-2 rounded-lg bg-red-50 text-red-600 text-sm ml-auto">
          RESET REHEARSAL
        </button>
      </section>

      {state === "REVEAL_PLAYING" && (
        <section className="bg-black rounded-xl shadow p-2">
          <video
            src={REVEAL_VIDEO_URL}
            controls
            autoPlay
            className="w-full rounded-lg max-h-[50vh] mx-auto"
            onEnded={completeReveal}
          />
          <p className="text-xs text-gray-300 px-2 py-1">
            Rehearsal playback — pressing play here never touches live event state.
          </p>
        </section>
      )}

      {(state === "NAME_REVEALED" || state === "WINNER_REVEALED") && reveal && (
        <section className="bg-white rounded-xl shadow p-5 text-center">
          <p className="text-xs uppercase tracking-wide text-gray-400">Rehearsal reveal preview</p>
          <p className="font-display text-4xl text-temple mt-1">{reveal.name}</p>
          {reveal.meaning && <p className="text-gray-500 mt-1">{reveal.meaning}</p>}
        </section>
      )}

      {state === "NAME_REVEALED" && (
        <section className="bg-white rounded-xl shadow p-5 space-y-4">
          <h2 className="font-medium text-gray-700">Winner (rehearsal)</h2>
          <button onClick={loadSuggestion} disabled={busy} className="px-4 py-2 rounded-lg bg-gray-800 text-white text-sm">
            Calculate Suggested Winner
          </button>
          {suggestion && <SuggestionBlock suggestion={suggestion} busy={busy} onAnnounce={() => announce(suggestion)} />}
        </section>
      )}

      {state === "WINNER_REVEALED" && winner && (
        <section className="bg-white rounded-xl shadow p-5">
          <h2 className="font-medium text-gray-700 mb-2">Rehearsal winner announced</h2>
          <p className="text-sm text-gray-500 mb-2">Result type: {winner.result_type}</p>
          {winner.winners.map((w, i) => (
            <p key={i} className="text-sm">
              <strong>{w.guest_name}</strong> predicted <strong>{w.original_prediction}</strong> ({Math.round(w.similarity * 100)}%)
            </p>
          ))}
        </section>
      )}

      <section className="bg-white rounded-xl shadow p-5">
        <h2 className="font-medium text-gray-700 mb-3">Rehearsal Predictions</h2>
        <PredictionTable predictions={predictions} allowDelete={false} onDelete={() => {}} />
      </section>

      {confirmModal === "unlock" && (
        <Modal
          title="Reopen rehearsal predictions?"
          body="This only affects rehearsal data."
          confirmLabel="UNLOCK REHEARSAL"
          onCancel={() => setConfirmModal(null)}
          onConfirm={doUnlock}
        />
      )}
      {confirmModal === "reset" && (
        <Modal
          title="Reset rehearsal data?"
          body="This clears rehearsal predictions and the rehearsal winner, and reopens rehearsal predictions. Live event data is never touched by this action."
          confirmLabel="RESET REHEARSAL"
          onCancel={() => setConfirmModal(null)}
          onConfirm={doReset}
        />
      )}
    </div>
  );
}

// ============================================================
// Shared bits
// ============================================================

function SuggestionBlock({ suggestion, busy, onAnnounce }: { suggestion: any; busy: boolean; onAnnounce: () => void }) {
  return (
    <div className="border rounded-lg p-4 bg-gray-50 space-y-2">
      <p className="text-sm text-gray-500">
        Match type: <strong>{suggestion.resultType === "EXACT" ? "EXACT MATCH" : suggestion.resultType === "CLOSEST" ? "CLOSEST MATCH" : "NO MATCH"}</strong>
      </p>
      {suggestion.suggested?.length ? (
        suggestion.suggested.map((s: any, i: number) => (
          <div key={i} className="text-sm">
            Guest: <strong>{s.guest_name}</strong> — Prediction: <strong>{s.original_prediction}</strong> —{" "}
            {suggestion.resultType === "EXACT" ? "EXACT MATCH" : "CLOSEST MATCH"} — {Math.round(s.similarity * 100)}%
            <span className="text-gray-400"> — submitted {new Date(s.submitted_at).toLocaleTimeString()}</span>
          </div>
        ))
      ) : (
        <p className="text-sm text-gray-500">No prediction meets the similarity threshold.</p>
      )}
      <div className="flex gap-2 pt-2">
        <button
          disabled={!suggestion.suggested?.length || busy}
          onClick={onAnnounce}
          className="px-4 py-2 rounded-lg bg-green-600 text-white text-sm disabled:opacity-40"
        >
          CONFIRM WINNER &amp; ANNOUNCE
        </button>
        <span className="text-xs text-gray-400 self-center">
          To choose a different winner, delete/adjust predictions above and recalculate.
        </span>
      </div>
    </div>
  );
}

function PredictionTable({
  predictions,
  allowDelete,
  onDelete,
}: {
  predictions: PredictionRow[];
  allowDelete: boolean;
  onDelete: (id: string) => void;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-gray-400 border-b">
            <th className="py-2 pr-4">Guest Name</th>
            <th className="py-2 pr-4">Prediction</th>
            <th className="py-2 pr-4">Time</th>
            <th className="py-2"></th>
          </tr>
        </thead>
        <tbody>
          {predictions.map((p) => (
            <tr key={p.id} className="border-b last:border-0">
              <td className="py-2 pr-4">{p.guest_name}</td>
              <td className="py-2 pr-4">{p.original_prediction}</td>
              <td className="py-2 pr-4 text-gray-400">{new Date(p.submitted_at).toLocaleTimeString()}</td>
              <td className="py-2 text-right">
                {allowDelete && (
                  <button onClick={() => onDelete(p.id)} className="text-red-400 text-xs hover:underline">
                    delete
                  </button>
                )}
              </td>
            </tr>
          ))}
          {predictions.length === 0 && (
            <tr>
              <td colSpan={4} className="py-4 text-center text-gray-400">No predictions yet.</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function StatusDot({ status }: { status: "READY" | "WARNING" | "ERROR" | "PENDING" }) {
  const color =
    status === "READY" ? "bg-green-500" : status === "WARNING" ? "bg-yellow-400" : status === "ERROR" ? "bg-red-500" : "bg-gray-300";
  return <span className={`inline-block w-2 h-2 rounded-full ${color} mr-2`} />;
}

function ReadinessPanel({ displayConnected }: { displayConnected: boolean; realtimeChannel: any }) {
  const [server, setServer] = useState<{ overall: string; checks: any[] } | null>(null);
  const [realtimeStatus, setRealtimeStatus] = useState<"READY" | "PENDING" | "ERROR">("PENDING");
  const [videoStatus, setVideoStatus] = useState<"READY" | "WARNING" | "ERROR" | "PENDING">("PENDING");
  const [audioStatus, setAudioStatus] = useState<"READY" | "WARNING">("WARNING");
  const [testVideoOpen, setTestVideoOpen] = useState(false);
  const testVideoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    fetch("/api/organizer/readiness")
      .then((r) => r.json())
      .then(setServer)
      .catch(() => setServer(null));

    // Quick, silent metadata probe for "MP4 found / loads" without playing it.
    const probe = document.createElement("video");
    probe.preload = "metadata";
    probe.src = REVEAL_VIDEO_URL;
    probe.onloadedmetadata = () => setVideoStatus(probe.duration > 0 ? "READY" : "WARNING");
    probe.onerror = () => setVideoStatus("ERROR");

    const ch = supabase
      .channel("readiness-ping")
      .subscribe((status: string) => setRealtimeStatus(status === "SUBSCRIBED" ? "READY" : "PENDING"));

    return () => {
      supabase.removeChannel(ch);
    };
  }, []);

  function handleTestCanPlay() {
    setVideoStatus("READY");
    const v = testVideoRef.current as any;
    if (v && (v.mozHasAudio || v.webkitAudioDecodedByteCount > 0 || (v.audioTracks && v.audioTracks.length > 0))) {
      setAudioStatus("READY");
    }
  }

  const rows: { label: string; status: "READY" | "WARNING" | "ERROR" | "PENDING" }[] = [
    { label: "Reveal MP4 found & loads", status: videoStatus },
    { label: "Audio track available (auto-detect, best-effort — use Test Reveal Video to confirm by ear)", status: audioStatus },
    { label: "Realtime subscriptions active", status: realtimeStatus },
    { label: "Event display connected", status: displayConnected ? "READY" : "WARNING" },
    ...(server?.checks.map((c: any) => ({ label: c.label, status: c.status as any })) ?? []),
  ];

  return (
    <section className="bg-white rounded-xl shadow p-5">
      <div className="flex items-center justify-between mb-3">
        <h2 className="font-medium text-gray-700">Pre-Event Readiness</h2>
        <button onClick={() => setTestVideoOpen(true)} className="text-sm underline text-goldDark">
          TEST REVEAL VIDEO
        </button>
      </div>
      <ul className="text-sm space-y-1.5 text-gray-600">
        {rows.map((r, i) => (
          <li key={i} className="flex items-center">
            <StatusDot status={r.status} /> {r.label}
          </li>
        ))}
      </ul>

      {testVideoOpen && (
        <div className="fixed inset-0 bg-black/80 z-50 flex items-center justify-center p-6">
          <div className="bg-white rounded-xl p-4 max-w-2xl w-full space-y-3">
            <div className="flex justify-between items-center">
              <h3 className="font-medium">Test Reveal Video</h3>
              <button onClick={() => setTestVideoOpen(false)} className="text-gray-400">✕</button>
            </div>
            <video
              ref={testVideoRef}
              src={REVEAL_VIDEO_URL}
              controls
              className="w-full rounded-lg"
              onCanPlay={handleTestCanPlay}
              onError={() => setVideoStatus("ERROR")}
            />
            <p className="text-xs text-gray-400">
              Checks playback, audio, aspect ratio, and ending behavior. This preview never changes the live or
              rehearsal event state.
            </p>
          </div>
        </div>
      )}
    </section>
  );
}

function Modal({
  title,
  body,
  confirmLabel,
  onCancel,
  onConfirm,
  extra,
  confirmDisabled,
}: {
  title: string;
  body: string;
  confirmLabel: string;
  onCancel: () => void;
  onConfirm: () => void;
  extra?: React.ReactNode;
  confirmDisabled?: boolean;
}) {
  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-6">
      <div className="bg-white rounded-xl p-6 max-w-sm w-full space-y-3">
        <h3 className="font-semibold text-gray-800">{title}</h3>
        <p className="text-sm text-gray-500">{body}</p>
        {extra}
        <div className="flex gap-2 justify-end pt-2">
          <button onClick={onCancel} className="px-4 py-2 rounded-lg text-sm text-gray-500">CANCEL</button>
          <button
            onClick={onConfirm}
            disabled={confirmDisabled}
            className="px-4 py-2 rounded-lg bg-goldDark text-white text-sm disabled:opacity-40"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
