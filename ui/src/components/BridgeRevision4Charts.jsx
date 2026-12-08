import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  buildCycleCylinderData,
  buildPeopleWaffleData,
  buildWarehouseArrowData,
} from "../utils/bridgeChartHelpers.js";

export function PeopleWaffleChart({ onListTot, entitledTot, withAcctTot, paidConfirmedTot }) {
  const waffle = useMemo(
    () => buildPeopleWaffleData(onListTot, entitledTot, withAcctTot, paidConfirmedTot),
    [onListTot, entitledTot, withAcctTot, paidConfirmedTot]
  );

  if (!waffle.onList) {
    return <div className="empty-state">No data</div>;
  }

  return (
    <div className="ov-waffle-wrap">
      <div className="ov-waffle-legend">
        {waffle.groups.map((g) => (
          <span key={g.key} className="ov-waffle-legend-item" title={`${g.label}: ${g.count.toLocaleString()} people (${g.pct}% of list)`}>
            <i className="ov-waffle-swatch" style={{ background: g.color }} />
            {g.label} ({g.count.toLocaleString()})
          </span>
        ))}
      </div>
      <div className="ov-waffle-grid" role="img" aria-label={`People grid showing ${waffle.onList} people`}>
        {waffle.squares.map((sq, idx) => (
          <span
            key={`${sq.group}-${idx}`}
            className={`ov-waffle-sq ${sq.partial ? "ov-waffle-sq--partial" : ""}`}
            style={{ background: sq.color }}
            title={`${sq.label}: ${sq.count.toLocaleString()} people (${sq.pct}% of list)`}
          />
        ))}
      </div>
      <div className="ov-waffle-note">
        1 square = {waffle.peoplePerSquare.toLocaleString()} {waffle.peoplePerSquare === 1 ? "person" : "people"}
      </div>
    </div>
  );
}

export function CycleCylindersChart({ cycleRows }) {
  const data = useMemo(() => buildCycleCylinderData(cycleRows), [cycleRows]);
  const scrollRef = useRef(null);
  const [sliderPct, setSliderPct] = useState(100);
  const hasScroll = data.items.length > 8;

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (hasScroll) {
      el.scrollLeft = el.scrollWidth - el.clientWidth;
      setSliderPct(100);
    } else {
      el.scrollLeft = 0;
    }
  }, [data.items.length, hasScroll]);

  if (!data.items.length) {
    return <div className="empty-state">No data</div>;
  }

  const maxEntitled = Math.max(1, ...data.items.map((it) => it.entitled));

  const handleSlider = (e) => {
    const pct = Number(e.target.value);
    setSliderPct(pct);
    const el = scrollRef.current;
    if (el && el.scrollWidth > el.clientWidth) {
      el.scrollLeft = ((el.scrollWidth - el.clientWidth) * pct) / 100;
    }
  };

  const handleScroll = () => {
    const el = scrollRef.current;
    if (el && el.scrollWidth > el.clientWidth) {
      setSliderPct(Math.round((100 * el.scrollLeft) / (el.scrollWidth - el.clientWidth)));
    }
  };

  return (
    <div className="ov-cyl-wrap">
      <div className="ov-cycle-donuts-legend">
        <span><i style={{ background: "#D97706" }} />Paid</span>
        <span><i style={{ background: "#FDE68A" }} />Not paid: no account</span>
      </div>
      <div className="ov-cyl-scroll" ref={scrollRef} onScroll={handleScroll}>
        <div
          className="ov-cyl-track"
          style={hasScroll ? { width: `${data.items.length * 84}px` } : undefined}
        >
          {data.items.map((it, idx) => {
            const cylMaxH = 82;
            const totalH = Math.max(46, Math.round((cylMaxH * it.entitled) / maxEntitled));
            const paidH = it.entitled > 0 ? Math.round((totalH * it.paid) / it.entitled) : 0;
            const svgH = cylMaxH + 16;
            const topY = svgH - totalH - 8;
            const botY = svgH - 8;
            const paidTopY = botY - paidH;
            const gradId = `cyl-amber-${idx}`;
            return (
              <div
                key={`${it.programme}-${it.cycleName}-${idx}`}
                className="ov-cyl-item"
                title={`${it.cycleName}${it.programme ? ` (${it.programme})` : ""}: ${it.paid.toLocaleString()} of ${it.entitled.toLocaleString()} UGX (${it.paidPct}%)`}
              >
                <div className="ov-cyl-amt">
                  {it.paid.toLocaleString()} of
                  <br />
                  {it.entitled.toLocaleString()} UGX
                </div>
                <div className="ov-cyl-leader" />
                <svg width="56" height={svgH} viewBox={`0 0 56 ${svgH}`} aria-hidden="true">
                  <defs>
                    <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="0">
                      <stop offset="0%" stopColor="#B45309" />
                      <stop offset="50%" stopColor="#F59E0B" />
                      <stop offset="100%" stopColor="#D97706" />
                    </linearGradient>
                    <filter id={`cyl-sh-${idx}`} x="-10%" y="-10%" width="120%" height="120%">
                      <feDropShadow dx="0" dy="2" stdDeviation="2" floodColor="#78350F" floodOpacity="0.18" />
                    </filter>
                  </defs>
                  {/* Full entitled pale cylinder */}
                  <g filter={`url(#cyl-sh-${idx})`}>
                    <path
                      d={`M6,${topY} L6,${botY} A22,6 0 0,0 50,${botY} L50,${topY} Z`}
                      fill="#FEF3C7"
                      stroke="#FCD34D"
                      strokeWidth="1"
                    />
                    <ellipse cx="28" cy={topY} rx="22" ry="6" fill="#FDE68A" stroke="#FCD34D" strokeWidth="1" />
                  </g>
                  {/* Paid filled amber lower portion */}
                  {paidH > 0 && (
                    <g>
                      <path
                        d={`M6,${paidTopY} L6,${botY} A22,6 0 0,0 50,${botY} L50,${paidTopY} Z`}
                        fill={`url(#${gradId})`}
                      />
                      <ellipse cx="28" cy={paidTopY} rx="22" ry="6" fill="#FBBF24" />
                    </g>
                  )}
                  <text
                    x="28"
                    y={Math.max(topY + 14, (topY + botY) / 2 + 4)}
                    textAnchor="middle"
                    fontSize="12"
                    fontWeight="800"
                    fill={paidH > totalH * 0.45 ? "#FFFFFF" : "#78350F"}
                  >
                    {it.paidPct}%
                  </text>
                </svg>
                <div className="ov-cyl-lbl" title={`${it.cycleName}${it.programme ? ` · ${it.programme}` : ""}`}>
                  {it.displayLabel}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      {hasScroll && (
        <div className="ov-cyl-slider-row">
          <span>Older</span>
          <input
            type="range"
            min="0"
            max="100"
            value={sliderPct}
            onChange={handleSlider}
            className="ov-cyl-slider"
            aria-label="Scroll disbursement cycles"
          />
          <span>Recent</span>
        </div>
      )}
    </div>
  );
}

export function WarehouseArrowBarsChart({ warehouses, sankeyLinks }) {
  const data = useMemo(() => buildWarehouseArrowData(warehouses, sankeyLinks), [warehouses, sankeyLinks]);
  const scrollRef = useRef(null);
  const [sliderPct, setSliderPct] = useState(0);
  const hasScroll = data.items.length > 6;

  if (!data.items.length) {
    return <div className="empty-state">No data</div>;
  }

  const count = data.items.length;
  const colW = hasScroll ? 132 : Math.max(150, Math.floor(660 / count));
  const leftPad = 38;
  const rightPad = 14;
  const svgW = leftPad + rightPad + count * colW;
  const topPad = 24;
  const plotH = 104;
  const svgH = topPad + plotH + 8;

  const maxKits = Math.max(1, ...data.items.map((d) => d.kits));
  const yCeil = Math.ceil(maxKits * 1.2 / 5) * 5 || 10;
  const ticks = [0, Math.round(yCeil * 0.25), Math.round(yCeil * 0.5), Math.round(yCeil * 0.75), yCeil];

  const barCoords = data.items.map((it, idx) => {
    const cx = leftPad + idx * colW + colW / 2;
    const h = Math.max(14, Math.round((plotH * it.kits) / yCeil));
    const topY = topPad + plotH - h;
    const botY = topPad + plotH;
    return { ...it, cx, topY, botY, h };
  });

  // Smooth path joining bar tops (above the arrow tip)
  const linePts = barCoords.map((b) => ({ x: b.cx, y: Math.max(12, b.topY - 8) }));
  let pathD = "";
  linePts.forEach((pt, idx) => {
    if (idx === 0) {
      pathD = `M${pt.x},${pt.y}`;
    } else {
      const prev = linePts[idx - 1];
      const mx = (prev.x + pt.x) / 2;
      pathD += ` C${mx},${prev.y} ${mx},${pt.y} ${pt.x},${pt.y}`;
    }
  });

  const handleSlider = (e) => {
    const pct = Number(e.target.value);
    setSliderPct(pct);
    const el = scrollRef.current;
    if (el && el.scrollWidth > el.clientWidth) {
      el.scrollLeft = ((el.scrollWidth - el.clientWidth) * pct) / 100;
    }
  };

  const handleScroll = () => {
    const el = scrollRef.current;
    if (el && el.scrollWidth > el.clientWidth) {
      setSliderPct(Math.round((100 * el.scrollLeft) / (el.scrollWidth - el.clientWidth)));
    }
  };

  return (
    <div className="ov-arrow-wrap">
      <div className="ov-arrow-scroll" ref={scrollRef} onScroll={handleScroll}>
        <div className="ov-arrow-inner" style={hasScroll ? { width: `${svgW}px` } : undefined}>
          <svg
            width={hasScroll ? svgW : "100%"}
            height={svgH}
            viewBox={`0 0 ${svgW} ${svgH}`}
            preserveAspectRatio="xMidYMid meet"
            role="img"
            aria-label={`Kits by warehouse and agency totaling ${data.grandTotal} kits`}
          >
            <defs>
              {barCoords.map((b, idx) => (
                <linearGradient key={idx} id={`arr-grad-${idx}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={b.ramp.top} />
                  <stop offset="100%" stopColor={b.ramp.bottom} />
                </linearGradient>
              ))}
            </defs>
            {/* Horizontal guide lines & y ticks */}
            {ticks.map((t) => {
              const y = topPad + plotH - Math.round((plotH * t) / yCeil);
              return (
                <g key={t}>
                  <line x1={leftPad} y1={y} x2={svgW - rightPad} y2={y} stroke="#E2E8F0" strokeWidth="1" />
                  <text x={leftPad - 6} y={y + 3} textAnchor="end" fontSize="9.5" fill="#64748B">
                    {t}
                  </text>
                </g>
              );
            })}
            {/* Arrow/house-topped bars */}
            {barCoords.map((b, idx) => {
              const halfW = 19;
              const shoulderY = Math.min(b.botY - 4, b.topY + 12);
              return (
                <g key={b.warehouse}>
                  <title>{`${b.warehouse}: ${b.kits} kits (${b.agencySummary})`}</title>
                  <polygon
                    points={`${b.cx - halfW},${b.botY} ${b.cx - halfW},${shoulderY} ${b.cx},${b.topY} ${b.cx + halfW},${shoulderY} ${b.cx + halfW},${b.botY}`}
                    fill={`url(#arr-grad-${idx})`}
                  />
                </g>
              );
            })}
            {/* Smooth guide line + dots + total kits */}
            {linePts.length > 1 && <path d={pathD} fill="none" stroke="#94A3B8" strokeWidth="1.5" strokeDasharray="3 3" />}
            {barCoords.map((b, idx) => {
              const pt = linePts[idx];
              return (
                <g key={`dot-${b.warehouse}`}>
                  <circle cx={pt.x} cy={pt.y} r="3.5" fill={b.ramp.bottom} stroke="#ffffff" strokeWidth="1.5" />
                  <text x={pt.x} y={Math.max(10, pt.y - 6)} textAnchor="middle" fontSize="11" fontWeight="800" fill={b.ramp.bottom}>
                    {b.kits}
                  </text>
                </g>
              );
            })}
          </svg>
          <div
            className="ov-arrow-tags"
            style={{
              gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))`,
              paddingLeft: `${leftPad}px`,
              paddingRight: `${rightPad}px`,
            }}
          >
            {barCoords.map((b) => (
              <div key={`tag-${b.warehouse}`} className="ov-arrow-tag-col">
                <span className="ov-arrow-pill" style={{ background: b.ramp.pill }} title={b.warehouse}>
                  {b.shortWarehouse}
                </span>
                <span className="ov-arrow-sub" title={b.agencySummary}>
                  {b.agencySummary}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
      {hasScroll && (
        <div className="ov-cyl-slider-row">
          <span>Top warehouses</span>
          <input
            type="range"
            min="0"
            max="100"
            value={sliderPct}
            onChange={handleSlider}
            className="ov-cyl-slider"
            style={{ accentColor: "#059669" }}
            aria-label="Scroll warehouses"
          />
          <span>More</span>
        </div>
      )}
    </div>
  );
}
