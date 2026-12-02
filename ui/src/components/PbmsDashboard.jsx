import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import EChartCard from "./EChartCard.jsx";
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
  PRIMARY_INK,
  SEMANTIC_COLORS,
} from "../config/paletteTokens.js";
import {
  buildQuery,
  fetchJson,
  fmtCell,
  formatTimeHHMM,
  isSmallGroup,
} from "../utils/formatters.js";

function shortCycleCode(name, idx) {
  const m = String(name || "").match(/(\d+)\s*$/);
  return m ? `C${m[1]}` : `C${idx + 1}`;
}

export default function PbmsDashboard() {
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
    fetchJson("/api/pbms/filters")
      .then(setFiltersMeta)
      .catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    const qs = buildQuery(filters);
    const endpoints = {
      kpis: `/api/pbms/kpis${qs}`,
      cycleBreakdown: `/api/pbms/charts/cycle-breakdown${qs}`,
      statusDonut: `/api/pbms/charts/status-donut${qs}`,
      entitlementBands: `/api/pbms/charts/entitlement-bands${qs}`,
      topProgrammes: `/api/pbms/charts/top-programmes${qs}`,
      stageSummary: `/api/pbms/charts/stage-summary${qs}`,
      trend: `/api/pbms/charts/trend${qs}`,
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

  const setFilter = useCallback((key, value) => {
    setFilters((prev) => {
      const next = { ...prev, [key]: value };
      if (key === "programme") next.cycle_name = "";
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

  const openPanel = (panelId, e) => {
    lastExpandBtnRef.current = e?.currentTarget || null;
    setExpandedPanel(panelId);
  };

  const k = data.kpis || {};
  const cycItems = data.cycleBreakdown?.items || [];
  const statusItems = data.statusDonut?.items || [];
  const bandItems = data.entitlementBands?.items || [];
  const topProgs = data.topProgrammes?.items || [];
  const stageItems = data.stageSummary?.items || [];
  const trendItems = data.trend?.items || [];
  const commodityList = k.commodity_summary || [];

  const totalFundVal = Number(k.total_fund_ugx?.value ?? 0);
  const blockedFundVal = Number(k.funds_blocked_ugx?.value ?? 0);
  const blockedPct = totalFundVal > 0 ? Number(Math.min(100, (blockedFundVal / totalFundVal) * 100).toFixed(1)) : 0;

  const kpiCards = useMemo(
    () => [
      {
        tone: "sand",
        label: "Programmes",
        value: fmtCell(k.programmes),
        sub: "Defined in PBMS",
        small: isSmallGroup(k.programmes),
      },
      {
        tone: "violet",
        label: "Disbursement cycles",
        value: fmtCell(k.disbursement_cycles),
        sub: "Configured cycles",
        small: isSmallGroup(k.disbursement_cycles),
      },
      {
        tone: "emerald",
        label: "Distinct people entitled",
        value: fmtCell(k.distinct_people_entitled),
        sub: "Unique beneficiaries (>0)",
        small: isSmallGroup(k.distinct_people_entitled),
      },
      {
        tone: "olive",
        label: "Total fund (UGX)",
        value: fmtCell(k.total_fund_ugx),
        sub: commodityList.length
          ? `Cash only (+${commodityList.length} commodity)`
          : "Cash programmes only",
      },
      {
        tone: "amber",
        label: "Funds blocked (UGX)",
        value: fmtCell(k.funds_blocked_ugx),
        sub: `${blockedPct}% of cash fund`,
        ringPct: blockedPct,
        ringColor: SEMANTIC_COLORS.blocked,
      },
      {
        tone: "rose",
        label: "Active SPAR mappings",
        value: fmtCell(k.active_spar_mappings),
        sub: "ID-to-FA mappings",
        small: isSmallGroup(k.active_spar_mappings),
      },
    ],
    [k, blockedPct, commodityList.length]
  );

  // 1. Cycle breakdown: grouped columns (C1..C8)
  const cycleBarOption = useMemo(
    () => ({
      color: [SEMANTIC_COLORS.declared, SEMANTIC_COLORS.entitled],
      tooltip: {
        trigger: "axis",
        formatter: (params) => {
          const idx = params?.[0]?.dataIndex ?? 0;
          const item = cycItems[idx];
          if (!item) return "";
          const lines = params.map((p) => `${p.marker}${p.seriesName}: <b>${p.value}</b>`);
          return `<b>${item.label}</b><br/>${lines.join("<br/>")}`;
        },
      },
      legend: { top: 0, right: 0, itemWidth: 10, itemHeight: 10, textStyle: { fontSize: 11, color: AXIS_TEXT } },
      grid: { left: 34, right: 12, top: 28, bottom: 26 },
      xAxis: {
        type: "category",
        data: cycItems.map((i, idx) => shortCycleCode(i.cycle_name, idx)),
        axisLine: { lineStyle: { color: GRID_LINE } },
        axisLabel: { fontSize: 11, color: AXIS_TEXT, interval: 0 },
      },
      yAxis: {
        type: "value",
        minInterval: 1,
        splitLine: { lineStyle: { color: GRID_LINE } },
        axisLabel: { fontSize: 11, color: AXIS_TEXT },
      },
      series: [
        { name: "Declared", type: "bar", barMaxWidth: 16, data: cycItems.map((i) => i.declared?.value ?? 0) },
        { name: "Entitled (>0)", type: "bar", barMaxWidth: 16, data: cycItems.map((i) => i.entitled?.value ?? 0) },
      ],
    }),
    [cycItems]
  );

  // 2. Envelope & batch status: ring gauge
  const totalStatusCount = statusItems.reduce((acc, i) => acc + (i.value ?? 0), 0);
  const completeStatusCount = statusItems
    .filter((i) => String(i.label).includes("complete"))
    .reduce((acc, i) => acc + (i.value ?? 0), 0);
  const completeStatusPct = totalStatusCount > 0 ? Number(((completeStatusCount / totalStatusCount) * 100).toFixed(1)) : 0;

  const statusRingOption = useMemo(
    () => ({
      tooltip: {
        trigger: "item",
        formatter: () =>
          statusItems
            .map((i) => `${formatCodeLabel(i.label)}: ${fmtCell(i)}`)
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
            itemStyle: { color: SEMANTIC_COLORS.entitled },
          },
          axisLine: { lineStyle: { width: 12, color: [[1, GRID_LINE]] } },
          splitLine: { show: false },
          axisTick: { show: false },
          axisLabel: { show: false },
          data: [
            {
              value: completeStatusPct,
              name: "Complete",
              title: { offsetCenter: ["0%", "28%"], fontSize: 10, color: AXIS_TEXT },
              detail: {
                valueAnimation: true,
                offsetCenter: ["0%", "-14%"],
                fontSize: 18,
                fontWeight: 800,
                color: PRIMARY_INK,
                formatter: "{value}%",
              },
            },
          ],
        },
      ],
    }),
    [statusItems, completeStatusPct]
  );

  // 3. Entitlement bands (UGX): smooth area
  const bandsAreaOption = useMemo(
    () => ({
      color: [SEMANTIC_COLORS.shipped],
      tooltip: { trigger: "axis" },
      grid: { left: 36, right: 16, top: 24, bottom: 26 },
      xAxis: {
        type: "category",
        boundaryGap: false,
        data: bandItems.map((i) => (i.label === "0 (Not entitled)" ? "0" : i.label)),
        axisLine: { lineStyle: { color: GRID_LINE } },
        axisLabel: { fontSize: 11, color: AXIS_TEXT, interval: 0 },
      },
      yAxis: {
        type: "value",
        minInterval: 1,
        splitLine: { lineStyle: { color: GRID_LINE } },
        axisLabel: { fontSize: 11, color: AXIS_TEXT },
      },
      series: [
        {
          name: "Beneficiaries",
          type: "line",
          smooth: true,
          symbol: "circle",
          symbolSize: 6,
          areaStyle: { opacity: 0.16 },
          label: { show: true, position: "top", fontSize: 11, color: PRIMARY_INK, fontWeight: 700 },
          data: bandItems.map((i) => i.value ?? 0),
        },
      ],
    }),
    [bandItems]
  );

  // 4. Funds by programme: thin horizontal progress bars (blocked vs total)
  const progBarsOption = useMemo(() => {
    const names = topProgs.map((p) => p.programme);
    const maxVal = Math.max(1, ...topProgs.map((p) => Number(p.total_fund_ugx || 0)));
    return {
      tooltip: {
        trigger: "axis",
        formatter: (params) => {
          const idx = params?.[0]?.dataIndex ?? 0;
          const p = topProgs[idx];
          if (!p) return "";
          const comm = p.commodity_qty > 0 ? `<br/>In-kind: ${p.commodity_qty} ${p.commodity_unit}` : "";
          return `<b>${p.programme}</b><br/>Cash total: ${Number(p.total_fund_ugx || 0).toLocaleString()} UGX<br/>Blocked: ${Number(p.blocked_fund_ugx || 0).toLocaleString()} UGX${comm}`;
        },
      },
      grid: { left: 132, right: 44, top: 10, bottom: 16 },
      xAxis: { type: "value", max: maxVal, show: false },
      yAxis: {
        type: "category",
        inverse: true,
        data: names,
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { fontSize: 11, color: PRIMARY_INK, width: 122, overflow: "truncate" },
      },
      series: [
        {
          name: "Cash Total (UGX)",
          type: "bar",
          barWidth: 10,
          showBackground: true,
          backgroundStyle: { color: "#EEF2F6", borderRadius: 6 },
          itemStyle: { color: SEMANTIC_COLORS.blocked, borderRadius: 6 },
          label: {
            show: true,
            position: "right",
            fontSize: 11,
            fontWeight: 700,
            color: PRIMARY_INK,
            formatter: ({ value }) => `${Number(value || 0).toLocaleString()}`,
          },
          data: topProgs.map((p) => Number(p.total_fund_ugx || 0)),
        },
      ],
    };
  }, [topProgs]);

  // 5. Approval & list stage: small rings
  const stageTotal = stageItems.reduce((acc, i) => acc + (i.value ?? 0), 0);
  const stageRings = useMemo(() => {
    const byApproval = { APPROVED: 0, PENDING: 0, REJECTED: 0 };
    stageItems.forEach((i) => {
      const st = String(i.approval_status || "").toUpperCase();
      if (st in byApproval) byApproval[st] += i.value ?? 0;
      else byApproval.PENDING += i.value ?? 0;
    });
    return [
      { label: "Approved", count: byApproval.APPROVED, color: SEMANTIC_COLORS.entitled },
      { label: "Pending", count: byApproval.PENDING, color: SEMANTIC_COLORS.pending },
      { label: "Rejected", count: byApproval.REJECTED, color: SEMANTIC_COLORS.failed },
    ].map((r) => ({
      ...r,
      pct: stageTotal > 0 ? Number(((r.count / stageTotal) * 100).toFixed(1)) : 0,
    }));
  }, [stageItems, stageTotal]);

  // 6. Daily disbursement trend: stacked columns (daily vs prior cumulative)
  const trendStackedOption = useMemo(
    () => ({
      color: [SEMANTIC_COLORS.entitled, SEMANTIC_COLORS.declared],
      tooltip: { trigger: "axis" },
      legend: { top: 0, right: 0, itemWidth: 10, itemHeight: 10, textStyle: { fontSize: 11, color: AXIS_TEXT } },
      grid: { left: 40, right: 12, top: 28, bottom: 26 },
      xAxis: {
        type: "category",
        data: trendItems.map((i) => String(i.date).slice(5)),
        axisLine: { lineStyle: { color: GRID_LINE } },
        axisLabel: { fontSize: 11, color: AXIS_TEXT },
      },
      yAxis: {
        type: "value",
        splitLine: { lineStyle: { color: GRID_LINE } },
        axisLabel: { fontSize: 11, color: AXIS_TEXT },
      },
      series: [
        {
          name: "Daily UGX",
          type: "bar",
          stack: "ugx",
          barMaxWidth: 22,
          data: trendItems.map((i) => Number(i.daily_amount ?? 0)),
        },
        {
          name: "Prior Cumul.",
          type: "bar",
          stack: "ugx",
          barMaxWidth: 22,
          data: trendItems.map((i) => Math.max(0, Number(i.cumulative_amount ?? 0) - Number(i.daily_amount ?? 0))),
        },
      ],
    }),
    [trendItems]
  );

  // Expanded modal config
  const expandedModalConfig = useMemo(() => {
    if (!expandedPanel) return null;
    const configs = {
      cycles: {
        title: "Cycle Breakdown",
        option: cycleBarOption,
        columns: ["Programme", "Cycle", "Type", "Declared", "Entitled", "Fund"],
        rows: cycItems.map((c) => [
          c.programme,
          c.cycle_name,
          c.benefit_type === "COMMODITY" ? `In-kind (${c.measurement_unit})` : "Cash (UGX)",
          fmtCell(c.declared),
          fmtCell(c.entitled),
          `${Number(c.total_fund || 0).toLocaleString()} ${c.measurement_unit}`,
        ]),
      },
      status: {
        title: "Envelope & Batch Status",
        option: statusRingOption,
        columns: ["Status", "Count"],
        rows: statusItems.map((s) => [formatCodeLabel(s.label), fmtCell(s)]),
      },
      bands: {
        title: "Entitlement Bands (UGX)",
        option: bandsAreaOption,
        columns: ["Band (UGX)", "Beneficiaries"],
        rows: bandItems.map((b) => [b.label, fmtCell(b)]),
      },
      programmes: {
        title: "Funds by Programme",
        option: progBarsOption,
        columns: ["Programme", "Cycles", "Cash Total (UGX)", "Blocked (UGX)", "Note"],
        rows: topProgs.map((p) => [
          p.programme,
          fmtCell(p.disbursement_cycles),
          Number(p.total_fund_ugx || 0).toLocaleString(),
          Number(p.blocked_fund_ugx || 0).toLocaleString(),
          p.commodity_qty > 0 ? `${p.commodity_qty} ${p.commodity_unit} (in-kind)` : p.note,
        ]),
      },
      stages: {
        title: "Approval & List Stage",
        option: null,
        columns: ["Stage", "Approval", "Lists"],
        rows: stageItems.map((s) => [
          formatCodeLabel(s.list_stage),
          formatCodeLabel(s.approval_status),
          fmtCell(s),
        ]),
      },
      trend: {
        title: "Disbursement Trend (UGX)",
        option: trendStackedOption,
        columns: ["Date", "Daily (UGX)", "Cumulative (UGX)"],
        rows: trendItems.map((t) => [
          t.date,
          Number(t.daily_amount || 0).toLocaleString(),
          Number(t.cumulative_amount || 0).toLocaleString(),
        ]),
      },
      rankedCycles: {
        title: "Disbursement Cycles",
        option: cycleBarOption,
        columns: ["Cycle", "Declared", "Entitled", "Fund"],
        rows: cycItems.map((c) => [
          c.label,
          fmtCell(c.declared),
          fmtCell(c.entitled),
          `${Number(c.total_fund || 0).toLocaleString()} ${c.measurement_unit}`,
        ]),
      },
    };
    const cfg = configs[expandedPanel];
    if (!cfg) return null;
    return {
      title: cfg.title,
      columns: cfg.columns,
      rows: cfg.rows,
      renderChart: cfg.option
        ? () => <EChartCard title="" loading={loading} isEmpty={false} option={cfg.option} />
        : null,
    };
  }, [
    expandedPanel,
    cycleBarOption,
    cycItems,
    statusRingOption,
    statusItems,
    bandsAreaOption,
    bandItems,
    progBarsOption,
    topProgs,
    stageItems,
    trendStackedOption,
    trendItems,
    loading,
  ]);

  const rankedMaxFund = Math.max(1, ...cycItems.map((c) => Number(c.total_fund || 0)));

  return (
    <DashboardShell
      config={DASHBOARD_CONFIGS.pbms}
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
        DASHBOARD_CONFIGS.pbms.filterDefs.map((fd) => {
          const opts = fd.key === "cycle_name" ? pbmsCycles : filtersMeta?.[fd.metaKey] || [];
          return (
            <SidebarSelect
              key={fd.key}
              id={fd.id}
              label={fd.label}
              value={filters[fd.key] || ""}
              options={opts}
              formatOption={fd.key === "list_stage" || fd.key === "approval_status" ? formatCodeLabel : undefined}
              onChange={(v) => setFilter(fd.key, v)}
              onSelectOpen={() => dispatchSide({ type: "SELECT_OPEN" })}
              onSelectClose={() => dispatchSide({ type: "SELECT_CLOSE" })}
            />
          );
        })
      }
      panelsContent={
        <>
          {/* 1. Cycle Breakdown (grouped columns) */}
          <EChartCard
            title="Cycle Breakdown"
            loading={loading}
            isEmpty={!cycItems.length}
            option={cycleBarOption}
            headerAction={<ExpandBtn title="Cycle Breakdown" onClick={(e) => openPanel("cycles", e)} />}
          />

          {/* 2. Envelope & Batch Status (ring gauge + readable pills) */}
          <ChartPanel
            title="Envelope & Batch Status"
            onExpand={(e) => openPanel("status", e)}
          >
            {loading ? (
              <div className="empty-state" role="status">Loading…</div>
            ) : !statusItems.length ? (
              <div className="empty-state">No records match the selected filters.</div>
            ) : (
              <div className="ov-legal-wrap">
                <div className="ov-legal-gauge">
                  <EChartCard title="" loading={false} isEmpty={false} option={statusRingOption} />
                </div>
                <div className="ov-pill-legend">
                  {statusItems.map((s, idx) => (
                    <span className="ov-pill" key={s.label}>
                      <span
                        className="ov-pill-dot"
                        style={{
                          backgroundColor: String(s.label).includes("complete")
                            ? SEMANTIC_COLORS.entitled
                            : String(s.label).includes("failed")
                              ? SEMANTIC_COLORS.failed
                              : CAT_PALETTE[idx % CAT_PALETTE.length],
                        }}
                      />
                      <span>{formatCodeLabel(s.label)}</span>
                      <strong>{fmtCell(s)}</strong>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </ChartPanel>

          {/* 3. Entitlement Bands (smooth area) */}
          <EChartCard
            title="Entitlement Bands (UGX)"
            loading={loading}
            isEmpty={!bandItems.length}
            emptyText="No entitlement rows match filters."
            option={bandsAreaOption}
            headerAction={<ExpandBtn title="Entitlement Bands (UGX)" onClick={(e) => openPanel("bands", e)} />}
          />

          {/* Tall Right Panel (29%): Ranked Disbursement Cycles */}
          <ChartPanel
            title="Disbursement Cycles"
            subtitle="Cash cycles in UGX; commodity shown separately"
            className="ov-map-card"
            onExpand={(e) => openPanel("rankedCycles", e)}
          >
            {loading ? (
              <div className="empty-state" role="status">Loading…</div>
            ) : !cycItems.length ? (
              <div className="empty-state">No disbursement cycles match filters.</div>
            ) : (
              <div className="ov-cycles-list">
                {cycItems.slice(0, 8).map((c) => {
                  const pct = Math.round((Number(c.total_fund || 0) / rankedMaxFund) * 100);
                  const isComm = c.benefit_type === "COMMODITY";
                  return (
                    <div className="ov-cycle-row" key={c.label}>
                      <div className="ov-cycle-top">
                        <span className="ov-cycle-name" title={c.label}>{c.cycle_name}</span>
                        <span className="ov-cycle-amt">
                          {Number(c.total_fund || 0).toLocaleString()} {c.measurement_unit}
                        </span>
                      </div>
                      <div className="ov-cycle-bar-track">
                        <div
                          className="ov-cycle-bar-fill"
                          style={{
                            width: `${pct}%`,
                            backgroundColor: isComm ? SEMANTIC_COLORS.shipped : SEMANTIC_COLORS.entitled,
                          }}
                        />
                      </div>
                      <div className="ov-cycle-meta">
                        <span>{fmtCell(c.entitled)}/{fmtCell(c.declared)} entitled</span>
                        <span className="ov-cycle-chip">{isComm ? "In-kind" : "Cash"}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </ChartPanel>

          {/* 4. Funds by Programme (thin progress bars) */}
          <EChartCard
            title="Funds by Programme"
            loading={loading}
            isEmpty={!topProgs.length}
            option={progBarsOption}
            headerAction={<ExpandBtn title="Funds by Programme" onClick={(e) => openPanel("programmes", e)} />}
          />

          {/* 5. Approval & List Stage (small rings) */}
          <ChartPanel
            title="Approval & List Stage"
            subtitle="Beneficiary lists by approval"
            onExpand={(e) => openPanel("stages", e)}
          >
            {loading ? (
              <div className="empty-state" role="status">Loading…</div>
            ) : !stageItems.length ? (
              <div className="empty-state">No beneficiary lists match filters.</div>
            ) : (
              <div className="ov-mini-rings-grid">
                {stageRings.map((r) => (
                  <div className="ov-hh-gauge-item" key={r.label}>
                    <div className="ov-hh-ring-wrap">
                      <MiniRing pct={r.pct} color={r.color} size={48} />
                      <span className="ov-hh-ring-pct">{r.count}</span>
                    </div>
                    <span className="ov-hh-gauge-label">{r.label}</span>
                  </div>
                ))}
              </div>
            )}
          </ChartPanel>

          {/* 6. Disbursement Trend (stacked columns) */}
          <EChartCard
            title="Disbursement Trend (UGX)"
            loading={loading}
            isEmpty={!trendItems.length}
            emptyText="No disbursement trend data for filters."
            option={trendStackedOption}
            headerAction={<ExpandBtn title="Disbursement Trend (UGX)" onClick={(e) => openPanel("trend", e)} />}
          />
        </>
      }
    />
  );
}
