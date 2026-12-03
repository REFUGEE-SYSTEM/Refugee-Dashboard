import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DASHBOARD_CONFIGS } from "../config/dashboards.js";
import { formatCodeLabel } from "../config/labels.js";
import { AXIS_TEXT, GRID_LINE, PANEL_HUES, PRIMARY_INK, SEMANTIC_COLORS } from "../config/paletteTokens.js";
import { buildQuery, fetchJson, fmtCell, formatTimeHHMM, isSmallGroup } from "../utils/formatters.js";
const INITIAL_FILTERS = {};
import ChartPanel from "./shared/ChartPanel.jsx";
import DashboardShell from "./shared/DashboardShell.jsx";
import EChartCard from "./EChartCard.jsx";
import ExpandBtn from "./shared/ExpandBtn.jsx";
import { SidebarSelect } from "./shared/DashboardSidebar.jsx";
import UgandaDistrictMapCanvas, { MAP_NO_RECORDS_COLOR } from "./shared/UgandaDistrictMapCanvas.jsx";

const BEN_NAME_MAP = {
  Kalanga: "Kalangala",
  Kitagwenga: "Kitagwenda",
  Rubirzi: "Rubirizi",
  "Madi Okollo": "Madi-Okollo",
};

function BeneficiariesMap({ districtsData, loading, zoomedDistrict, onZoomDistrict, className = "ov-ben-map-box" }) {
  const items = districtsData?.items || [];
  const notRecorded = districtsData?.not_recorded_count?.value ?? 0;
  const topN = Number(districtsData?.highlight_top_n ?? 5);
  const mapHues = PANEL_HUES.beneficiaries.mapDistricts;

  const withRecords = useMemo(
    () => items.filter((i) => (i.value ?? 0) > 0 || i.suppressed),
    [items]
  );
  const topDistricts = useMemo(
    () =>
      withRecords.slice(0, topN).map((item, idx) => ({
        ...item,
        color: mapHues.topHues[idx % mapHues.topHues.length],
      })),
    [withRecords, topN, mapHues]
  );
  const topColorByName = useMemo(() => {
    const m = new Map();
    for (const d of topDistricts) {
      m.set(d.district.toLowerCase(), d.color);
    }
    return m;
  }, [topDistricts]);
  const otherDistrictsCount = Math.max(0, withRecords.length - topDistricts.length);

  const seriesData = useMemo(() => {
    const out = withRecords.map((i) => {
      const val = i.suppressed ? 1 : (i.value ?? 0);
      const topColor = topColorByName.get(i.district.toLowerCase());
      const isTop = Boolean(topColor);
      const isSelected = Boolean(zoomedDistrict && zoomedDistrict.toLowerCase() === i.district.toLowerCase());
      const areaColor = isTop ? topColor : mapHues.otherTint;
      return {
        name: i.district,
        value: val,
        rawValue: fmtCell(i),
        region: formatCodeLabel(i.region),
        received: fmtCell(i.received),
        approved: fmtCell(i.approved),
        pending: fmtCell(i.pending),
        rejected: fmtCell(i.rejected),
        settlements: (i.settlements || []).map(formatCodeLabel).join(", "),
        hasRhino: (i.settlements || []).includes("RHINO_CAMP"),
        selected: isSelected,
        itemStyle: {
          areaColor,
          borderColor: isSelected ? "#173456" : "#ffffff",
          borderWidth: isSelected ? 2 : 1.5,
        },
        emphasis: {
          label: { show: isSelected },
          itemStyle: { areaColor, borderColor: "#173456", borderWidth: 2 },
        },
        label: isSelected
          ? { show: true, formatter: i.district, fontSize: 12, fontWeight: 700, color: "#ffffff", textBorderColor: "#173456", textBorderWidth: 2 }
          : { show: false },
      };
    });
    if (zoomedDistrict && !withRecords.some((i) => i.district.toLowerCase() === zoomedDistrict.toLowerCase())) {
      out.push({
        name: zoomedDistrict,
        value: 0,
        rawValue: "0",
        selected: true,
        itemStyle: { areaColor: MAP_NO_RECORDS_COLOR, borderColor: "#173456", borderWidth: 2 },
        label: { show: true, formatter: zoomedDistrict, fontSize: 12, fontWeight: 700, color: "#173456" },
      });
    }
    return out;
  }, [withRecords, topColorByName, zoomedDistrict, mapHues]);

  const zoomedItem = useMemo(
    () => (zoomedDistrict ? withRecords.find((i) => i.district.toLowerCase() === zoomedDistrict.toLowerCase()) : null),
    [withRecords, zoomedDistrict]
  );

  const tooltipFormatter = useCallback((params) => {
    const name = params?.name || "";
    if (!name) return "";
    const d = params.data;
    if (!d || d.rawValue === undefined || !Number.isFinite(Number(d.value)) || Number(d.value) === 0) {
      return `<b>${name}</b><br/>No beneficiaries`;
    }
    const rhinoNote = d.hasRhino
      ? "<br/><i>Rhino Camp spans Madi-Okollo and Terego; shown under Madi-Okollo</i>"
      : "";
    return (
      `<b>${name}</b> (${d.region})<br/>` +
      `Beneficiaries: <b>${d.rawValue}</b><br/>` +
      `Received: <b>${d.received}</b> · Approved: <b>${d.approved}</b> · Pending: <b>${d.pending}</b> · Rejected/failed: <b>${d.rejected}</b><br/>` +
      `Settlements: ${d.settlements}${rhinoNote}`
    );
  }, []);

  const handleDistrictClick = useCallback(
    (params) => {
      if (!params?.name) return;
      onZoomDistrict((prev) => (prev && prev.toLowerCase() === params.name.toLowerCase() ? "" : params.name));
    },
    [onZoomDistrict]
  );

  return (
    <div className="ov-ben-map-wrap">
      <div className="ov-ben-map-stage">
        <UgandaDistrictMapCanvas
          seriesName="Beneficiaries by district"
          seriesData={seriesData}
          nameMap={BEN_NAME_MAP}
          tooltipFormatter={tooltipFormatter}
          onDistrictClick={handleDistrictClick}
          isolateDistrict={zoomedDistrict}
          silentUnmatched={false}
          selectedMode={false}
          showWaterBodies={true}
          loading={loading}
          className={className}
        />
        {zoomedDistrict && (
          <div className="ov-ben-zoom-card" role="region" aria-label={`Details for ${zoomedDistrict}`}>
            <div className="ov-ben-zoom-card-head">
              <span>{zoomedItem ? `${zoomedItem.district} (${formatCodeLabel(zoomedItem.region)})` : zoomedDistrict}</span>
              <button
                type="button"
                className="ov-ben-reset-btn"
                onClick={() => onZoomDistrict("")}
              >
                Back to all districts
              </button>
            </div>
            {zoomedItem ? (
              <>
                <div>Beneficiaries: <strong>{fmtCell(zoomedItem)}</strong></div>
                <div>
                  Received: <strong>{fmtCell(zoomedItem.received)}</strong> · Approved: <strong>{fmtCell(zoomedItem.approved)}</strong> · Pending: <strong>{fmtCell(zoomedItem.pending)}</strong> · Rejected: <strong>{fmtCell(zoomedItem.rejected)}</strong>
                </div>
                <div>Settlements: {(zoomedItem.settlements || []).map(formatCodeLabel).join(", ")}</div>
              </>
            ) : (
              <div>No beneficiaries recorded</div>
            )}
          </div>
        )}
      </div>
      <div className="ov-ben-map-legend">
        <span className="ov-ben-scale">
          {topDistricts.map((td) => {
            const active = Boolean(zoomedDistrict && zoomedDistrict.toLowerCase() === td.district.toLowerCase());
            return (
              <button
                key={td.district}
                type="button"
                className={`ov-ben-chip${active ? " is-active" : ""}`}
                onClick={() => onZoomDistrict(active ? "" : td.district)}
                title={`Select ${td.district} (${fmtCell(td)} beneficiaries)`}
              >
                <span style={{ width: 8, height: 8, borderRadius: 2, backgroundColor: td.color }} />
                <span>{td.district}</span>
              </button>
            );
          })}
          {otherDistrictsCount > 0 && (
            <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
              <span style={{ width: 8, height: 8, borderRadius: 2, backgroundColor: mapHues.otherTint }} />
              <span>Other districts: {otherDistrictsCount}</span>
            </span>
          )}
          <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
            <span style={{ width: 8, height: 8, borderRadius: 2, backgroundColor: MAP_NO_RECORDS_COLOR, border: "1px solid #CBD5E1" }} />
            <span>No records</span>
          </span>
        </span>
        <span>
          Not recorded: <strong>{notRecorded}</strong>
        </span>
      </div>
    </div>
  );
}

function LiquidFillPaid({ received, notPaid, paidPct }) {
  const hues = PANEL_HUES.beneficiaries.paidVsUnpaid;
  const [phase, setPhase] = useState(0);

  useEffect(() => {
    const reduceMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduceMotion) return;
    let raf = null;
    let last = performance.now();
    const tick = (now) => {
      const dt = (now - last) / 1000;
      last = now;
      setPhase((p) => (p + dt * 1.8) % (Math.PI * 2));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  const liquidOption = useMemo(() => {
    const ratio = Math.max(0, Math.min(1, Number(paidPct || 0) / 100));
    return {
      tooltip: {
        trigger: "item",
        formatter: () => `Received payment: <b>${fmtCell(received)}</b><br/>Not yet paid: <b>${fmtCell(notPaid)}</b><br/>Share paid: <b>${paidPct}%</b>`,
      },
      series: [
        {
          type: "custom",
          coordinateSystem: "none",
          renderItem: (_params, api) => {
            const w = api.getWidth();
            const h = api.getHeight();
            const r = Math.max(36, Math.min(w, h) * 0.43);
            const cx = w / 2;
            const cy = h / 2;
            const waterTop = cy + r - 2 * r * ratio;
            const amp = ratio > 0 && ratio < 1 ? 4.5 : 0;
            const pts = [];
            const steps = 28;
            for (let i = 0; i <= steps; i++) {
              const x = cx - r + (2 * r * i) / steps;
              const y = waterTop + Math.sin((i / steps) * Math.PI * 2 + phase) * amp;
              pts.push([x, y]);
            }
            pts.push([cx + r, cy + r + 4], [cx - r, cy + r + 4]);
            return {
              type: "group",
              children: [
                {
                  type: "circle",
                  shape: { cx, cy, r },
                  style: { fill: "#F0F9FF", stroke: hues.paid, lineWidth: 3 },
                },
                {
                  type: "polygon",
                  shape: { points: pts },
                  style: { fill: hues.paid, opacity: 0.88 },
                  clipPath: { type: "circle", shape: { cx, cy, r: r - 2 } },
                },
                {
                  type: "text",
                  style: {
                    text: `${paidPct}%`,
                    x: cx,
                    y: cy,
                    textAlign: "center",
                    textVerticalAlign: "middle",
                    fontSize: 18,
                    fontWeight: 800,
                    fill: ratio > 0.55 ? "#FFFFFF" : PRIMARY_INK,
                  },
                },
              ],
            };
          },
          data: [paidPct],
        },
      ],
    };
  }, [paidPct, phase, hues, received, notPaid]);

  return (
    <div className="ov-liquid-wrap">
      <div className="ov-liquid-chart">
        <EChartCard title="" loading={false} isEmpty={false} option={liquidOption} />
      </div>
      <div className="ov-pill-legend">
        <span className="ov-pill">
          <span className="ov-pill-dot" style={{ backgroundColor: hues.paid }} />
          <span>Received payment</span>
          <strong>{fmtCell(received)}</strong>
        </span>
        <span className="ov-pill">
          <span className="ov-pill-dot" style={{ backgroundColor: hues.unpaidStroke }} />
          <span>Not yet paid</span>
          <strong>{fmtCell(notPaid)}</strong>
        </span>
      </div>
    </div>
  );
}

function InKindBulletList({ items }) {
  const hues = PANEL_HUES.beneficiaries.inKind;
  if (!items.length) {
    return <div className="empty-state">No in-kind distributions recorded yet</div>;
  }
  return (
    <div className="ov-bullet-list">
      {items.map((it) => {
        const entitled = Number(it.entitled_qty || 0);
        const delivered = Number(it.delivered_qty || 0);
        const scaleMax = Math.max(1, entitled, delivered) * 1.1;
        const barPct = Math.min(100, (delivered / scaleMax) * 100);
        const targetPct = Math.min(99, (entitled / scaleMax) * 100);
        return (
          <div className="ov-bullet-row" key={`${it.item_name}-${it.unit}`}>
            <div className="ov-bullet-meta">
              <strong>{formatCodeLabel(it.item_name)} ({it.unit})</strong>
              <span>
                Delivered <strong>{delivered.toLocaleString()}</strong> / Entitled <strong>{entitled.toLocaleString()} {it.unit}</strong>
              </span>
            </div>
            <div className="ov-bullet-track" role="img" aria-label={`${formatCodeLabel(it.item_name)}: delivered ${delivered} of ${entitled} ${it.unit}`}>
              <div className="ov-bullet-bar" style={{ width: `${barPct}%`, backgroundColor: hues.delivered }} />
              <div className="ov-bullet-target" style={{ left: `${targetPct}%`, backgroundColor: hues.entitled }} title={`Entitled: ${entitled.toLocaleString()} ${it.unit}`} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function PbmsDashboard() {
  const [filtersMeta, setFiltersMeta] = useState(null);
  const [filters, setFilters] = useState({});
  const [refreshTick, setRefreshTick] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [summary, setSummary] = useState(null);
  const [asOf, setAsOf] = useState(() => formatTimeHHMM(new Date()));
  const [expandedPanel, setExpandedPanel] = useState(null);
  const [zoomedDistrict, setZoomedDistrict] = useState("");
  const lastExpandBtnRef = useRef(null);

  useEffect(() => {
    fetchJson("/api/pbms/beneficiaries/filters")
      .then(setFiltersMeta)
      .catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape" && zoomedDistrict && !expandedPanel) {
        setZoomedDistrict("");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [zoomedDistrict, expandedPanel]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    const qs = buildQuery(filters);

    fetchJson(`/api/pbms/beneficiaries/summary${qs}`)
      .then((sumRes) => {
        if (!cancelled) {
          setSummary(sumRes);
          setAsOf(formatTimeHHMM(new Date()));
        }
      })
      .catch((e) => {
        if (!cancelled) setError(e.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [filters, refreshTick]);

  const setFilter = useCallback((key, value) => {
    setZoomedDistrict("");
    setFilters((prev) => {
      const next = { ...prev, [key]: value };
      if (key === "programme") next.cycle_name = "";
      if (key === "region") next.settlement = "";
      return next;
    });
  }, []);

  const activeFilterCount = useMemo(
    () => Object.values(filters).filter((v) => v !== undefined && v !== null && v !== "").length,
    [filters]
  );

  const pbmsCycles = useMemo(() => {
    if (!filtersMeta?.cycles) return [];
    const list = filters.programme
      ? filtersMeta.cycles.filter((c) => c.programme === filters.programme)
      : filtersMeta.cycles;
    return Array.from(new Set(list.map((c) => c.cycle_name)));
  }, [filtersMeta, filters.programme]);

  const settlementOptions = useMemo(() => {
    const map = filtersMeta?.settlements_by_region || {};
    if (filters.region) return map[filters.region] || [];
    const all = new Set();
    Object.values(map).forEach((arr) => arr.forEach((s) => all.add(s)));
    return Array.from(all).sort();
  }, [filtersMeta, filters.region]);

  const openPanel = (panelId, e) => {
    lastExpandBtnRef.current = e?.currentTarget || null;
    setExpandedPanel(panelId);
  };

  const k = summary?.kpis || {};
  const progStatusItems = summary?.status_by_programme || [];
  const paidData = summary?.paid_vs_unpaid || {};
  const pyramidItems = summary?.who_is_covered || [];
  const distData = summary?.districts || {};
  const failureItems = summary?.failure_reasons || [];
  const inKindData = summary?.in_kind || { items: [], by_cycle: [] };
  const inKindItems = inKindData.items || [];
  const inKindByCycle = inKindData.by_cycle || [];

  const rejRate = Number(k.rejection_rate_pct?.value ?? 0);
  const covPct = Number(k.coverage_pct?.value ?? 0);

  // G2: Six KPI cards in required order
  const kpiCards = useMemo(
    () => [
      {
        tone: "sand",
        label: "Beneficiaries",
        value: fmtCell(k.beneficiaries),
        sub: "People on >=1 list",
        title: "Distinct registered refugees appearing on at least one programme list. Equals Approved + Pending + Rejected / failed + Received payment.",
        small: isSmallGroup(k.beneficiaries),
      },
      {
        tone: "emerald",
        label: "Approved",
        value: fmtCell(k.approved),
        sub: "Awaiting payment",
        title: "Exclusive status (priority 2): beneficiaries not yet paid whose most recent programme list is approved.",
        small: isSmallGroup(k.approved),
      },
      {
        tone: "amber",
        label: "Pending",
        value: fmtCell(k.pending),
        sub: "Awaiting approval",
        title: "Exclusive status (priority 3): beneficiaries not yet paid or approved whose most recent programme list is pending.",
        small: isSmallGroup(k.pending),
      },
      {
        tone: "rose",
        label: "Rejected / failed",
        value: fmtCell(k.rejected),
        sub: `${rejRate}% of beneficiaries`,
        ringPct: rejRate,
        ringColor: SEMANTIC_COLORS.reversed,
        title: "Exclusive status (priority 4): beneficiaries whose most recent list is rejected, eligibility failed, or envelope creation failed.",
        small: isSmallGroup(k.rejected),
      },
      {
        tone: "olive",
        label: "Received payment",
        value: fmtCell(k.received_payment),
        sub: "Reconciled in Bridge",
        title: "Exclusive status (priority 1): beneficiaries with at least one reconciled cash disbursement (amount > 0, no reversal).",
        small: isSmallGroup(k.received_payment),
      },
      {
        tone: "violet",
        label: "Coverage",
        value: `${covPct}%`,
        sub: `${fmtCell(k.beneficiaries)} of ${fmtCell(k.total_registered)}`,
        ringPct: covPct,
        ringColor: SEMANTIC_COLORS.shipped,
        title: "Beneficiaries as a share of all registered refugees.",
      },
    ],
    [k, rejRate, covPct]
  );

  // 2. Status by programme (Sankey diagram — Indigo family for programmes + status accents)
  const progSankeyOption = useMemo(() => {
    const h = PANEL_HUES.beneficiaries.statusByProgramme;
    const statusDefs = [
      { key: "received", label: "Received", color: h.received },
      { key: "approved", label: "Approved", color: h.approved },
      { key: "pending", label: "Pending", color: h.pending },
      { key: "rejected", label: "Rejected", color: h.rejected },
    ];
    const nodes = [];
    const links = [];
    const seenStatus = new Set();
    progStatusItems.forEach((p, idx) => {
      nodes.push({
        name: p.programme,
        itemStyle: { color: idx % 2 === 0 ? h.programme : h.programmeAlt },
      });
      for (const st of statusDefs) {
        const val = p[st.key]?.value ?? 0;
        if (val > 0) {
          seenStatus.add(st.label);
          links.push({ source: p.programme, target: st.label, value: val });
        }
      }
    });
    for (const st of statusDefs) {
      if (seenStatus.has(st.label)) {
        nodes.push({ name: st.label, itemStyle: { color: st.color } });
      }
    }
    return {
      tooltip: {
        trigger: "item",
        formatter: (p) =>
          p.dataType === "edge"
            ? `<b>${p.data.source}</b> → <b>${p.data.target}</b>: <b>${p.data.value}</b>`
            : `<b>${p.name}</b>: <b>${p.value}</b>`,
      },
      series: [
        {
          type: "sankey",
          left: 6,
          right: 80,
          top: 8,
          bottom: 8,
          nodeWidth: 12,
          nodeGap: 10,
          emphasis: { focus: "adjacency" },
          lineStyle: { color: "gradient", curveness: 0.45, opacity: 0.42 },
          label: { fontSize: 10, color: PRIMARY_INK },
          labelLayout: { hideOverlap: true },
          data: nodes,
          links,
        },
      ],
    };
  }, [progStatusItems]);

  // 3. Paid vs not yet paid (Pictogram / icon array)
  const recVal = paidData.received?.value ?? 0;
  const notPaidVal = paidData.not_paid?.value ?? 0;
  const paidTot = recVal + notPaidVal;
  const paidPct = paidTot > 0 ? Number(((recVal / paidTot) * 100).toFixed(1)) : 0;

  // 4. Age & gender profile (Heatmap matrix — Violet / Purple family, swapped from Radar used on :8481)
  const ageGenderHeatmapOption = useMemo(() => {
    const ageCols = pyramidItems.map((r) => r.age_group);
    const genders = ["Female", "Male"];
    const cells = [];
    let maxCell = 1;
    pyramidItems.forEach((r, xIdx) => {
      const fVal = r.female?.value ?? 0;
      const mVal = r.male?.value ?? 0;
      maxCell = Math.max(maxCell, fVal, mVal);
      cells.push([xIdx, 0, fVal]);
      cells.push([xIdx, 1, mVal]);
    });
    return {
      tooltip: {
        position: "top",
        formatter: (p) => {
          const [xIdx, yIdx, val] = p.value || [];
          return `<b>${genders[yIdx]} · Age ${ageCols[xIdx]}</b><br/>Beneficiaries: <b>${val}</b>`;
        },
      },
      grid: { left: 48, right: 10, top: 10, bottom: 26 },
      xAxis: {
        type: "category",
        data: ageCols,
        axisLine: { lineStyle: { color: GRID_LINE } },
        axisLabel: { fontSize: 10, color: AXIS_TEXT },
      },
      yAxis: {
        type: "category",
        data: genders,
        axisLine: { lineStyle: { color: GRID_LINE } },
        axisLabel: { fontSize: 10.5, color: PRIMARY_INK },
      },
      visualMap: {
        min: 0,
        max: maxCell,
        show: false,
        inRange: { color: PANEL_HUES.beneficiaries.ageGenderHeatmap.scale },
      },
      series: [
        {
          type: "heatmap",
          data: cells,
          label: { show: true, fontSize: 10.5, fontWeight: 700, color: PRIMARY_INK },
          itemStyle: { borderColor: "#ffffff", borderWidth: 2, borderRadius: 4 },
        },
      ],
    };
  }, [pyramidItems]);

  // 5. Why rejected or failed (Nightingale rose — Crimson / Rose-Red family)
  const failureRoseData = useMemo(
    () =>
      failureItems.map((f, idx) => ({
        name: f.reason,
        value: f.value ?? 0,
        what_it_means: f.what_it_means,
        color: PANEL_HUES.beneficiaries.whyRejected.shades[idx % PANEL_HUES.beneficiaries.whyRejected.shades.length],
      })),
    [failureItems]
  );

  const failureRoseOption = useMemo(
    () => ({
      tooltip: {
        trigger: "item",
        formatter: (p) => {
          const item = failureRoseData[p.dataIndex];
          return `<b>${p.name}</b><br/>List entries: <b>${p.value}</b><br/>${item?.what_it_means || ""}`;
        },
      },
      series: [
        {
          type: "pie",
          roseType: "area",
          radius: ["16%", "84%"],
          center: ["50%", "52%"],
          itemStyle: { borderRadius: 4, borderColor: "#ffffff", borderWidth: 1.5 },
          label: { show: false },
          labelLine: { show: false },
          data: failureRoseData.map((d) => ({
            name: d.name,
            value: d.value,
            itemStyle: { color: d.color },
          })),
        },
      ],
    }),
    [failureRoseData]
  );

  const expandedModalConfig = useMemo(() => {
    if (!expandedPanel) return null;
    const map = {
      statusProg: {
        title: "Status by programme",
        subtitle: "Exclusive status per programme; programme totals can exceed Beneficiaries",
        option: progSankeyOption,
        columns: ["Programme", "Received", "Approved", "Pending", "Rejected", "Total"],
        rows: progStatusItems.map((p) => [p.programme, fmtCell(p.received), fmtCell(p.approved), fmtCell(p.pending), fmtCell(p.rejected), fmtCell(p.total)]),
      },
      paid: {
        title: "Paid vs not yet paid",
        customBody: <LiquidFillPaid received={paidData.received} notPaid={paidData.not_paid} paidPct={paidPct} />,
        columns: ["Status", "People"],
        rows: [
          ["Received payment", fmtCell(paidData.received)],
          ["Not yet paid", fmtCell(paidData.not_paid)],
        ],
      },
      pyramid: {
        title: "Age & gender profile",
        subtitle: "Beneficiaries by age group and gender",
        option: ageGenderHeatmapOption,
        columns: ["Age group", "Female", "Male"],
        rows: pyramidItems.map((r) => [r.age_group, fmtCell(r.female), fmtCell(r.male)]),
      },
      map: {
        title: "Beneficiaries by district",
        subtitle: "Rhino Camp spans Madi-Okollo and Terego; shown under Madi-Okollo",
        isMap: true,
        customBody: (
          <BeneficiariesMap
            districtsData={distData}
            loading={loading}
            zoomedDistrict={zoomedDistrict}
            onZoomDistrict={setZoomedDistrict}
            className="ov-modal-map-canvas"
          />
        ),
        columns: ["Region", "District / City", "Settlements", "Beneficiaries"],
        rows: [
          ...(distData.items || []).map((d) => [
            formatCodeLabel(d.region),
            d.district,
            (d.settlements || []).map(formatCodeLabel).join(", "),
            fmtCell(d),
          ]),
          ...(distData.unmapped || []).map((u) => [
            formatCodeLabel(u.region),
            `${formatCodeLabel(u.settlement)} (no polygon)`,
            formatCodeLabel(u.settlement),
            fmtCell(u),
          ]),
          ["—", "Not recorded", "—", fmtCell(distData.not_recorded_count)],
        ],
      },
      failures: {
        title: "Why rejected or failed",
        subtitle: "List entries (approval rejected, eligibility or envelope failed)",
        option: failureItems.length ? failureRoseOption : null,
        columns: ["Category", "What it means", "List entries"],
        rows: failureItems.length
          ? failureItems.map((f) => [f.reason, f.what_it_means, fmtCell(f)])
          : [["No rejections or failures", "All beneficiary lists succeeded.", "0"]],
      },
      inKind: {
        title: "In-kind distribution",
        subtitle: "Commodity items (never mixed with UGX cash or across units)",
        customBody: <InKindBulletList items={inKindItems} />,
        columns: ["Programme", "Cycle", "Item", "Unit", "Entitled", "Delivered", "Beneficiaries"],
        rows: inKindByCycle.length
          ? inKindByCycle.map((r) => [
            r.programme,
            r.cycle_name,
            formatCodeLabel(r.item_name),
            r.unit,
            `${Number(r.entitled_qty || 0).toLocaleString()} ${r.unit}`,
            `${Number(r.delivered_qty || 0).toLocaleString()} ${r.unit}`,
            fmtCell(r.beneficiaries),
          ])
          : [["—", "—", "No in-kind distributions recorded yet", "—", "0", "0", "0"]],
      },
    };
    return map[expandedPanel] || null;
  }, [expandedPanel, progSankeyOption, progStatusItems, paidData, paidPct, ageGenderHeatmapOption, pyramidItems, distData, loading, zoomedDistrict, failureItems, failureRoseOption, inKindItems, inKindByCycle]);

  const config = DASHBOARD_CONFIGS.pbms;

  return (
    <DashboardShell
      config={config}
      asOf={asOf}
      loading={loading}
      error={error}
      activeFilterCount={activeFilterCount}
      onClearFilters={() => {
        setZoomedDistrict("");
        setFilters(INITIAL_FILTERS);
      }}
      onRefresh={() => setRefreshTick((n) => n + 1)}
      kpiCards={kpiCards}
      expandedPanel={expandedModalConfig}
      onCloseExpanded={() => setExpandedPanel(null)}
      returnFocusRef={lastExpandBtnRef}
      panelsGridClass="ov-ben-grid"
      filterControls={(dispatchSide) => (
        <>
          {config.filterDefs.map((fd) => {
            let opts = [];
            if (fd.key === "cycle_name") opts = pbmsCycles;
            else if (fd.key === "settlement") opts = settlementOptions;
            else opts = filtersMeta?.[fd.metaKey] || [];
            const needsLabel = ["approval_status", "payment_status", "region", "settlement", "gender"].includes(fd.key);
            return (
              <SidebarSelect
                key={fd.key}
                id={fd.id}
                label={fd.label}
                value={filters[fd.key] || ""}
                options={opts}
                formatOption={needsLabel ? formatCodeLabel : undefined}
                onChange={(v) => setFilter(fd.key, v)}
                onSelectOpen={() => dispatchSide({ type: "SELECT_OPEN" })}
                onSelectClose={() => dispatchSide({ type: "SELECT_CLOSE" })}
              />
            );
          })}
        </>
      )}
      panelsContent={
        <>
          {/* Left Portrait Map (4 cols x 2 rows) */}
          <ChartPanel
            title="Beneficiaries by district"
            subtitle="Rhino Camp spans Madi-Okollo and Terego; shown under Madi-Okollo"
            className="ov-ben-map-portrait"
            extraHeader={
              zoomedDistrict ? (
                <button
                  type="button"
                  className="ov-ben-reset-btn"
                  onClick={() => setZoomedDistrict("")}
                >
                  Back to all districts
                </button>
              ) : null
            }
            onExpand={(e) => openPanel("map", e)}
          >
            <BeneficiariesMap
              districtsData={distData}
              loading={loading}
              zoomedDistrict={zoomedDistrict}
              onZoomDistrict={setZoomedDistrict}
            />
          </ChartPanel>

          {/* Right Row 1 (rebalanced 3 panels): Sankey + Liquid-fill + Heatmap */}
          <div className="ov-ben-right-r1">
            <EChartCard
              title="Status by programme"
              subtitle="Exclusive per programme; can sum > Beneficiaries"
              loading={loading}
              isEmpty={!progStatusItems.length}
              option={progSankeyOption}
              headerAction={<ExpandBtn title="Status by programme" onClick={(e) => openPanel("statusProg", e)} />}
            />

            <ChartPanel
              title="Paid vs not yet paid"
              subtitle="Share of beneficiaries paid"
              onExpand={(e) => openPanel("paid", e)}
            >
              {loading ? (
                <div className="empty-state" role="status">Loading…</div>
              ) : !paidTot ? (
                <div className="empty-state">No beneficiaries match filters.</div>
              ) : (
                <LiquidFillPaid received={paidData.received} notPaid={paidData.not_paid} paidPct={paidPct} />
              )}
            </ChartPanel>

            <EChartCard
              title="Age & gender profile"
              subtitle="Beneficiaries by age group and gender"
              loading={loading}
              isEmpty={!pyramidItems.length}
              option={ageGenderHeatmapOption}
              headerAction={<ExpandBtn title="Age & gender profile" onClick={(e) => openPanel("pyramid", e)} />}
            />
          </div>

          {/* Right Row 2 (4 + 4 cols): Nightingale rose + In-kind bullet charts */}
          <ChartPanel
            title="Why rejected or failed"
            subtitle="List entries (rejected / failed)"
            className="ov-ben-r2-a"
            onExpand={(e) => openPanel("failures", e)}
          >
            {loading ? (
              <div className="empty-state" role="status">Loading…</div>
            ) : !failureItems.length ? (
              <div className="empty-state">No rejections or failures</div>
            ) : (
              <div className="ov-rose-wrap">
                <div className="ov-rose-chart">
                  <EChartCard title="" loading={false} isEmpty={false} option={failureRoseOption} />
                </div>
                <div className="ov-rose-legend">
                  {failureRoseData.map((d) => (
                    <div className="ov-rose-item" key={d.name} title={`${d.name}: ${d.what_it_means}`}>
                      <span className="ov-rose-item-label">
                        <span className="ov-pill-dot" style={{ backgroundColor: d.color }} />
                        <span>{d.name}</span>
                      </span>
                      <strong>{d.value}</strong>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </ChartPanel>

          <ChartPanel
            title="In-kind distribution"
            subtitle="Commodity items (separate from UGX)"
            className="ov-ben-r2-b"
            onExpand={(e) => openPanel("inKind", e)}
          >
            {loading ? (
              <div className="empty-state" role="status">Loading…</div>
            ) : (
              <InKindBulletList items={inKindItems} />
            )}
          </ChartPanel>
        </>
      }
    />
  );
}
