import React from "react";
import MiniRing from "./MiniRing.jsx";

export default function KpiCard({
  tone,
  label,
  value,
  sub,
  small = false,
  ringPct,
  ringColor,
  title,
  loading = false,
}) {
  return (
    <article className={`ov-kpi ov-kpi--${tone}`} title={title || undefined}>
      <div className="ov-kpi-top">
        <span className="ov-kpi-label">{label}</span>
        {small && <span className="ov-small-flag" title="Small group under threshold">&lt;5</span>}
      </div>
      <div className="ov-kpi-mid">
        <div className="ov-kpi-value">{loading ? "…" : value}</div>
        {ringPct !== undefined && <MiniRing pct={ringPct} color={ringColor} />}
      </div>
      <div className="ov-kpi-sub">{sub}</div>
    </article>
  );
}
