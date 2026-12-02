import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import * as echarts from "echarts";
import EChartCard from "./EChartCard.jsx";
import UgandaMapCard, {
  LEGEND_COUNTS_EXPANDED,
  LEGEND_COUNTS_PANEL,
  UgandaMapLegend,
  displayDistrictName,
  formatDistrictCount,
} from "./UgandaMapCard.jsx";
import { formatCodeLabel } from "../config/labels.js";
import { UGANDA_SILHOUETTE_PATH } from "../config/ugandaSilhouette.js";
import {
  computeSidebarExpanded,
  createInitialSidebarState,
  loadPinnedState,
  savePinnedState,
  sidebarReducer,
} from "../utils/sidebarState.js";

export const CAT_PALETTE = [
  "#178559", // Emerald
  "#DC4C3E", // Coral
  "#C26504", // Amber
  "#7C5CD6", // Violet
  "#D1457F", // Rose
  "#8A6A2C", // Sand
  "#6B7F2A", // Olive
  "#9E2A2B", // Crimson
];
export const NEUTRAL_SLATE = "#64748B";
const GRID_LINE = "#E5E7EB";
const AXIS_TEXT = "#4A607A";

const LEGAL_STATUS_COLORS = {
  RECOGNISED_REFUGEE: "#178559",
  ASYLUM_SEEKER_PENDING_INTERVIEW: "#C26504",
  ASYLUM_SEEKER_LODGED: "#7C5CD6",
  ASYLUM_SEEKER_PENDING_APPEAL: "#D1457F",
  UNKNOWN: NEUTRAL_SLATE,
};

function fmtCell(cell) {
  if (!cell) return "0";
  if (cell.suppressed) return `<${cell.threshold}`;
  const v = cell.value ?? 0;
  return typeof v === "number" ? v.toLocaleString() : String(v);
}

function fmtPct(cell, total) {
  if (!cell || cell.suppressed || !total) return "0.0%";
  const v = cell.value ?? 0;
  return `${((v / total) * 100).toFixed(1)}%`;
}

function pctNum(cell, total) {
  if (!cell || cell.suppressed || !total) return 0;
  return Number((((cell.value ?? 0) / total) * 100).toFixed(1));
}

function isSmallGroup(cell) {
  return Boolean(cell && cell.suppressed);
}

function buildQuery(params) {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") qs.set(k, v);
  });
  const s = qs.toString();
  return s ? `?${s}` : "";
}

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} on ${url}`);
  return res.json();
}

function formatTimeHHMM(date) {
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

function MiniRing({ pct, color, size = 34 }) {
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

function ExpandBtn({ title, expanded = false, onClick }) {
  const label = expanded ? `Collapse ${title}` : `Expand ${title}`;
  return (
    <button
      type="button"
      className="ov-expand-btn"
      title={expanded ? "Collapse" : "Expand"}
      aria-label={label}
      onClick={onClick}
    >
      {expanded ? (
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
          <path fill="currentColor" d="M6 2v4H2V4.5h2.5V2H6Zm4 0h1.5v2.5H14V6h-4V2Zm-4 12H4.5v-2.5H2V10h4v4Zm4-4h4v1.5h-2.5V14H10v-4Z" />
        </svg>
      ) : (
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
          <path fill="currentColor" d="M2 2h4v1.5H3.5V6H2V2Zm8 0h4v4h-1.5V3.5H10V2ZM2 10h1.5v2.5H6V14H2v-4Zm10.5 2.5V10H14v4h-4v-1.5h2.5Z" />
        </svg>
      )}
    </button>
  );
}

export default function OverviewDashboard() {
  const [filtersMeta, setFiltersMeta] = useState(null);
  const [filters, setFilters] = useState({});
  const [refreshTick, setRefreshTick] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [data, setData] = useState({});
  const [asOf, setAsOf] = useState(() => formatTimeHHMM(new Date()));
  const [expandedPanel, setExpandedPanel] = useState(null);

  const [sideState, dispatchSide] = useReducer(sidebarReducer, undefined, () =>
    createInitialSidebarState(
      loadPinnedState(),
      typeof window !== "undefined" ? window.innerWidth < 1100 : false
    )
  );
  const hoverOpenTimer = useRef(null);
  const hoverCloseTimer = useRef(null);
  const pointerDownInsideSide = useRef(false);
  const lastExpandBtnRef = useRef(null);
  const modalRef = useRef(null);
  const shellRef = useRef(null);
  const firstSidebarMount = useRef(true);

  const sidebarExpanded = computeSidebarExpanded(sideState);

  useEffect(() => {
    if (firstSidebarMount.current) {
      firstSidebarMount.current = false;
      return;
    }
    const shell = shellRef.current;
    if (typeof window !== "undefined") {
      window.__ovSidebarAnimating = true;
    }
    if (shell) shell.classList.add("is-animating");

    let settled = false;
    const settle = () => {
      if (settled) return;
      settled = true;
      if (typeof window !== "undefined") {
        window.__ovSidebarAnimating = false;
      }
      if (shell) shell.classList.remove("is-animating");
      requestAnimationFrame(() => {
        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("ov:sidebar-settled"));
        }
      });
    };

    const onEnd = (e) => {
      if (e.target === shell && e.propertyName === "grid-template-columns") {
        settle();
      }
    };
    if (shell) shell.addEventListener("transitionend", onEnd);
    const fallback = setTimeout(settle, 210);
    return () => {
      clearTimeout(fallback);
      if (shell) shell.removeEventListener("transitionend", onEnd);
    };
  }, [sidebarExpanded]);

  useEffect(() => {
    document.title = "Registered Dashboard";
    fetchJson("/api/registry/filters")
      .then(setFiltersMeta)
      .catch((e) => setError(e.message));

    const onResize = () => {
      dispatchSide({ type: "SET_MOBILE", isMobile: window.innerWidth < 1100 });
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useEffect(() => {
    savePinnedState(sideState.pinned);
  }, [sideState.pinned]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    const qs = buildQuery(filters);
    const endpoints = {
      kpis: `/api/registry/kpis${qs}`,
      legalStatus: `/api/registry/charts/legal-status${qs}`,
      ageBands: `/api/registry/charts/age-bands${qs}`,
      gender: `/api/registry/charts/gender${qs}`,
      topCountries: `/api/registry/charts/top-countries${qs}`,
      districts: `/api/registry/charts/districts${qs}`,
      composition: `/api/registry/charts/composition${qs}`,
    };

    Promise.all(Object.entries(endpoints).map(async ([k, url]) => [k, await fetchJson(url)]))
      .then((entries) => {
        if (!cancelled) {
          setData(Object.fromEntries(entries));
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

  // Modal Esc + focus trap + return focus
  useEffect(() => {
    if (!expandedPanel) return;
    const prevFocused = lastExpandBtnRef.current || document.activeElement;
    const modalEl = modalRef.current;
    if (modalEl) {
      const firstBtn = modalEl.querySelector("button, [tabindex]:not([tabindex='-1'])");
      if (firstBtn) firstBtn.focus();
    }

    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setExpandedPanel(null);
        return;
      }
      if (e.key === "Tab" && modalEl) {
        const focusables = modalEl.querySelectorAll(
          'button:not([disabled]), select:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'
        );
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      if (prevFocused && typeof prevFocused.focus === "function") {
        prevFocused.focus();
      }
    };
  }, [expandedPanel]);

  const setFilter = useCallback((key, val) => {
    setFilters((prev) => ({ ...prev, [key]: val }));
  }, []);

  const toggleDistrict = useCallback((districtName) => {
    if (!districtName) {
      setFilters((prev) => ({ ...prev, district: "" }));
      return;
    }
    setFilters((prev) => ({
      ...prev,
      district: prev.district?.toLowerCase() === districtName.toLowerCase() ? "" : districtName,
    }));
  }, []);

  const activeFilterCount = useMemo(
    () => Object.values(filters).filter((v) => v !== undefined && v !== null && v !== "").length,
    [filters]
  );

  const handleSideMouseEnter = () => {
    if (sideState.isMobile) return;
    if (hoverCloseTimer.current) clearTimeout(hoverCloseTimer.current);
    hoverOpenTimer.current = setTimeout(() => {
      dispatchSide({ type: "HOVER_ENTER" });
    }, 60);
  };

  const handleSideMouseLeave = () => {
    if (sideState.isMobile) return;
    if (hoverOpenTimer.current) clearTimeout(hoverOpenTimer.current);
    if (pointerDownInsideSide.current || sideState.selectOpen) return;
    hoverCloseTimer.current = setTimeout(() => {
      dispatchSide({ type: "HOVER_LEAVE" });
    }, 150);
  };

  const handleTogglePin = (e) => {
    if (hoverOpenTimer.current) clearTimeout(hoverOpenTimer.current);
    if (hoverCloseTimer.current) clearTimeout(hoverCloseTimer.current);
    const byKeyboard = e?.detail === 0;
    if (!byKeyboard && e?.currentTarget && typeof e.currentTarget.blur === "function") {
      e.currentTarget.blur();
    }
    dispatchSide({ type: "TOGGLE_PIN", byKeyboard });
  };

  const openPanel = (panelId, e) => {
    lastExpandBtnRef.current = e?.currentTarget || null;
    setExpandedPanel(panelId);
  };

  const k = data.kpis || {};
  const comp = data.composition || {};
  const totalReg = k.total_registered?.value ?? 0;
  const legalItems = data.legalStatus?.items || [];
  const ageItems = data.ageBands?.items || [];
  const countryItems = data.topCountries?.items || [];
  const hhBuckets = comp.hh_size_buckets || [];
  const otherGenderCnt = k.gender_other_unknown?.value ?? 0;
  const genderRemainderTip =
    otherGenderCnt > 0
      ? `Other/unknown gender: ${otherGenderCnt} (${fmtPct(k.gender_other_unknown, totalReg)})`
      : "No other/unknown gender records";

  const childrenPct = pctNum(k.children_u18, totalReg);
  const disabilityPct = pctNum(k.wg_disabilities, totalReg);

  const kpiCards = useMemo(
    () => [
      {
        tone: "emerald",
        label: "Total Registered",
        value: fmtCell(k.total_registered),
        sub: "All registry records",
        small: isSmallGroup(k.total_registered),
      },
      {
        tone: "olive",
        label: "Active",
        value: fmtCell(k.active_count),
        sub: "Active status records",
        small: isSmallGroup(k.active_count),
      },
      {
        tone: "amber",
        label: "Men",
        value: `${k.pct_male?.value ?? 0}%`,
        sub: `${fmtCell(k.male_count)} of ${fmtCell(k.total_registered)}`,
        small: isSmallGroup(k.male_count),
        title: genderRemainderTip,
        ringPct: k.pct_male?.value ?? 0,
        ringColor: "#C26504",
      },
      {
        tone: "violet",
        label: "Women",
        value: `${k.pct_female?.value ?? 0}%`,
        sub: `${fmtCell(k.female_count)} of ${fmtCell(k.total_registered)}`,
        small: isSmallGroup(k.female_count),
        title: genderRemainderTip,
        ringPct: k.pct_female?.value ?? 0,
        ringColor: "#7C5CD6",
      },
      {
        tone: "sand",
        label: "Children (<18)",
        value: fmtCell(k.children_u18),
        sub: `${fmtPct(k.children_u18, totalReg)} of registered`,
        small: isSmallGroup(k.children_u18),
        ringPct: childrenPct,
        ringColor: "#8A6A2C",
      },
      {
        tone: "rose",
        label: "With disability (WG)",
        value: fmtCell(k.wg_disabilities),
        sub: `${fmtPct(k.wg_disabilities, totalReg)} of registered`,
        small: isSmallGroup(k.wg_disabilities),
        ringPct: disabilityPct,
        ringColor: "#D1457F",
      },
    ],
    [k, totalReg, genderRemainderTip, childrenPct, disabilityPct]
  );

  const femaleCount = k.female_count?.value ?? 0;
  const maleCount = k.male_count?.value ?? 0;
  const genderTotal = femaleCount + maleCount;
  const femalePct = genderTotal > 0 ? Number(((femaleCount / genderTotal) * 100).toFixed(1)) : 0;

  // 1. Legal status: ring gauge (largest category % in center) + pill legend
  const topLegal = legalItems[0];
  const topLegalPct = topLegal ? pctNum(topLegal, totalReg) : 0;
  const topLegalColor = topLegal ? LEGAL_STATUS_COLORS[topLegal.label] || CAT_PALETTE[0] : CAT_PALETTE[0];
  const legalOption = useMemo(
    () => ({
      tooltip: {
        trigger: "item",
        formatter: () =>
          legalItems
            .map((i) => `${formatCodeLabel(i.label)}: ${fmtCell(i)} (${fmtPct(i, totalReg)})`)
            .join("<br/>"),
      },
      series: [
        {
          type: "gauge",
          startAngle: 90,
          endAngle: -270,
          radius: "90%",
          center: ["50%", "50%"],
          pointer: { show: false },
          progress: {
            show: true,
            overlap: false,
            roundCap: true,
            clip: false,
            itemStyle: { color: topLegalColor },
          },
          axisLine: { lineStyle: { width: 12, color: [[1, "#E5E7EB"]] } },
          splitLine: { show: false },
          axisTick: { show: false },
          axisLabel: { show: false },
          data: [
            {
              value: topLegalPct,
              name: topLegal
                ? formatCodeLabel(topLegal.label).replace("Recognised refugee", "Recognised\nrefugee")
                : "",
              title: { offsetCenter: ["0%", "26%"], fontSize: 10, lineHeight: 12, color: AXIS_TEXT },
              detail: {
                valueAnimation: true,
                offsetCenter: ["0%", "-10%"],
                fontSize: 21,
                fontWeight: 800,
                color: "#173456",
                formatter: "{value}%",
              },
            },
          ],
        },
      ],
    }),
    [legalItems, totalReg, topLegal, topLegalPct, topLegalColor]
  );

  // 2. Age distribution: smooth gradient area chart with point markers & labels
  const ageOption = useMemo(
    () => ({
      color: ["#DC4C3E"],
      tooltip: { trigger: "axis" },
      grid: { left: 36, right: 24, top: 26, bottom: 28 },
      xAxis: {
        type: "category",
        boundaryGap: false,
        data: ageItems.map((i) => i.label),
        axisLine: { lineStyle: { color: GRID_LINE } },
        axisTick: { show: false },
        axisLabel: { interval: 0, fontSize: 11, margin: 10, color: AXIS_TEXT },
      },
      yAxis: {
        type: "value",
        minInterval: 1,
        splitLine: { lineStyle: { color: GRID_LINE } },
        axisLabel: { fontSize: 12, color: AXIS_TEXT },
      },
      series: [
        {
          type: "line",
          smooth: true,
          symbol: "circle",
          symbolSize: 7,
          lineStyle: { width: 2.5, color: "#DC4C3E" },
          itemStyle: { color: "#DC4C3E", borderColor: "#FFFFFF", borderWidth: 1.5 },
          areaStyle: {
            color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
              { offset: 0, color: "rgba(220, 76, 62, 0.34)" },
              { offset: 1, color: "rgba(220, 76, 62, 0.03)" },
            ]),
          },
          data: ageItems.map((i) => i.value ?? 0),
          label: { show: true, position: "top", color: "#173456", fontSize: 12, fontWeight: 700 },
          labelLayout: { hideOverlap: true },
        },
      ],
    }),
    [ageItems]
  );

  // 3. Registry insights: thin horizontal progress bars with rounded tracks + value chip
  const insightsData = useMemo(
    () => [
      { label: "Women", cell: k.female_count, color: "#7C5CD6" },
      { label: "Children (<18)", cell: k.children_u18, color: "#8A6A2C" },
      { label: "Youth (18–30)", cell: k.youth_18_30, color: "#C26504" },
      { label: "Elderly (60+)", cell: k.elderly_60_plus, color: "#6B7F2A" },
      { label: "UASC", cell: k.uasc_count, color: "#DC4C3E" },
      { label: "Disability (WG)", cell: k.wg_disabilities, color: "#D1457F" },
      { label: "Serious Medical", cell: k.medical_count, color: "#9E2A2B" },
    ],
    [k]
  );
  const insightsOption = useMemo(
    () => ({
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        formatter: (params) => {
          const p = params?.[0];
          if (!p) return "";
          const row = insightsData[p.dataIndex];
          const cnt = fmtCell(row?.cell);
          const flag = isSmallGroup(row?.cell) ? " (<5)" : "";
          return `${p.name}: ${p.value}% (${cnt}${flag})`;
        },
      },
      grid: { left: 102, right: 56, top: 8, bottom: 18 },
      xAxis: {
        type: "value",
        max: 100,
        interval: 50,
        splitLine: { lineStyle: { color: GRID_LINE } },
        axisLabel: { formatter: "{value}%", fontSize: 12, color: AXIS_TEXT },
      },
      yAxis: {
        type: "category",
        inverse: true,
        axisLine: { show: false },
        axisTick: { show: false },
        data: insightsData.map((r) => r.label),
        axisLabel: { fontSize: 12, color: "#173456" },
      },
      series: [
        {
          type: "bar",
          barWidth: 10,
          showBackground: true,
          backgroundStyle: { color: "#EEF2F7", borderRadius: 6 },
          itemStyle: { borderRadius: 6 },
          data: insightsData.map((r) => ({
            value: pctNum(r.cell, totalReg),
            itemStyle: { color: r.color },
          })),
          label: {
            show: true,
            position: "right",
            color: "#173456",
            backgroundColor: "#F1F5F9",
            borderRadius: 6,
            padding: [2, 5],
            fontSize: 11,
            fontWeight: 700,
            formatter: (p) => {
              const row = insightsData[p.dataIndex];
              return isSmallGroup(row?.cell) ? `${p.value}% (<5)` : `${p.value}%`;
            },
          },
          labelLayout: { hideOverlap: true },
        },
      ],
    }),
    [insightsData, totalReg]
  );

  // 4. Household Composition: 3 small ring gauges + size bucket column chart
  const hhGauges = [
    { label: "Yes", cell: comp.hh_yes, pct: pctNum(comp.hh_yes, totalReg), color: "#178559" },
    { label: "No", cell: comp.hh_no, pct: pctNum(comp.hh_no, totalReg), color: "#DC4C3E" },
    { label: "Not answered", cell: comp.hh_not_answered, pct: pctNum(comp.hh_not_answered, totalReg), color: NEUTRAL_SLATE },
  ];
  const hhBucketsOption = useMemo(
    () => ({
      color: ["#7C5CD6"],
      tooltip: {
        trigger: "axis",
        formatter: (params) => {
          const p = params?.[0];
          if (!p) return "";
          const b = hhBuckets[p.dataIndex];
          return `Size ${p.name}: ${fmtCell(b)}`;
        },
      },
      grid: { left: 30, right: 10, top: 24, bottom: 22 },
      xAxis: {
        type: "category",
        axisLine: { lineStyle: { color: GRID_LINE } },
        axisTick: { show: false },
        data: hhBuckets.map((b) => b.label),
        axisLabel: { interval: 0, fontSize: 12, color: AXIS_TEXT },
      },
      yAxis: {
        type: "value",
        minInterval: 1,
        splitNumber: 2,
        splitLine: { lineStyle: { color: GRID_LINE } },
        axisLabel: { fontSize: 11, color: AXIS_TEXT },
      },
      series: [
        {
          type: "bar",
          barMaxWidth: 20,
          itemStyle: { borderRadius: [5, 5, 0, 0] },
          data: hhBuckets.map((b) => b.value ?? 0),
          label: {
            show: true,
            position: "top",
            color: "#173456",
            fontSize: 12,
            fontWeight: 700,
            formatter: (p) => fmtCell(hhBuckets[p.dataIndex]),
          },
          labelLayout: { hideOverlap: true },
        },
      ],
    }),
    [hhBuckets]
  );

  // 5. Country of Origin: Radar ("spread") chart with filled area + compact legend list
  const maxOrigin = Math.max(1, ...countryItems.map((i) => i.value ?? 0));
  const originRadarOption = useMemo(
    () => ({
      tooltip: {
        trigger: "item",
        formatter: () =>
          countryItems.map((i) => `${formatCodeLabel(i.label)}: ${fmtCell(i)}`).join("<br/>"),
      },
      radar: {
        radius: "42%",
        center: ["52%", "52%"],
        axisNameGap: 6,
        splitNumber: 3,
        axisName: { color: "#173456", fontSize: 10.5, fontWeight: 600 },
        splitLine: { lineStyle: { color: GRID_LINE } },
        splitArea: { areaStyle: { color: ["#FFFFFF", "#F8FAFC"] } },
        indicator: countryItems.map((i) => ({
          name: `${formatCodeLabel(i.label)} (${fmtCell(i)})`,
          max: maxOrigin,
        })),
      },
      series: [
        {
          type: "radar",
          symbol: "circle",
          symbolSize: 5,
          lineStyle: { color: "#8A6A2C", width: 2 },
          itemStyle: { color: "#8A6A2C" },
          areaStyle: { color: "rgba(138, 106, 44, 0.28)" },
          data: [{ value: countryItems.map((i) => i.value ?? 0), name: "Origins" }],
        },
      ],
    }),
    [countryItems, maxOrigin]
  );

  // 6. Gender & Age Profile: stacked columns (female + male) per age band
  const genderStackedOption = useMemo(
    () => ({
      tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
      legend: {
        bottom: 0,
        left: "center",
        itemWidth: 10,
        itemHeight: 10,
        textStyle: { fontSize: 12, color: "#173456" },
      },
      grid: { left: 34, right: 12, top: 20, bottom: 44 },
      xAxis: {
        type: "category",
        data: ageItems.map((b) => b.label),
        axisLine: { lineStyle: { color: GRID_LINE } },
        axisTick: { show: false },
        axisLabel: { interval: 0, fontSize: 11, margin: 10, color: AXIS_TEXT },
      },
      yAxis: {
        type: "value",
        minInterval: 1,
        splitLine: { lineStyle: { color: GRID_LINE } },
        axisLabel: { fontSize: 12, color: AXIS_TEXT },
      },
      series: [
        {
          name: "Women",
          type: "bar",
          stack: "gender",
          barMaxWidth: 22,
          itemStyle: { color: "#7C5CD6" },
          data: ageItems.map((b) => b.female?.value ?? 0),
        },
        {
          name: "Men",
          type: "bar",
          stack: "gender",
          barMaxWidth: 22,
          itemStyle: { color: "#C26504", borderRadius: [4, 4, 0, 0] },
          data: ageItems.map((b) => b.male?.value ?? 0),
          label: {
            show: true,
            position: "top",
            color: "#173456",
            fontSize: 11,
            fontWeight: 700,
            formatter: (p) => String(ageItems[p.dataIndex]?.value ?? 0),
          },
          labelLayout: { hideOverlap: true },
        },
      ],
    }),
    [ageItems]
  );

  const byDistrictLower = useMemo(() => {
    const map = {};
    (data.districts?.items || []).forEach((it) => {
      if (it.district) map[it.district.toLowerCase()] = it;
    });
    return map;
  }, [data.districts]);

  const smallCountThreshold = k.small_count_threshold ?? 0;

  const renderExpandedContent = () => {
    if (!expandedPanel) return null;
    if (expandedPanel === "map") {
      const distItems = [...(data.districts?.items || [])].sort(
        (a, b) => (b.value ?? 0) - (a.value ?? 0)
      );
      const matchedTotal = data.districts?.matched_count?.value ?? 0;
      const totalCount = data.districts?.total_count?.value ?? 0;
      const notMappedCount = Math.max(0, totalCount - matchedTotal);
      return (
        <>
          <div className="ov-modal-head">
            <div className="ov-modal-title-group">
              <h3>Refugees by District</h3>
              <div className="ov-map-sub">
                {matchedTotal} mapped · {notMappedCount} not mapped to a district
              </div>
            </div>
            <ExpandBtn title="Refugees by District" expanded onClick={() => setExpandedPanel(null)} />
          </div>
          <div className="ov-modal-body">
            <div className="ov-modal-map-grid">
              <div className="ov-modal-map-left">
                <div className="ov-modal-map-canvas">
                  <UgandaMapCard
                    districtsData={data.districts}
                    selectedDistrict={filters.district || ""}
                    onSelectDistrict={toggleDistrict}
                    loading={loading}
                    hideHeader
                    hideLegend
                  />
                </div>
                <div className="ov-modal-table-wrap is-map-table">
                  <h4>District counts</h4>
                  <div className="ov-modal-table-scroll">
                    <table className="ov-modal-table">
                      <thead>
                        <tr><th>District</th><th>Refugees</th></tr>
                      </thead>
                      <tbody>
                        {distItems.map((d) => (
                          <tr key={d.district}>
                            <td>{displayDistrictName(d.district)}</td>
                            <td>{formatDistrictCount(d)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
              <div className="ov-modal-map-right">
                <h4>Legend</h4>
                <UgandaMapLegend
                  byDistrictLower={byDistrictLower}
                  showCounts={LEGEND_COUNTS_EXPANDED}
                  className="is-expanded-legend"
                />
              </div>
            </div>
          </div>
        </>
      );
    }

    const configs = {
      legal: {
        title: "Legal Status",
        option: legalOption,
        rows: legalItems.map((i) => [formatCodeLabel(i.label), fmtCell(i), fmtPct(i, totalReg)]),
        cols: ["Status", "Count", "%"],
      },
      age: {
        title: "Age Distribution",
        option: ageOption,
        rows: ageItems.map((i) => [i.label, fmtCell(i), fmtPct(i, totalReg)]),
        cols: ["Age Band", "Count", "%"],
      },
      insights: {
        title: "Registry insights",
        option: insightsOption,
        rows: insightsData.map((r) => [r.label, fmtCell(r.cell), `${pctNum(r.cell, totalReg)}%`]),
        cols: ["Indicator", "Count", "%"],
      },
      household: {
        title: "Household Composition",
        option: hhBucketsOption,
        rows: [
          ...hhGauges.map((g) => [`Part of household: ${g.label}`, fmtCell(g.cell), `${g.pct}%`]),
          ...hhBuckets.map((b) => [`Size ${b.label}`, fmtCell(b), ""]),
        ],
        cols: ["Category / Size", "Count", "%"],
      },
      origin: {
        title: "Country of Origin",
        option: originRadarOption,
        rows: countryItems.map((i) => [formatCodeLabel(i.label), fmtCell(i), fmtPct(i, totalReg)]),
        cols: ["Origin", "Count", "%"],
      },
      gender: {
        title: "Gender & age",
        option: genderStackedOption,
        rows: ageItems.map((b) => [b.label, fmtCell(b.female), fmtCell(b.male), fmtCell(b)]),
        cols: ["Age Band", "Women", "Men", "Total"],
      },
    };
    const cfg = configs[expandedPanel];
    if (!cfg) return null;
    return (
      <>
        <div className="ov-modal-head">
          <h3>{cfg.title}</h3>
          <ExpandBtn title={cfg.title} expanded onClick={() => setExpandedPanel(null)} />
        </div>
        <div className="ov-modal-body">
          <div className="ov-modal-chart-full">
            <EChartCard
              title=""
              loading={loading}
              isEmpty={false}
              option={cfg.option}
            />
          </div>
          <div className="ov-modal-table-wrap">
            <h4>Summary data</h4>
            <table className="ov-modal-table">
              <thead>
                <tr>{cfg.cols.map((c) => <th key={c}>{c}</th>)}</tr>
              </thead>
              <tbody>
                {cfg.rows.map((r, idx) => (
                  <tr key={idx}>{r.map((cell, ci) => <td key={ci}>{cell}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </>
    );
  };

  return (
    <div ref={shellRef} className={`ov-shell ${sidebarExpanded ? "is-side-open" : "is-side-rail"}`}>
      <aside
        className={`ov-sidebar ${sidebarExpanded ? "is-expanded" : "is-collapsed"}`}
        aria-label="Registry Filters Sidebar"
        onMouseEnter={handleSideMouseEnter}
        onMouseLeave={handleSideMouseLeave}
        onMouseDown={() => { pointerDownInsideSide.current = true; }}
        onMouseUp={() => { pointerDownInsideSide.current = false; }}
        onFocus={(e) => {
          const isKeyboard = Boolean(e.target?.matches?.(":focus-visible"));
          if (isKeyboard) dispatchSide({ type: "FOCUS_IN", isKeyboard: true });
        }}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) {
            dispatchSide({ type: "FOCUS_OUT" });
            dispatchSide({ type: "SELECT_CLOSE" });
          }
        }}
      >
        <div className="ov-sidebar-clip">
        <div className="ov-sidebar-inner">
        <div className="ov-side-top">
          <div className="ov-side-brand">
            <img src="/uganda-flag.png" alt="Uganda flag mark" width="38" height="19" className="ov-side-flag" />
            <div className="ov-side-brand-text">
              <div className="ov-side-title">Registry Uganda</div>
              <div className="ov-side-sub">Staff Analytics</div>
            </div>
          </div>
          <button
            type="button"
            className="ov-menu-toggle"
            aria-expanded={sidebarExpanded}
            aria-controls="ov-sidebar-filters"
            onClick={() => dispatchSide({ type: "TOGGLE_PIN" })}
          >
            {sidebarExpanded ? "Close" : `Filters (${activeFilterCount})`}
          </button>
        </div>

        <div className="ov-rail-indicator" aria-hidden={sidebarExpanded}>
          <svg viewBox="0 0 20 20" width="20" height="20" className="ov-rail-funnel" aria-hidden="true">
            <path fill="currentColor" d="M2 3h16l-6 7.2V16l-4 2v-7.8L2 3Z" />
          </svg>
          <span className="ov-rail-badge">{activeFilterCount}</span>
        </div>

        <section id="ov-sidebar-filters" className="ov-side-filters" aria-label="Registry Filters">
          <div className="ov-side-filters-head">
            <h2 className="ov-side-filters-title">Filters</h2>
            <span className="ov-active-chip">{activeFilterCount} filters active</span>
          </div>

          <div className="ov-side-filter-stack">
            <OvSelect id="ov-legal" label="Legal status" value={filters.legal_status || ""} options={filtersMeta?.legal_status || []} onChange={(v) => setFilter("legal_status", v)} onSelectOpen={() => dispatchSide({ type: "SELECT_OPEN" })} onSelectClose={() => dispatchSide({ type: "SELECT_CLOSE" })} />
            <OvSelect id="ov-origin" label="Country of origin" value={filters.country_of_origin || ""} options={filtersMeta?.country_of_origin || []} onChange={(v) => setFilter("country_of_origin", v)} onSelectOpen={() => dispatchSide({ type: "SELECT_OPEN" })} onSelectClose={() => dispatchSide({ type: "SELECT_CLOSE" })} />
            <OvSelect id="ov-gender" label="Gender" value={filters.gender || ""} options={filtersMeta?.gender || []} onChange={(v) => setFilter("gender", v)} onSelectOpen={() => dispatchSide({ type: "SELECT_OPEN" })} onSelectClose={() => dispatchSide({ type: "SELECT_CLOSE" })} />
            <OvSelect id="ov-uasc" label="UASC status" value={filters.uasc_status || ""} options={filtersMeta?.uasc_status || []} onChange={(v) => setFilter("uasc_status", v)} onSelectOpen={() => dispatchSide({ type: "SELECT_OPEN" })} onSelectClose={() => dispatchSide({ type: "SELECT_CLOSE" })} />
            <OvSelect id="ov-hh" label="Part of household" value={filters.has_household || ""} options={filtersMeta?.has_household || []} onChange={(v) => setFilter("has_household", v)} onSelectOpen={() => dispatchSide({ type: "SELECT_OPEN" })} onSelectClose={() => dispatchSide({ type: "SELECT_CLOSE" })} />
            <OvSelect id="ov-rec" label="Record status" value={filters.record_status || ""} options={filtersMeta?.record_status || []} onChange={(v) => setFilter("record_status", v)} onSelectOpen={() => dispatchSide({ type: "SELECT_OPEN" })} onSelectClose={() => dispatchSide({ type: "SELECT_CLOSE" })} />
          </div>

          <div className="ov-side-filter-actions">
            <button type="button" className="ov-btn-side-clear" onClick={() => setFilters({})}>
              Clear
            </button>
            <button type="button" className="ov-btn-primary" onClick={() => setRefreshTick((n) => n + 1)}>
              Refresh
            </button>
          </div>
        </section>

        <div className="ov-side-bottom">
          <div className="ov-side-card">
            <svg viewBox="0 0 64 68" className="ov-uganda-svg" aria-hidden="true">
              <path d={UGANDA_SILHOUETTE_PATH} fill="currentColor" />
            </svg>
            <div className="ov-side-card-text">
              Uganda Refugee Registry · More data. Better decisions.
            </div>
          </div>
          <div className="ov-side-meta">Data as of {asOf} · Fictional demo data</div>
          <span className="ov-role-chip">Staff Registrar</span>
        </div>
        </div>
        </div>

        <button
          type="button"
          className="ov-pin-btn"
          aria-pressed={sideState.pinned}
          title={sideState.pinned ? "Unpin sidebar" : "Pin sidebar open"}
          aria-label={sideState.pinned ? "Unpin sidebar" : "Pin sidebar open"}
          onClick={handleTogglePin}
        >
          {sideState.pinned ? (
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
              <path fill="currentColor" d="M10.5 3.5 6 8l4.5 4.5-1.1 1.1L3.8 8l5.6-5.6 1.1 1.1Z" />
            </svg>
          ) : (
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
              <path fill="currentColor" d="M5.5 3.5 10 8l-4.5 4.5 1.1 1.1L12.2 8 6.6 2.4 5.5 3.5Z" />
            </svg>
          )}
        </button>
      </aside>

      <div className="ov-main-wrap">
        <header className="ov-header">
          <img
            src="/uganda-flag-ribbon.png"
            alt="Waving Uganda flag ribbon"
            width="654"
            height="192"
            className="ov-header-ribbon"
          />
          <div className="ov-header-row">
            <div className="ov-header-left">
              <h1 className="ov-header-title">Registered Dashboard</h1>
              <p className="ov-header-sub">
                Uganda Refugee Registry &amp; Protection Analytics
              </p>
            </div>
          </div>
        </header>
        <div className="ov-uganda-stripe" aria-hidden="true">
          <span className="s-black" />
          <span className="s-gold" />
          <span className="s-red" />
        </div>

        <main className="ov-content">
          {error && (
            <div className="ov-error" role="alert">
              {error}
            </div>
          )}

          <section className="ov-kpi-grid" aria-label="Key Performance Indicators">
            {kpiCards.map((c) => (
              <article className={`ov-kpi ov-kpi--${c.tone}`} key={c.label} title={c.title || undefined}>
                <div className="ov-kpi-top">
                  <span className="ov-kpi-label">{c.label}</span>
                  {c.small && <span className="ov-small-flag" title="Small group under 5">&lt;5</span>}
                </div>
                <div className="ov-kpi-mid">
                  <div className="ov-kpi-value">{loading ? "…" : c.value}</div>
                  {c.ringPct !== undefined && <MiniRing pct={c.ringPct} color={c.ringColor} />}
                </div>
                <div className="ov-kpi-sub">{c.sub}</div>
              </article>
            ))}
          </section>

          <div className="ov-rows-grid">
            {/* 1. Legal Status (ring gauge + pill legend) */}
            <section className="card ov-card" aria-label="Legal Status">
              <div className="ov-card-head">
                <h3>Legal Status</h3>
                <ExpandBtn title="Legal Status" onClick={(e) => openPanel("legal", e)} />
              </div>
              {loading ? (
                <div className="empty-state" role="status">Loading…</div>
              ) : !legalItems.length ? (
                <div className="empty-state">No records match the selected filters.</div>
              ) : (
                <div className="ov-legal-wrap">
                  <div className="ov-legal-gauge">
                    <EChartCard title="" loading={false} isEmpty={false} option={legalOption} />
                  </div>
                  <div className="ov-pill-legend">
                    {legalItems.map((i, idx) => (
                      <span className="ov-pill" key={i.label}>
                        <span
                          className="ov-pill-dot"
                          style={{ backgroundColor: LEGAL_STATUS_COLORS[i.label] || CAT_PALETTE[idx % CAT_PALETTE.length] }}
                        />
                        <span>{formatCodeLabel(i.label)}</span>
                        <strong>{fmtCell(i)}</strong>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* 2. Age Distribution (smooth gradient area) */}
            <EChartCard
              title="Age Distribution"
              loading={loading}
              isEmpty={!ageItems.length}
              option={ageOption}
              headerAction={<ExpandBtn title="Age Distribution" onClick={(e) => openPanel("age", e)} />}
            />

            {/* 3. Registry insights (rounded progress bars + chips) */}
            <EChartCard
              title="Registry insights"
              loading={loading}
              isEmpty={!totalReg}
              option={insightsOption}
              headerAction={<ExpandBtn title="Registry insights" onClick={(e) => openPanel("insights", e)} />}
            />

            {/* 4. Refugees by District (29% map panel) */}
            <UgandaMapCard
              districtsData={data.districts}
              selectedDistrict={filters.district || ""}
              onSelectDistrict={toggleDistrict}
              loading={loading}
              showLegendCounts={LEGEND_COUNTS_PANEL}
              headerAction={<ExpandBtn title="Refugees by District" onClick={(e) => openPanel("map", e)} />}
            />

            {/* 5. Household Composition (3 small ring gauges + bucket columns) */}
            <section className="ov-card ov-hh-panel" aria-label="Household Composition">
              <div className="ov-card-head">
                <div className="ov-hh-title-row">
                  <h3>Household Composition</h3>
                  <div className="ov-hh-chips">
                    <span className="ov-hh-chip">Avg {comp.avg_hh_size ? Number(comp.avg_hh_size).toFixed(1) : "—"}</span>
                    <span className="ov-hh-chip">People {fmtCell(comp.total_hh_people)}</span>
                  </div>
                </div>
                <ExpandBtn title="Household Composition" onClick={(e) => openPanel("household", e)} />
              </div>
              <div className="ov-hh-body">
                <div className="ov-hh-gauges">
                  {hhGauges.map((g) => (
                    <div className="ov-hh-gauge-item" key={g.label} title={`${g.label}: ${fmtCell(g.cell)} (${g.pct}%)`}>
                      <div className="ov-hh-ring-wrap">
                        <MiniRing pct={g.pct} color={g.color} size={42} />
                        <span className="ov-hh-ring-pct">{Math.round(g.pct)}%</span>
                      </div>
                      <span className="ov-hh-gauge-label">{g.label}</span>
                    </div>
                  ))}
                </div>
                <div className="ov-hh-cols">
                  <EChartCard title="" loading={loading} isEmpty={!hhBuckets.length} option={hhBucketsOption} />
                </div>
              </div>
            </section>

            {/* 6. Country of Origin (radar spread chart + compact legend) */}
            <section className="card ov-card" aria-label="Country of Origin">
              <div className="ov-card-head">
                <h3>Country of Origin</h3>
                <ExpandBtn title="Country of Origin" onClick={(e) => openPanel("origin", e)} />
              </div>
              {loading ? (
                <div className="empty-state" role="status">Loading…</div>
              ) : !countryItems.length ? (
                <div className="empty-state">No records match the selected filters.</div>
              ) : (
                <div className="ov-origin-wrap">
                  <EChartCard title="" loading={false} isEmpty={false} option={originRadarOption} />
                </div>
              )}
            </section>

            {/* 7. Gender & age (stacked columns + Women % ring gauge) */}
            <EChartCard
              title="Gender & age"
              loading={loading}
              isEmpty={!ageItems.length}
              option={genderStackedOption}
              headerExtra={
                <span className="ov-gender-chip" title={`Women ${femalePct}% (${fmtCell(k.female_count)})`}>
                  <MiniRing pct={femalePct} color="#7C5CD6" size={22} />
                  <span>{femalePct}% W</span>
                </span>
              }
              headerAction={<ExpandBtn title="Gender & age" onClick={(e) => openPanel("gender", e)} />}
            />
          </div>

          <footer className="ov-footer">
            Goal: Aggregates only (no names, internal/functional IDs, or account numbers)
            {smallCountThreshold > 0
              ? ` · Groups under ${smallCountThreshold} masked (<${smallCountThreshold})`
              : ""}
            {" · Fictional demo data · Boundaries: geoBoundaries gbOpen UGA (CC BY 4.0) · Data as of "}
            {asOf}
          </footer>
        </main>

        {expandedPanel && (
          <div
            className="ov-modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label="Expanded chart view"
            onClick={(e) => {
              if (e.target === e.currentTarget) setExpandedPanel(null);
            }}
          >
            <div className={`ov-modal-card ${expandedPanel === "map" ? "is-map" : ""}`} ref={modalRef}>
              {renderExpandedContent()}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function OvSelect({ id, label, value, options, onChange, onSelectOpen, onSelectClose }) {
  return (
    <div className="ov-filter-field">
      <label htmlFor={id}>{label}</label>
      <select
        id={id}
        value={value}
        onMouseDown={onSelectOpen}
        onFocus={onSelectOpen}
        onBlur={onSelectClose}
        onChange={(e) => {
          onChange(e.target.value);
          onSelectClose();
        }}
      >
        <option value="">All</option>
        {options.map((opt) => (
          <option key={opt} value={opt}>
            {formatCodeLabel(opt)}
          </option>
        ))}
      </select>
    </div>
  );
}
