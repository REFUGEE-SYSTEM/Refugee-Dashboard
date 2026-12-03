import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DASHBOARD_CONFIGS } from "../config/dashboards.js";
import { formatCodeLabel } from "../config/labels.js";
import { AXIS_TEXT, CAT_PALETTE, GRID_LINE, PRIMARY_INK, SEMANTIC_COLORS } from "../config/paletteTokens.js";
import { buildQuery, fetchJson, fmtCell, formatTimeHHMM, isSmallGroup } from "../utils/formatters.js";
const INITIAL_FILTERS = {};
import ChartPanel from "./shared/ChartPanel.jsx";
import DashboardShell from "./shared/DashboardShell.jsx";
import EChartCard from "./EChartCard.jsx";
import ExpandBtn from "./shared/ExpandBtn.jsx";
import { SidebarSelect } from "./shared/DashboardSidebar.jsx";
import UgandaDistrictMapCanvas from "./shared/UgandaDistrictMapCanvas.jsx";
import { HIGHLIGHTED_DISTRICTS, MAP_NO_RECORDS_COLOR, MAP_OTHER_STEPS, getOtherStepColor } from "./UgandaMapCard.jsx";

const BEN_NAME_MAP = {
  Kalanga: "Kalangala",
  Kitagwenga: "Kitagwenda",
  Rubirzi: "Rubirizi",
  "Madi Okollo": "Madi-Okollo",
};

function shortProgLabel(name, idx) {
  if (!name) return `P${idx + 1}`;
  const words = name.trim().split(/\s+/);
  if (words.length === 1) return name.slice(0, 10);
  return words.map((w) => w[0]).join("").toUpperCase();
}

function getBenDistrictColor(district, val) {
  const key = (district || "").toLowerCase();
  const hd = HIGHLIGHTED_DISTRICTS.find(
    (h) => h.name.toLowerCase() === key || h.displayName.toLowerCase() === key
  );
  if (hd) return hd.color;
  return getOtherStepColor(val);
}

function BeneficiariesMap({ districtsData, loading, zoomedDistrict, onZoomDistrict, className = "ov-ben-map-box" }) {
  const items = districtsData?.items || [];
  const notRecorded = districtsData?.not_recorded_count?.value ?? 0;
  const maxVal = useMemo(() => Math.max(1, ...items.map((i) => i.value ?? 0)), [items]);

  const seriesData = useMemo(
    () =>
      items
        .filter((i) => (i.value ?? 0) > 0 || i.suppressed)
        .map((i) => {
          const val = i.suppressed ? 1 : (i.value ?? 0);
          const isZoomed = Boolean(zoomedDistrict && zoomedDistrict.toLowerCase() === i.district.toLowerCase());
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
            selected: isZoomed,
            itemStyle: {
              areaColor: getBenDistrictColor(i.district, val),
              borderColor: isZoomed ? "#173456" : "#ffffff",
              borderWidth: isZoomed ? 2.5 : 1.5,
            },
            label: { show: false },
          };
        }),
    [items, maxVal, zoomedDistrict]
  );

  const zoomedItem = useMemo(
    () => (zoomedDistrict ? items.find((i) => i.district.toLowerCase() === zoomedDistrict.toLowerCase()) : null),
    [items, zoomedDistrict]
  );

  const tooltipFormatter = useCallback((params) => {
    const d = params.data;
    if (!d) return "";
    const rhinoNote = d.hasRhino
      ? "<br/><i>Rhino Camp spans Madi-Okollo and Terego; shown under Madi-Okollo</i>"
      : "";
    return (
      `<b>${params.name}</b> (${d.region})<br/>` +
      `Beneficiaries: <b>${d.rawValue}</b><br/>` +
      `Received: <b>${d.received}</b> · Approved: <b>${d.approved}</b> · Pending: <b>${d.pending}</b> · Rejected/failed: <b>${d.rejected}</b><br/>` +
      `Settlements: ${d.settlements}${rhinoNote}`
    );
  }, []);

  const handleDistrictClick = useCallback(
    (params) => {
      if (!params?.data || !params?.name) return;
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
          zoomDistrict={zoomedDistrict}
          silentUnmatched={true}
          selectedMode={false}
          loading={loading}
          className={className}
        />
        {zoomedItem && (
          <div className="ov-ben-zoom-card" role="region" aria-label={`Details for ${zoomedItem.district}`}>
            <div className="ov-ben-zoom-card-head">
              <span>{zoomedItem.district} ({formatCodeLabel(zoomedItem.region)})</span>
              <button
                type="button"
                className="ov-ben-reset-btn"
                onClick={() => onZoomDistrict("")}
              >
                Reset view
              </button>
            </div>
            <div>Beneficiaries: <strong>{fmtCell(zoomedItem)}</strong></div>
            <div>
              Received: <strong>{fmtCell(zoomedItem.received)}</strong> · Approved: <strong>{fmtCell(zoomedItem.approved)}</strong> · Pending: <strong>{fmtCell(zoomedItem.pending)}</strong> · Rejected: <strong>{fmtCell(zoomedItem.rejected)}</strong>
            </div>
            <div>Settlements: {(zoomedItem.settlements || []).map(formatCodeLabel).join(", ")}</div>
          </div>
        )}
      </div>
      <div className="ov-ben-map-legend">
        <span className="ov-ben-scale">
          {HIGHLIGHTED_DISTRICTS.slice(0, 4).map((hd) => (
            <span key={hd.name} style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
              <span style={{ width: 8, height: 8, borderRadius: 2, backgroundColor: hd.color }} />
              <span>{hd.displayName}</span>
            </span>
          ))}
          <span className="ov-ben-scale-bar" aria-hidden="true" title="Other districts with beneficiaries (1, 2, 3+)">
            {MAP_OTHER_STEPS.map((c) => (
              <span key={c} style={{ backgroundColor: c }} />
            ))}
          </span>
          <span>Other</span>
          <span style={{ width: 8, height: 8, borderRadius: 2, backgroundColor: MAP_NO_RECORDS_COLOR, border: "1px solid #CBD5E1" }} />
          <span>No records</span>
        </span>
        <span>
          Not recorded: <strong>{notRecorded}</strong>
        </span>
      </div>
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

  // 2. Status by programme (stacked columns)
  const progStackedOption = useMemo(
    () => ({
      color: [SEMANTIC_COLORS.reconciled, SEMANTIC_COLORS.entitled, SEMANTIC_COLORS.pending, SEMANTIC_COLORS.failed],
      tooltip: {
        trigger: "axis",
        formatter: (params) => {
          const idx = params?.[0]?.dataIndex ?? 0;
          const p = progStatusItems[idx];
          if (!p) return "";
          return `<b>${p.programme}</b><br/>` + params.map((x) => `${x.marker}${x.seriesName}: <b>${x.value}</b>`).join("<br/>");
        },
      },
      legend: { top: 0, right: 0, itemWidth: 9, itemHeight: 9, textStyle: { fontSize: 10, color: AXIS_TEXT } },
      grid: { left: 30, right: 8, top: 26, bottom: 22 },
      xAxis: {
        type: "category",
        data: progStatusItems.map((p, idx) => shortProgLabel(p.programme, idx)),
        axisLine: { lineStyle: { color: GRID_LINE } },
        axisLabel: { fontSize: 10.5, color: AXIS_TEXT, interval: 0 },
      },
      yAxis: {
        type: "value",
        splitNumber: 3,
        minInterval: 1,
        splitLine: { lineStyle: { color: GRID_LINE } },
        axisLabel: { fontSize: 10.5, color: AXIS_TEXT },
      },
      series: [
        { name: "Received", type: "bar", stack: "status", barMaxWidth: 24, data: progStatusItems.map((p) => p.received?.value ?? 0) },
        { name: "Approved", type: "bar", stack: "status", barMaxWidth: 24, data: progStatusItems.map((p) => p.approved?.value ?? 0) },
        { name: "Pending", type: "bar", stack: "status", barMaxWidth: 24, data: progStatusItems.map((p) => p.pending?.value ?? 0) },
        { name: "Rejected", type: "bar", stack: "status", barMaxWidth: 24, data: progStatusItems.map((p) => p.rejected?.value ?? 0) },
      ],
    }),
    [progStatusItems]
  );

  // 3. Paid vs not yet paid (ring gauge)
  const recVal = paidData.received?.value ?? 0;
  const notPaidVal = paidData.not_paid?.value ?? 0;
  const paidTot = recVal + notPaidVal;
  const paidPct = paidTot > 0 ? Number(((recVal / paidTot) * 100).toFixed(1)) : 0;

  const paidRingOption = useMemo(
    () => ({
      tooltip: {
        trigger: "item",
        formatter: () => `Received payment: ${fmtCell(paidData.received)}<br/>Not yet paid: ${fmtCell(paidData.not_paid)}`,
      },
      series: [
        {
          type: "gauge",
          startAngle: 90,
          endAngle: -270,
          radius: "90%",
          center: ["50%", "50%"],
          pointer: { show: false },
          progress: { show: true, roundCap: true, itemStyle: { color: SEMANTIC_COLORS.reconciled } },
          axisLine: { lineStyle: { width: 12, color: [[1, GRID_LINE]] } },
          splitLine: { show: false },
          axisTick: { show: false },
          axisLabel: { show: false },
          data: [{ value: paidPct, name: "Paid" }],
          title: { fontSize: 10.5, color: AXIS_TEXT, offsetCenter: [0, "34%"] },
          detail: {
            valueAnimation: false,
            offsetCenter: [0, "-10%"],
            fontSize: 16,
            fontWeight: 700,
            color: PRIMARY_INK,
            formatter: "{value}%",
          },
        },
      ],
    }),
    [paidPct, paidData]
  );

  // 4. Age & gender profile (population pyramid)
  const pyramidOption = useMemo(() => {
    const maxSide = Math.max(1, ...pyramidItems.flatMap((r) => [r.female?.value ?? 0, r.male?.value ?? 0]));
    return {
      color: [CAT_PALETTE[3], CAT_PALETTE[0]],
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        formatter: (params) => {
          const ag = params?.[0]?.axisValue || "";
          return `<b>Age ${ag}</b><br/>` + params.map((x) => `${x.marker}${x.seriesName}: <b>${Math.abs(x.value)}</b>`).join("<br/>");
        },
      },
      legend: { top: 0, right: 0, itemWidth: 10, itemHeight: 10, textStyle: { fontSize: 10.5, color: AXIS_TEXT } },
      grid: { left: 42, right: 12, top: 24, bottom: 20 },
      xAxis: {
        type: "value",
        min: -maxSide,
        max: maxSide,
        splitNumber: 4,
        splitLine: { lineStyle: { color: GRID_LINE } },
        axisLabel: { fontSize: 10.5, color: AXIS_TEXT, formatter: (v) => Math.abs(v) },
      },
      yAxis: {
        type: "category",
        data: pyramidItems.map((r) => r.age_group),
        axisLine: { lineStyle: { color: GRID_LINE } },
        axisLabel: { fontSize: 10.5, color: AXIS_TEXT },
      },
      series: [
        { name: "Female", type: "bar", stack: "pop", barMaxWidth: 12, data: pyramidItems.map((r) => -(r.female?.value ?? 0)) },
        { name: "Male", type: "bar", stack: "pop", barMaxWidth: 12, data: pyramidItems.map((r) => r.male?.value ?? 0) },
      ],
    };
  }, [pyramidItems]);

  // 5. Why rejected or failed (thin progress bars)
  const failureOption = useMemo(() => {
    const maxV = Math.max(1, ...failureItems.map((f) => f.value ?? 0));
    return {
      color: [SEMANTIC_COLORS.reversed],
      tooltip: {
        trigger: "item",
        formatter: (p) => {
          const item = failureItems[p.dataIndex];
          return `<b>${p.name}</b><br/>List entries: <b>${p.value}</b><br/>${item?.what_it_means || ""}`;
        },
      },
      grid: { left: 175, right: 30, top: 8, bottom: 8 },
      xAxis: { type: "value", max: maxV, show: false },
      yAxis: {
        type: "category",
        inverse: true,
        data: failureItems.map((f) => f.reason),
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { fontSize: 10.5, color: PRIMARY_INK, width: 165, overflow: "truncate" },
      },
      series: [
        {
          type: "bar",
          barWidth: 9,
          showBackground: true,
          backgroundStyle: { color: "#F1F5F9", borderRadius: 5 },
          itemStyle: { borderRadius: 5 },
          label: { show: true, position: "right", fontSize: 10.5, fontWeight: 700, color: PRIMARY_INK },
          data: failureItems.map((f) => f.value ?? 0),
        },
      ],
    };
  }, [failureItems]);

  // 6. In-kind distribution (lollipop / dot-and-line chart; never mix units)
  const inKindOption = useMemo(() => {
    const maxQty = Math.max(1, ...inKindItems.map((x) => Math.max(x.entitled_qty || 0, x.delivered_qty || 0)));
    const labels = inKindItems.map((x) => `${formatCodeLabel(x.item_name)} (${x.unit})`);
    return {
      color: [SEMANTIC_COLORS.entitled, SEMANTIC_COLORS.reconciled],
      tooltip: {
        trigger: "axis",
        formatter: (params) => {
          const idx = params?.[0]?.dataIndex ?? 0;
          const it = inKindItems[idx];
          if (!it) return "";
          return (
            `<b>${formatCodeLabel(it.item_name)}</b><br/>` +
            `Entitled: <b>${Number(it.entitled_qty || 0).toLocaleString()} ${it.unit}</b><br/>` +
            `Delivered: <b>${Number(it.delivered_qty || 0).toLocaleString()} ${it.unit}</b><br/>` +
            `Beneficiaries: <b>${fmtCell(it.beneficiaries)}</b>`
          );
        },
      },
      legend: { top: 0, right: 0, itemWidth: 10, itemHeight: 10, textStyle: { fontSize: 10, color: AXIS_TEXT } },
      grid: { left: 118, right: 48, top: 24, bottom: 16 },
      xAxis: {
        type: "value",
        max: Math.ceil(maxQty * 1.15),
        splitNumber: 3,
        splitLine: { lineStyle: { color: GRID_LINE } },
        axisLabel: { fontSize: 10, color: AXIS_TEXT },
      },
      yAxis: {
        type: "category",
        inverse: true,
        data: labels,
        axisLine: { lineStyle: { color: GRID_LINE } },
        axisTick: { show: false },
        axisLabel: { fontSize: 10.5, color: PRIMARY_INK, width: 110, overflow: "truncate" },
      },
      series: [
        {
          name: "Entitled stem",
          type: "bar",
          barWidth: 2,
          silent: true,
          tooltip: { show: false },
          itemStyle: { color: "#CBD5E1" },
          data: inKindItems.map((x) => x.entitled_qty || 0),
        },
        {
          name: "Entitled",
          type: "scatter",
          symbolSize: 10,
          data: inKindItems.map((x) => x.entitled_qty || 0),
        },
        {
          name: "Delivered",
          type: "scatter",
          symbolSize: 10,
          label: {
            show: true,
            position: "top",
            distance: 6,
            fontSize: 10,
            color: PRIMARY_INK,
            formatter: (p) => {
              const it = inKindItems[p.dataIndex];
              return it ? `${Number(p.value || 0).toLocaleString()} ${it.unit}` : p.value;
            },
          },
          data: inKindItems.map((x) => x.delivered_qty || 0),
        },
      ],
    };
  }, [inKindItems]);

  const expandedModalConfig = useMemo(() => {
    if (!expandedPanel) return null;
    const map = {
      statusProg: {
        title: "Status by programme",
        subtitle: "Exclusive status per programme; programme totals can exceed Beneficiaries",
        option: progStackedOption,
        columns: ["Programme", "Received", "Approved", "Pending", "Rejected", "Total"],
        rows: progStatusItems.map((p) => [p.programme, fmtCell(p.received), fmtCell(p.approved), fmtCell(p.pending), fmtCell(p.rejected), fmtCell(p.total)]),
      },
      paid: {
        title: "Paid vs not yet paid",
        option: paidRingOption,
        columns: ["Status", "People"],
        rows: [
          ["Received payment", fmtCell(paidData.received)],
          ["Not yet paid", fmtCell(paidData.not_paid)],
        ],
      },
      pyramid: {
        title: "Age & gender profile",
        subtitle: "Beneficiaries by age group and gender",
        option: pyramidOption,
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
        option: failureItems.length ? failureOption : null,
        columns: ["Category", "What it means", "List entries"],
        rows: failureItems.length
          ? failureItems.map((f) => [f.reason, f.what_it_means, fmtCell(f)])
          : [["No rejections or failures", "All beneficiary lists succeeded.", "0"]],
      },
      inKind: {
        title: "In-kind distribution",
        subtitle: "Commodity items (never mixed with UGX cash or across units)",
        option: inKindItems.length ? inKindOption : null,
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
  }, [expandedPanel, progStackedOption, progStatusItems, paidRingOption, paidData, pyramidOption, pyramidItems, distData, loading, zoomedDistrict, failureItems, failureOption, inKindItems, inKindOption, inKindByCycle]);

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
          {/* Row 1 (6 + 3 + 3 cols): Map + Status by programme + Paid vs not yet paid */}
          <ChartPanel
            title="Beneficiaries by district"
            subtitle="Rhino Camp spans Madi-Okollo and Terego; shown under Madi-Okollo"
            className="ov-ben-span-6"
            extraHeader={
              zoomedDistrict ? (
                <button
                  type="button"
                  className="ov-ben-reset-btn"
                  onClick={() => setZoomedDistrict("")}
                >
                  Reset view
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

          <EChartCard
            title="Status by programme"
            subtitle="Exclusive per programme; can sum > Beneficiaries"
            className="ov-ben-span-3"
            loading={loading}
            isEmpty={!progStatusItems.length}
            option={progStackedOption}
            headerAction={<ExpandBtn title="Status by programme" onClick={(e) => openPanel("statusProg", e)} />}
          />

          <ChartPanel
            title="Paid vs not yet paid"
            subtitle="Share of beneficiaries paid"
            className="ov-ben-span-3"
            onExpand={(e) => openPanel("paid", e)}
          >
            {loading ? (
              <div className="empty-state" role="status">Loading…</div>
            ) : !paidTot ? (
              <div className="empty-state">No beneficiaries match filters.</div>
            ) : (
              <div className="ov-legal-wrap">
                <div className="ov-legal-gauge">
                  <EChartCard title="" loading={false} isEmpty={false} option={paidRingOption} />
                </div>
                <div className="ov-pill-legend">
                  <span className="ov-pill">
                    <span className="ov-pill-dot" style={{ backgroundColor: SEMANTIC_COLORS.reconciled }} />
                    <span>Received payment</span>
                    <strong>{fmtCell(paidData.received)}</strong>
                  </span>
                  <span className="ov-pill">
                    <span className="ov-pill-dot" style={{ backgroundColor: SEMANTIC_COLORS.unknown }} />
                    <span>Not yet paid</span>
                    <strong>{fmtCell(paidData.not_paid)}</strong>
                  </span>
                </div>
              </div>
            )}
          </ChartPanel>

          {/* Row 2 (4 + 4 + 4 cols): Age & gender profile + Why rejected or failed + In-kind distribution */}
          <EChartCard
            title="Age & gender profile"
            subtitle="Beneficiaries by age group and gender"
            className="ov-ben-span-4"
            loading={loading}
            isEmpty={!pyramidItems.length}
            option={pyramidOption}
            headerAction={<ExpandBtn title="Age & gender profile" onClick={(e) => openPanel("pyramid", e)} />}
          />

          <EChartCard
            title="Why rejected or failed"
            subtitle="List entries (rejected / failed)"
            className="ov-ben-span-4"
            loading={loading}
            isEmpty={!failureItems.length}
            emptyText="No rejections or failures"
            option={failureOption}
            headerAction={<ExpandBtn title="Why rejected or failed" onClick={(e) => openPanel("failures", e)} />}
          />

          <EChartCard
            title="In-kind distribution"
            subtitle="Commodity items (separate from UGX)"
            className="ov-ben-span-4"
            loading={loading}
            isEmpty={!inKindItems.length}
            emptyText="No in-kind distributions recorded yet"
            option={inKindOption}
            headerAction={<ExpandBtn title="In-kind distribution" onClick={(e) => openPanel("inKind", e)} />}
          />
        </>
      }
    />
  );
}
