import React from "react";

export default function MiniRing({ pct, color, size = 34 }) {
  const clamped = Math.max(0, Math.min(100, Number(pct) || 0));
  const r = 13;
  const c = 2 * Math.PI * r;
  const offset = c - (clamped / 100) * c;
  return (
    <svg width={size} height={size} viewBox="0 0 34 34" className="ov-mini-ring" aria-hidden="true">
      <circle cx="17" cy="17" r={r} fill="none" stroke="#E2E8F0" strokeWidth="4" />
      <circle
        cx="17"
        cy="17"
        r={r}
        fill="none"
        stroke={color}
        strokeWidth="4"
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={offset}
        transform="rotate(-90 17 17)"
      />
    </svg>
  );
}
