import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  buildCycleCylinderData,
  buildPeopleHoneycombData,
  buildWarehouseArrowData,
  DASHBOARD_THEME_COLORS,
  honeycombNumberFontSize,
} from "../utils/bridgeChartHelpers.js";

function hexPoints(cx, cy, r) {
  const pts = [];
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 180) * (60 * i);
    pts.push(`${(cx + r * Math.cos(angle)).toFixed(1)},${(cy + r * Math.sin(angle)).toFixed(1)}`);
  }
  return pts.join(" ");
}

export function PeopleHoneycombChart({ onListTot, entitledTot, withAcctTot, paidConfirmedTot }) {
  const hc = useMemo(
    () => buildPeopleHoneycombData(onListTot, entitledTot, withAcctTot, paidConfirmedTot),
    [onListTot, entitledTot, withAcctTot, paidConfirmedTot]
  );

  if (!hc.onList) {
    return <div className="empty-state">No data</div>;
  }

  const R = 50;
  const H = Math.sqrt(3) * R;
  const stepX = 1.5 * R + 3;
  const stepY = H + 4;

  return (
    <div className="ov-honeycomb-wrap">
      <svg
        width="100%"
        height="100%"
        viewBox="0 0 364 190"
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label={`Where people drop out: ${hc.onList.toLocaleString()} on the list`}
      >
        {hc.hexagons.map((hx) => {
          const cx = 58 + hx.col * stepX;
          const cy = 50 + hx.row * stepY;
          const numSize = honeycombNumberFontSize(hx.count);
          return (
            <g key={hx.key} className="ov-hex-item" data-dropped={hx.dropped ? "true" : "false"}>
              <title>{`${hx.label}: ${hx.count.toLocaleString()} people (${hx.pct}% of list)`}</title>
              <polygon
                points={hexPoints(cx, cy, R)}
                fill={hx.fill}
                stroke={hx.stroke}
                strokeWidth={hx.dropped ? 2 : 1.5}
                strokeDasharray={hx.dropped ? "4 2" : undefined}
              />
              <text
                x={cx}
                y={cy - 10}
                textAnchor="middle"
                fontSize={numSize}
                fontWeight="800"
                fill={hx.textColor}
              >
                {hx.count.toLocaleString()}
              </text>
              <text
                x={cx}
                y={cy + 9}
                textAnchor="middle"
                fontSize="11"
                fontWeight="700"
                fill={hx.textColor}
              >
                {hx.shortLabel}
              </text>
              <text
                x={cx}
                y={cy + 25}
                textAnchor="middle"
                fontSize="11"
                fontWeight="700"
                fill={hx.textColor}
                opacity="0.9"
              >
                {hx.pct}%
              </text>
            </g>
          );
        })}
      </svg>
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
        <span><i style={{ background: DASHBOARD_THEME_COLORS.blue700 }} />Paid</span>
        <span><i style={{ background: DASHBOARD_THEME_COLORS.blue100, border: "1px solid #93c5fd" }} />Not paid: no account</span>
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
            const gradId = `cyl-blue-${idx}`;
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
                      <stop offset="0%" stopColor={DASHBOARD_THEME_COLORS.blue900} />
                      <stop offset="50%" stopColor={DASHBOARD_THEME_COLORS.blue700} />
                      <stop offset="100%" stopColor={DASHBOARD_THEME_COLORS.blue800} />
                    </linearGradient>
                    <filter id={`cyl-sh-${idx}`} x="-10%" y="-10%" width="120%" height="120%">
                      <feDropShadow dx="0" dy="2" stdDeviation="2" floodColor={DASHBOARD_THEME_COLORS.blue900} floodOpacity="0.16" />
                    </filter>
                  </defs>
                  {/* Full entitled pale blue cylinder */}
                  <g filter={`url(#cyl-sh-${idx})`}>
                    <path
                      d={`M6,${topY} L6,${botY} A22,6 0 0,0 50,${botY} L50,${topY} Z`}
                      fill={DASHBOARD_THEME_COLORS.blue50}
                      stroke={DASHBOARD_THEME_COLORS.blue100}
                      strokeWidth="1"
                    />
                    <ellipse cx="28" cy={topY} rx="22" ry="6" fill={DASHBOARD_THEME_COLORS.blue100} stroke="#93c5fd" strokeWidth="1" />
                  </g>
                  {/* Paid filled navy-to-royal-blue lower portion */}
                  {paidH > 0 && (
                    <g>
                      <path
                        d={`M6,${paidTopY} L6,${botY} A22,6 0 0,0 50,${botY} L50,${paidTopY} Z`}
                        fill={`url(#${gradId})`}
                      />
                      <ellipse cx="28" cy={paidTopY} rx="22" ry="6" fill={DASHBOARD_THEME_COLORS.blue600} />
                    </g>
                  )}
                  <text
                    x="28"
                    y={Math.max(topY + 14, (topY + botY) / 2 + 4)}
                    textAnchor="middle"
                    fontSize="12"
                    fontWeight="800"
                    fill={paidH > totalH * 0.45 ? "#FFFFFF" : DASHBOARD_THEME_COLORS.textPrimary}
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
  const yCeil = Math.ceil((maxKits * 1.2) / 5) * 5 || 10;
  const ticks = [0, Math.round(yCeil * 0.25), Math.round(yCeil * 0.5), Math.round(yCeil * 0.75), yCeil];

  const barCoords = data.items.map((it, idx) => {
    const cx = leftPad + idx * colW + colW / 2;
    const h = Math.max(14, Math.round((plotH * it.kits) / yCeil));
    const topY = topPad + plotH - h;
    const botY = topPad + plotH;
    return { ...it, cx, topY, botY, h };
  });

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
              <linearGradient id="arr-grad-navy" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={DASHBOARD_THEME_COLORS.blue700} />
                <stop offset="100%" stopColor={DASHBOARD_THEME_COLORS.blue900} />
              </linearGradient>
            </defs>
            {/* Horizontal guide lines & y ticks */}
            {ticks.map((t) => {
              const y = topPad + plotH - Math.round((plotH * t) / yCeil);
              return (
                <g key={t}>
                  <line x1={leftPad} y1={y} x2={svgW - rightPad} y2={y} stroke="#E2E8F0" strokeWidth="1" />
                  <text x={leftPad - 6} y={y + 3} textAnchor="end" fontSize="9.5" fill={DASHBOARD_THEME_COLORS.textMuted}>
                    {t}
                  </text>
                </g>
              );
            })}
            {/* Arrow/house-topped bars in navy-to-royal-blue gradient */}
            {barCoords.map((b) => {
              const halfW = 19;
              const shoulderY = Math.min(b.botY - 4, b.topY + 12);
              return (
                <g key={b.warehouse}>
                  <title>{`${b.warehouse}: ${b.kits} kits (${b.agencySummary})`}</title>
                  <polygon
                    points={`${b.cx - halfW},${b.botY} ${b.cx - halfW},${shoulderY} ${b.cx},${b.topY} ${b.cx + halfW},${shoulderY} ${b.cx + halfW},${b.botY}`}
                    fill="url(#arr-grad-navy)"
                  />
                </g>
              );
            })}
            {/* Smooth guide line + dots + value labels in Flag Gold */}
            {linePts.length > 1 && <path d={pathD} fill="none" stroke={DASHBOARD_THEME_COLORS.ugGold} strokeWidth="2" />}
            {barCoords.map((b, idx) => {
              const pt = linePts[idx];
              return (
                <g key={`dot-${b.warehouse}`}>
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r="4"
                    fill={DASHBOARD_THEME_COLORS.ugGold}
                    stroke={DASHBOARD_THEME_COLORS.blue900}
                    strokeWidth="1.2"
                  />
                  <text
                    x={pt.x}
                    y={Math.max(11, pt.y - 6)}
                    textAnchor="middle"
                    fontSize="11.5"
                    fontWeight="800"
                    fill={DASHBOARD_THEME_COLORS.ugGold}
                    stroke={DASHBOARD_THEME_COLORS.blue900}
                    strokeWidth="0.7"
                    paintOrder="stroke"
                  >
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
                <span className="ov-arrow-pill" style={{ background: DASHBOARD_THEME_COLORS.blue900 }} title={b.warehouse}>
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
            style={{ accentColor: DASHBOARD_THEME_COLORS.blue700 }}
            aria-label="Scroll warehouses"
          />
          <span>More</span>
        </div>
      )}
    </div>
  );
}
