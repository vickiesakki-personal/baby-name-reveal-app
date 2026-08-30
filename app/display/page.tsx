"use client";

import { useEffect, useRef, useState } from "react";
import { QRCodeCanvas } from "qrcode.react";
import { supabase, EVENT_ID } from "@/lib/supabase-client";
import Petals from "@/components/Petals";
import type { EventState, PredictionRow, WinnerRow } from "@/lib/types";

const REVEAL_VIDEO_URL =
  process.env.NEXT_PUBLIC_REVEAL_VIDEO_URL || "/reveal-video.mp4";

const PREDICTION_MUSIC_URL = "/prediction-music.mp3";
const WINNER_MUSIC_URL = "/winner-music.mp3";

export default function DisplayPage() {
  const [state, setState] =
    useState<EventState>("PREDICTIONS_OPEN");

  const [predictions, setPredictions] =
    useState<PredictionRow[]>([]);

  const [winner, setWinner] =
    useState<WinnerRow | null>(null);

  const [revealName, setRevealName] = useState<{
    name: string;
    meaning: string;
  } | null>(null);

  const [connected, setConnected] = useState(true);
  const [guestUrl, setGuestUrl] = useState("");

  const videoRef = useRef<HTMLVideoElement>(null);

  const predictionAudioRef =
    useRef<HTMLAudioElement>(null);

  const winnerAudioRef =
    useRef<HTMLAudioElement>(null);

  const [audioReady, setAudioReady] = useState(false);
  const [playBlocked, setPlayBlocked] = useState(false);

  useEffect(() => {
    setGuestUrl(`${window.location.origin}/guest`);
  }, []);

  // Initial load
  useEffect(() => {
    async function load() {
      const [stateRes, predRes, winRes] =
        await Promise.all([
          fetch("/api/event-state", {
            cache: "no-store",
          }).then((r) => r.json()),

          supabase
            .from("predictions")
            .select("*")
            .eq("event_id", EVENT_ID)
            .order("submitted_at", {
              ascending: true,
            }),

          supabase
            .from("winners")
            .select("*")
            .eq("event_id", EVENT_ID)
            .limit(1)
            .maybeSingle(),
        ]);

      setState(
        stateRes.event?.state ??
          "PREDICTIONS_OPEN"
      );

      setPredictions(predRes.data ?? []);

      if (winRes.data) {
        setWinner(winRes.data as WinnerRow);
      }
    }

    load();
  }, []);

  // Presence: lets the organizer's readiness panel detect that
  // a /display screen is actually open and connected somewhere.
  useEffect(() => {
    const presenceChannel = supabase.channel(
      "display-presence",
      {
        config: {
          presence: {
            key: `display-${Math.random()
              .toString(36)
              .slice(2)}`,
          },
        },
      }
    );

    presenceChannel.subscribe(async (status) => {
      if (status === "SUBSCRIBED") {
        await presenceChannel.track({
          online_at: new Date().toISOString(),
        });
      }
    });

    return () => {
      supabase.removeChannel(presenceChannel);
    };
  }, []);

  // Realtime subscriptions
  useEffect(() => {
    const channel = supabase
      .channel("display-live")

      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "events",
          filter: `id=eq.${EVENT_ID}`,
        },
        (payload) => {
          setState(
            (payload.new as { state: EventState })
              .state
          );
        }
      )

      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "predictions",
          filter: `event_id=eq.${EVENT_ID}`,
        },
        (payload) => {
          setPredictions((prev) => [
            ...prev,
            payload.new as PredictionRow,
          ]);
        }
      )

      .on(
        "postgres_changes",
        {
          event: "DELETE",
          schema: "public",
          table: "predictions",
          filter: `event_id=eq.${EVENT_ID}`,
        },
        (payload) => {
          setPredictions((prev) =>
            prev.filter(
              (p) =>
                p.id !==
                (payload.old as { id: string }).id
            )
          );
        }
      )

      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "winners",
          filter: `event_id=eq.${EVENT_ID}`,
        },
        (payload) => {
          setWinner(
            payload.new as WinnerRow
          );
        }
      )

      .subscribe((status) =>
        setConnected(
          status === "SUBSCRIBED"
        )
      );

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  // Fetch secret name only once state reaches NAME_REVEALED
  // or WINNER_REVEALED.
  useEffect(() => {
    if (
      state === "NAME_REVEALED" ||
      state === "WINNER_REVEALED"
    ) {
      fetch("/api/reveal-name", {
        cache: "no-store",
      })
        .then((r) => r.json())
        .then((d) => {
          if (d.name) {
            setRevealName({
              name: d.name,
              meaning: d.meaning || "",
            });
          }
        });
    }
  }, [state]);

  // Background ceremony music.
  //
  // Predictions Open / Locked:
  //   prediction-music.mp3
  //
  // Reveal:
  //   stop background music so the reveal video's
  //   own soundtrack is heard clearly.
  //
  // Winner:
  //   winner-music.mp3
  useEffect(() => {
    if (!audioReady) {
      return;
    }

    const predictionAudio =
      predictionAudioRef.current;

    const winnerAudio =
      winnerAudioRef.current;

    // Predictions music
    if (
      state === "PREDICTIONS_OPEN" ||
      state === "PREDICTIONS_LOCKED"
    ) {
      if (winnerAudio) {
        winnerAudio.pause();
        winnerAudio.currentTime = 0;
      }

      if (predictionAudio) {
        predictionAudio.loop = true;

        predictionAudio.volume =
          state === "PREDICTIONS_OPEN"
            ? 0.22
            : 0.16;

        predictionAudio
          .play()
          .catch((error) => {
            console.warn(
              "Prediction music could not play:",
              error
            );
          });
      }

      return;
    }

    // Stop prediction music before the cinematic reveal.
    if (predictionAudio) {
      predictionAudio.pause();
      predictionAudio.currentTime = 0;
    }

    // Winner celebration music
    if (state === "WINNER_REVEALED") {
      if (winnerAudio) {
        winnerAudio.currentTime = 0;
        winnerAudio.volume = 0.35;

        winnerAudio
          .play()
          .catch((error) => {
            console.warn(
              "Winner music could not play:",
              error
            );
          });
      }

      return;
    }

    // All other states:
    // ensure winner music is stopped.
    if (winnerAudio) {
      winnerAudio.pause();
      winnerAudio.currentTime = 0;
    }
  }, [state, audioReady]);

  // Auto-play video when state enters REVEAL_PLAYING.
  // If Chrome blocks autoplay with audio, show a manual fallback.
  useEffect(() => {
    if (
      state !== "REVEAL_PLAYING" ||
      !videoRef.current
    ) {
      return;
    }

    const video = videoRef.current;

    video.currentTime = 0;
    setPlayBlocked(false);

    video.play().catch((error) => {
      console.warn(
        "Reveal autoplay was blocked:",
        error
      );

      setPlayBlocked(true);
    });
  }, [state]);

  // User clicks this once while setting up the projector/display.
  // This gives the browser a user interaction before reveal time.
  async function enableAudio() {
    setAudioReady(true);

    try {
      const browserWindow =
        window as typeof window & {
          webkitAudioContext?: typeof AudioContext;
        };

      const AudioContextClass =
        window.AudioContext ||
        browserWindow.webkitAudioContext;

      if (AudioContextClass) {
        const context =
          new AudioContextClass();

        await context.resume();
        await context.close();
      }

      // Start the prediction music directly from the user's click.
      // This is important because browsers may otherwise block audio.
      if (
        predictionAudioRef.current &&
        (state === "PREDICTIONS_OPEN" ||
          state === "PREDICTIONS_LOCKED")
      ) {
        const predictionAudio =
          predictionAudioRef.current;

        predictionAudio.loop = true;

        predictionAudio.volume =
          state === "PREDICTIONS_OPEN"
            ? 0.22
            : 0.16;

        try {
          await predictionAudio.play();
        } catch (error) {
          console.warn(
            "Prediction music could not start:",
            error
          );
        }
      }

      // Prime winner music while we have a direct user interaction.
      if (winnerAudioRef.current) {
        const winnerAudio =
          winnerAudioRef.current;

        winnerAudio.muted = true;

        try {
          await winnerAudio.play();
          winnerAudio.pause();
          winnerAudio.currentTime = 0;
        } catch {
          // If priming fails, we'll try normally
          // when the winner is revealed.
        }

        winnerAudio.muted = false;
      }

      // Briefly attempt to prime the actual reveal video.
      // We keep it muted so nothing is heard or revealed.
      if (videoRef.current) {
        const video = videoRef.current;

        video.muted = true;

        try {
          await video.play();
          video.pause();
          video.currentTime = 0;
        } catch {
          // Manual fallback remains available.
        }

        video.muted = false;
      }
    } catch (error) {
      console.warn(
        "Audio preparation could not complete:",
        error
      );
    }
  }

  // Fallback if Chrome still blocks automatic playback.
  async function startRevealManually() {
    if (!videoRef.current) {
      return;
    }

    try {
      videoRef.current.muted = false;

      await videoRef.current.play();

      setPlayBlocked(false);
    } catch (error) {
      console.error(
        "Could not start reveal video:",
        error
      );
    }
  }

  async function handleVideoEnded() {
    try {
      const response = await fetch(
        "/api/organizer/reveal/complete",
        {
          method: "POST",
        }
      );

      if (!response.ok) {
        const data =
          await response.json().catch(() => ({}));

        console.error(
          "Could not complete reveal:",
          data
        );
      }
    } catch (error) {
      console.error(
        "Reveal completion request failed:",
        error
      );
    }
  }

  return (
    <main className="relative min-h-screen w-full overflow-hidden bg-ivory">
      {/* Music players */}
      <audio
        ref={predictionAudioRef}
        src={PREDICTION_MUSIC_URL}
        preload="auto"
        loop
      />

      <audio
        ref={winnerAudioRef}
        src={WINNER_MUSIC_URL}
        preload="auto"
      />

      {!connected && (
        <div className="absolute top-2 left-1/2 -translate-x-1/2 z-50 bg-red-500 text-white text-xs px-3 py-1 rounded-full">
          Reconnecting…
        </div>
      )}

      {(state === "PREDICTIONS_OPEN" ||
        state === "PREDICTIONS_LOCKED") &&
        !audioReady && (
          <button
            type="button"
            onClick={enableAudio}
            className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 rounded-full bg-temple text-white px-6 py-3 shadow-xl font-medium"
          >
            🔊 Ready for Reveal — Enable Audio
          </button>
        )}

      {(state === "PREDICTIONS_OPEN" ||
        state === "PREDICTIONS_LOCKED") &&
        audioReady && (
          <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 rounded-full bg-white/90 text-green-700 px-5 py-2 shadow-lg text-sm font-medium">
            ✓ Ceremony audio ready
          </div>
        )}

      {state === "PREDICTIONS_OPEN" && (
        <LandingAndWall
          guestUrl={guestUrl}
          predictions={predictions}
        />
      )}

      {state === "PREDICTIONS_LOCKED" && (
        <LockedScreen
          count={predictions.length}
        />
      )}

      {state === "REVEAL_PLAYING" && (
        <div className="fixed inset-0 bg-black z-40 flex items-center justify-center">
          <video
            ref={videoRef}
            src={REVEAL_VIDEO_URL}
            className="max-h-full max-w-full"
            playsInline
            controls={false}
            preload="auto"
            onEnded={handleVideoEnded}
          />

          {playBlocked && (
            <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/70">
              <button
                type="button"
                onClick={
                  startRevealManually
                }
                className="rounded-full bg-white text-black px-8 py-4 text-xl font-semibold shadow-2xl"
              >
                ▶ Start Reveal Video
              </button>
            </div>
          )}
        </div>
      )}

      {state === "NAME_REVEALED" && (
        <NameRevealedScreen
          revealName={revealName}
        />
      )}

      {state === "WINNER_REVEALED" && (
        <WinnerScreen winner={winner} />
      )}
    </main>
  );
}

function LandingAndWall({
  guestUrl,
  predictions,
}: {
  guestUrl: string;
  predictions: PredictionRow[];
}) {
  return (
    <div className="relative z-10 min-h-screen flex flex-col lg:flex-row items-stretch">
      <Petals count={14} />

      <section className="flex-1 flex flex-col items-center justify-center text-center px-8 py-10">
        <p className="uppercase tracking-[0.3em] text-xs text-gold mb-3">
          ✨ A Little Name Mystery ✨
        </p>

        <h1 className="font-display text-5xl md:text-6xl text-goldDark leading-tight">
          Can You Guess Her Name?
        </h1>

        <p className="font-script text-2xl text-blushDeep mt-3">
          A little mystery before the big
          reveal…
        </p>

        <div className="mt-8 bg-white rounded-3xl shadow-2xl p-5 border border-gold/30">
          {guestUrl && (
            <QRCodeCanvas
              value={guestUrl}
              size={220}
              fgColor="#7A1E1E"
              includeMargin
            />
          )}
        </div>

        <p className="mt-4 text-goldDark font-medium tracking-wide">
          Scan • Guess • Celebrate
        </p>

        <p className="text-gray-500 text-sm">
          Enter your name and your
          prediction
        </p>
      </section>

      <section className="flex-1 bg-white/40 border-t lg:border-t-0 lg:border-l border-gold/20 px-6 py-8 flex flex-col">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display text-2xl text-goldDark">
            Live Predictions
          </h2>

          <span className="text-sm text-gray-500">
            {predictions.length} predictions
            received
          </span>
        </div>

        <div className="flex-1 overflow-hidden relative">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[65vh] overflow-y-auto pr-1">
            {predictions
              .slice(-30)
              .reverse()
              .map((p) => (
                <div
                  key={p.id}
                  className="animate-floatIn card-glass rounded-2xl px-4 py-3 shadow"
                >
                  <p className="text-sm text-blushDeep">
                    {
                      ["✨", "🌸"][
                        Math.abs(
                          hashCode(p.id)
                        ) % 2
                      ]
                    }{" "}
                    {p.guest_name} predicts…
                  </p>

                  <p className="font-display text-xl text-temple">
                    {
                      p.original_prediction
                    }
                  </p>
                </div>
              ))}
          </div>
        </div>
      </section>
    </div>
  );
}

function hashCode(s: string) {
  let h = 0;

  for (let i = 0; i < s.length; i++) {
    h =
      (h << 5) -
      h +
      s.charCodeAt(i);
  }

  return h;
}

function LockedScreen({
  count,
}: {
  count: number;
}) {
  return (
    <div className="relative z-10 min-h-screen flex flex-col items-center justify-center text-center px-8">
      <Petals count={14} />

      <div className="text-5xl mb-4">
        🔒
      </div>

      <h1 className="font-display text-4xl text-goldDark">
        Predictions Locked 🔒
      </h1>

      <p className="text-xl text-gray-600 mt-3">
        {count} guesses are in.
      </p>

      <p className="font-script text-3xl text-blushDeep mt-6">
        It&rsquo;s time to discover her
        name…
      </p>
    </div>
  );
}

function NameRevealedScreen({
  revealName,
}: {
  revealName: {
    name: string;
    meaning: string;
  } | null;
}) {
  return (
    <div className="relative z-10 min-h-screen flex flex-col items-center justify-center text-center px-8 bg-gradient-to-b from-ivory via-champagne/30 to-ivory">
      <Petals count={18} />

      {revealName ? (
        <>
          <h1 className="font-display font-bold text-7xl md:text-8xl text-temple drop-shadow-sm tracking-wide">
            {revealName.name}
          </h1>

          {revealName.meaning && (
            <p className="font-script text-2xl text-goldDark mt-4">
              {revealName.meaning}
            </p>
          )}

          <p className="mt-8 text-lg text-gray-600">
            ✨ Her name is finally revealed
            ✨
          </p>
        </>
      ) : (
        <p className="font-display text-2xl text-goldDark animate-shimmer">
          Revealing…
        </p>
      )}
    </div>
  );
}

function WinnerScreen({
  winner,
}: {
  winner: WinnerRow | null;
}) {
  if (!winner) {
    return (
      <div className="relative z-10 min-h-screen flex items-center justify-center">
        <p className="font-display text-2xl text-goldDark animate-shimmer">
          Loading winner…
        </p>
      </div>
    );
  }

  const multi =
    winner.winners.length > 1;

  return (
    <div className="relative z-10 min-h-screen flex flex-col items-center justify-center text-center px-8 bg-gradient-to-b from-ivory via-champagne/40 to-blush/30">
      <Petals count={24} />

      <div className="text-6xl mb-2">
        🏆
      </div>

      <h1 className="font-display text-3xl md:text-4xl text-goldDark uppercase tracking-wide">
        {winner.result_type === "EXACT"
          ? multi
            ? "We Have Name Detectives!"
            : "Name Prediction Winner"
          : "Closest Prediction"}
      </h1>

      <div className="mt-8 flex flex-wrap justify-center gap-6">
        {winner.winners.map(
          (w, i) => (
            <div
              key={i}
              className="card-glass rounded-3xl px-8 py-6 shadow-xl"
            >
              <p className="font-display text-3xl text-temple">
                {w.guest_name}
              </p>

              <p className="text-sm text-gray-500 mt-2">
                Predicted:
              </p>

              <p className="font-display text-2xl text-goldDark">
                {
                  w.original_prediction
                }
              </p>

              <p className="mt-3 text-sm font-medium text-blushDeep">
                {winner.result_type ===
                "EXACT"
                  ? "PERFECT MATCH! ✨"
                  : "Closest to her name! ✨"}
              </p>
            </div>
          )
        )}
      </div>
    </div>
  );
}