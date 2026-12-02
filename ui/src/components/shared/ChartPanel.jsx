import React from "react";
import ExpandBtn from "./ExpandBtn.jsx";

export default function ChartPanel({
  title,
  subtitle = "",
  ariaLabel,
  className = "",
  onExpand,
  extraHeader = null,
  children,
}) {
  return (
    <section className={`card ov-card ${className}`.trim()} aria-label={ariaLabel || title}>
      <div className="ov-card-head">
        <div className="ov-card-title-wrap">
          <h3 title={title}>{title}</h3>
          {subtitle ? <div className="ov-card-subtitle">{subtitle}</div> : null}
        </div>
        <div className="ov-card-head-right">
          {extraHeader}
          {onExpand ? <ExpandBtn title={title} onClick={onExpand} /> : null}
        </div>
      </div>
      {children}
    </section>
  );
}
