"use client";
import { useMemo } from "react";

// Purely decorative floating petals/bokeh background. No secret data here.
export default function Petals({ count = 10 }: { count?: number }) {
  const petals = useMemo(
    () =>
      Array.from({ length: count }).map((_, i) => ({
        left: Math.random() * 100,
        delay: Math.random() * 10,
        duration: 10 + Math.random() * 8,
        size: 14 + Math.random() * 14,
        opacity: 0.5 + Math.random() * 0.4,
      })),
    [count]
  );

  return (
    <div className="pointer-events-none fixed inset-0 overflow-hidden z-0">
      {petals.map((p, i) => (
        <svg
          key={i}
          className="petal animate-petalFall"
          style={{
            left: `${p.left}%`,
            animationDelay: `${p.delay}s`,
            animationDuration: `${p.duration}s`,
            width: p.size,
            height: p.size,
            opacity: p.opacity,
          }}
          viewBox="0 0 32 32"
          fill="none"
        >
          <path
            d="M16 2C20 8 30 12 16 30C2 12 12 8 16 2Z"
            fill="#F0BFC4"
          />
        </svg>
      ))}
    </div>
  );
}
