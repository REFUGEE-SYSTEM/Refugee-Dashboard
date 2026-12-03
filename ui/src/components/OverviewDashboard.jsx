import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as echarts from "echarts";
import EChartCard from "./EChartCard.jsx";
import UgandaMapCard, {
  LEGEND_COUNTS_EXPANDED,
  LEGEND_COUNTS_PANEL,
  UgandaMapLegend,
  displayDistrictName,
  formatDistrictCount,
} from "./UgandaMapCard.jsx";
import DashboardShell from "./shared/DashboardShell.jsx";
import ChartPanel from "./shared/ChartPanel.jsx";
import ExpandBtn from "./shared/ExpandBtn.jsx";
import MiniRing from "./shared/MiniRing.jsx";
import { SidebarSelect } from "./shared/DashboardSidebar.jsx";
import { formatCodeLabel } from "../config/labels.js";
import { DASHBOARD_CONFIGS } from "../config/dashboards.js";
import {
  AXIS_TEXT,
  CAT_PALETTE,
  GRID_LINE,
  LEGAL_STATUS_COLORS,
  NEUTRAL_SLATE,
} from "../config/paletteTokens.js";
import {
  buildQuery,
  fetchJson,
  fmtCell,
  fmtPct,
  formatTimeHHMM,
  isSmallGroup,
  pctNum,
} from "../utils/formatters.js";

export { CAT_PALETTE, NEUTRAL_SLATE };

export default function OverviewDashboard() {
  const [filtersMeta, setFiltersMeta] = useState(null);
  const [filters, setFilters] = useState({});
  const [refreshTick, setRefreshTick] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [data, setData] = useState({});
  const [asOf, setAsOf] = useState(() => formatTimeHHMM(new Date()));
  const [expandedPanel, setExpandedPanel] = useState(null);
  const lastExpandBtnRef = useRef(null);

  useEffect(() => {
    fetchJson("/api/registry/filters")
      .then(setFiltersMeta)
      .catch((e) => setError(e.message));
  }, []);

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

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "Escape" && filters.district && !expandedPanel) {
        setFilters((prev) => ({ ...prev, district: "" }));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [filters.district, expandedPanel]);

  const activeFilterCount = useMemo(
    () => Object.values(filters).filter((v) => v !== undefined && v !== null && v !== "").length,
    [filters]
  );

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
                ? (topLegal.label === "RECOGNISED_REFUGEE"
                    ? "Recognised"
                    : formatCodeLabel(topLegal.label).split(/[\s-]+/)[0])
                : "",
              title: { offsetCenter: ["0%", "28%"], fontSize: 10, lineHeight: 12, color: AXIS_TEXT },
              detail: {
                valueAnimation: true,
                offsetCenter: ["0%", "-14%"],
                fontSize: 18,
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
        radius: "38%",
        center: ["54%", "52%"],
        axisNameGap: 6,
        splitNumber: 3,
        axisName: { color: "#173456", fontSize: 10, fontWeight: 600 },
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

  const expandedModalConfig = useMemo(() => {
    if (!expandedPanel) return null;
    if (expandedPanel === "map") {
      const distItems = [...(data.districts?.items || [])].sort(
        (a, b) => (b.value ?? 0) - (a.value ?? 0)
      );
      const matchedTotal = data.districts?.matched_count?.value ?? 0;
      const totalCount = data.districts?.total_count?.value ?? 0;
      const notMappedCount = Math.max(0, totalCount - matchedTotal);
      return {
        title: "Refugees by District",
        subtitle: `${matchedTotal} mapped · ${notMappedCount} not mapped to a district`,
        isMap: true,
        renderCustomBody: () => (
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
        ),
      };
    }

    const configs = {
      legal: {
        title: "Legal Status",
        option: legalOption,
        rows: legalItems.map((i) => [formatCodeLabel(i.label), fmtCell(i), fmtPct(i, totalReg)]),
        columns: ["Status", "Count", "%"],
      },
      age: {
        title: "Age Distribution",
        option: ageOption,
        rows: ageItems.map((i) => [i.label, fmtCell(i), fmtPct(i, totalReg)]),
        columns: ["Age Band", "Count", "%"],
      },
      insights: {
        title: "Registry insights",
        option: insightsOption,
        rows: insightsData.map((r) => [r.label, fmtCell(r.cell), `${pctNum(r.cell, totalReg)}%`]),
        columns: ["Indicator", "Count", "%"],
      },
      household: {
        title: "Household Composition",
        option: hhBucketsOption,
        rows: [
          ...hhGauges.map((g) => [`Part of household: ${g.label}`, fmtCell(g.cell), `${g.pct}%`]),
          ...hhBuckets.map((b) => [`Size ${b.label}`, fmtCell(b), ""]),
        ],
        columns: ["Category / Size", "Count", "%"],
      },
      origin: {
        title: "Country of Origin",
        option: originRadarOption,
        rows: countryItems.map((i) => [formatCodeLabel(i.label), fmtCell(i), fmtPct(i, totalReg)]),
        columns: ["Origin", "Count", "%"],
      },
      gender: {
        title: "Gender & age",
        option: genderStackedOption,
        rows: ageItems.map((b) => [b.label, fmtCell(b.female), fmtCell(b.male), fmtCell(b)]),
        columns: ["Age Band", "Women", "Men", "Total"],
      },
    };
    const cfg = configs[expandedPanel];
    if (!cfg) return null;
    return {
      title: cfg.title,
      columns: cfg.columns,
      rows: cfg.rows,
      renderChart: () => (
        <EChartCard title="" loading={loading} isEmpty={false} option={cfg.option} />
      ),
    };
  }, [
    expandedPanel,
    data.districts,
    filters.district,
    toggleDistrict,
    loading,
    byDistrictLower,
    legalOption,
    legalItems,
    totalReg,
    ageOption,
    ageItems,
    insightsOption,
    insightsData,
    hhBucketsOption,
    hhGauges,
    hhBuckets,
    originRadarOption,
    countryItems,
    genderStackedOption,
  ]);

  const shellConfig = useMemo(
    () => ({
      ...DASHBOARD_CONFIGS.registry,
      footerGoal:
        "Goal: Aggregates only (no names, internal/functional IDs, or account numbers)" +
        (smallCountThreshold > 0
          ? ` · Groups under ${smallCountThreshold} masked (<${smallCountThreshold})`
          : "") +
        " · Fictional demo data · Boundaries: geoBoundaries gbOpen UGA (CC BY 4.0)",
    }),
    [smallCountThreshold]
  );

  return (
    <DashboardShell
      config={shellConfig}
      asOf={asOf}
      loading={loading}
      error={error}
      activeFilterCount={activeFilterCount}
      onClearFilters={() => setFilters({})}
      onRefresh={() => setRefreshTick((n) => n + 1)}
      kpiCards={kpiCards}
      expandedPanel={expandedModalConfig}
      onCloseExpanded={() => setExpandedPanel(null)}
      returnFocusRef={lastExpandBtnRef}
      filterControls={(dispatchSide) =>
        DASHBOARD_CONFIGS.registry.filterDefs.map((fd) => (
          <SidebarSelect
            key={fd.key}
            id={fd.id}
            label={fd.label}
            value={filters[fd.key] || ""}
            options={filtersMeta?.[fd.metaKey] || []}
            formatOption={formatCodeLabel}
            onChange={(v) => setFilter(fd.key, v)}
            onSelectOpen={() => dispatchSide({ type: "SELECT_OPEN" })}
            onSelectClose={() => dispatchSide({ type: "SELECT_CLOSE" })}
          />
        ))
      }
      panelsContent={
        <>
          {/* 1. Legal Status (ring gauge + pill legend) */}
          <ChartPanel
            title="Legal Status"
            onExpand={(e) => openPanel("legal", e)}
          >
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
          </ChartPanel>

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
          <ChartPanel
            title="Household Composition"
            className="ov-hh-panel"
            onExpand={(e) => openPanel("household", e)}
          >
            <div className="ov-hh-chips">
              <span className="ov-hh-chip">Avg {comp.avg_hh_size ? Number(comp.avg_hh_size).toFixed(1) : "—"}</span>
              <span className="ov-hh-chip">People {fmtCell(comp.total_hh_people)}</span>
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
          </ChartPanel>

          {/* 6. Country of Origin (radar spread chart + compact legend) */}
          <ChartPanel
            title="Country of Origin"
            onExpand={(e) => openPanel("origin", e)}
          >
            {loading ? (
              <div className="empty-state" role="status">Loading…</div>
            ) : !countryItems.length ? (
              <div className="empty-state">No records match the selected filters.</div>
            ) : (
              <div className="ov-origin-wrap">
                <EChartCard title="" loading={false} isEmpty={false} option={originRadarOption} />
              </div>
            )}
          </ChartPanel>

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
        </>
      }
    />
  );
}
