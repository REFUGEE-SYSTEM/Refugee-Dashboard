import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import EChartCard from "./EChartCard.jsx";
import DashboardShell from "./shared/DashboardShell.jsx";
import ChartPanel from "./shared/ChartPanel.jsx";
import ExpandBtn from "./shared/ExpandBtn.jsx";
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
  formatDurationSeconds,
  formatTimeHHMM,
  isSmallGroup,
} from "../utils/formatters.js";

const INITIAL_FILTERS = {
  envelope_source: "pbms",
};

export default function BridgeDashboard() {
  const [filtersMeta, setFiltersMeta] = useState(null);
  const [filters, setFilters] = useState(INITIAL_FILTERS);
  const [refreshTick, setRefreshTick] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [data, setData] = useState({});
  const [asOf, setAsOf] = useState(() => formatTimeHHMM(new Date()));
  const [expandedPanel, setExpandedPanel] = useState(null);
  const lastExpandBtnRef = useRef(null);

  useEffect(() => {
    fetchJson("/api/bridge/filters")
      .then(setFiltersMeta)
      .catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    const qs = buildQuery(filters);
    const endpoints = {
      kpis: `/api/bridge/kpis${qs}`,
      funnel: `/api/bridge/charts/funnel${qs}`,
      paymentStage: `/api/bridge/charts/payment-stage${qs}`,
      daily: `/api/bridge/charts/daily-disbursed${qs}`,
      progCycle: `/api/bridge/charts/programme-cycle${qs}`,
      timeToPay: `/api/bridge/charts/time-to-pay${qs}`,
      bankLedger: "/api/bridge/charts/bank-ledger",
      byRegion: `/api/bridge/charts/by-region${qs}`,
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
    setFilters((prev) => ({ ...prev, [key]: value }));
  }, []);

  const activeFilterCount = useMemo(
    () =>
      Object.entries(filters).filter(
        ([k, v]) => v !== undefined && v !== null && v !== "" && !(k === "envelope_source" && v === "pbms")
      ).length,
    [filters]
  );

  const openPanel = (panelId, e) => {
    lastExpandBtnRef.current = e?.currentTarget || null;
    setExpandedPanel(panelId);
  };

  const k = data.kpis || {};
  const funnelItems = data.funnel?.items || [];
  const stageItems = data.paymentStage?.items || [];
  const dailyItems = data.daily?.items || [];
  const progCycleItems = data.progCycle?.items || [];
  const ttpItems = data.timeToPay?.items || [];
  const ttpAvgSec = data.timeToPay?.avg_sec;
  const ledgerItems = data.bankLedger?.items || [];
  const regionItems = data.byRegion?.items || [];

  const revRate = Number(k.reversal_or_failure_rate?.value ?? 0);
  const successRate = Number(k.success_rate?.value ?? 0);

  const kpiCards = useMemo(
    () => [
      {
        tone: "sand",
        label: "Declared disbursements",
        value: fmtCell(k.declared_disbursements),
        sub: "Cash-only envelopes",
        small: isSmallGroup(k.declared_disbursements),
      },
      {
        tone: "amber",
        label: "Pending payments",
        value: fmtCell(k.pending_payments),
        sub: "Awaiting reconciliation",
        title: "Declared disbursements not yet reconciled or reversed.",
        small: isSmallGroup(k.pending_payments),
      },
      {
        tone: "emerald",
        label: "Reconciled",
        value: fmtCell(k.reconciled),
        sub: "Zero-amount reconciled too",
        title: "Reconciled can exceed shipped because zero-amount disbursements are reconciled without being shipped.",
        small: isSmallGroup(k.reconciled),
      },
      {
        tone: "violet",
        label: "Success rate",
        value: `${successRate}%`,
        sub: "Reconciled / declared",
        ringPct: successRate,
        ringColor: SEMANTIC_COLORS.reconciled,
        title: "Success rate = reconciled disbursements divided by declared disbursements (capped at 100%).",
      },
      {
        tone: "olive",
        label: "Total disbursed (UGX)",
        value: fmtCell(k.total_disbursed_ugx),
        sub: "Declared cash total",
      },
      {
        tone: "rose",
        label: "Reversal / failure rate",
        value: `${revRate}%`,
        sub: "Reversed or cancelled",
        ringPct: revRate,
        ringColor: SEMANTIC_COLORS.reversed,
      },
    ],
    [k, revRate, successRate]
  );

  // 1. Payment Stage: ring gauge (current stage vs cumulative shipped in subtitle)
  const totalStageCnt = stageItems.reduce((acc, i) => acc + (i.value ?? 0), 0);
  const reconciledStageCnt = stageItems
    .filter((i) => i.label === "RECONCILED")
    .reduce((acc, i) => acc + (i.value ?? 0), 0);
  const reconciledStagePct = totalStageCnt > 0 ? Number(((reconciledStageCnt / totalStageCnt) * 100).toFixed(1)) : 0;

  const stageRingOption = useMemo(
    () => ({
      tooltip: {
        trigger: "item",
        formatter: () =>
          stageItems.map((i) => `Current stage · ${formatCodeLabel(i.label)}: ${fmtCell(i)}`).join("<br/>"),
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
          data: [
            {
              value: reconciledStagePct,
              name: "Reconciled",
              title: { offsetCenter: ["0%", "38%"], fontSize: 10, color: AXIS_TEXT },
              detail: { valueAnimation: true, offsetCenter: ["0%", "-24%"], fontSize: 15, fontWeight: 800, color: PRIMARY_INK, formatter: "{value}%" },
            },
          ],
        },
      ],
    }),
    [stageItems, reconciledStagePct]
  );

  // 2. Disbursed per Day: smooth area
  const dailyAreaOption = useMemo(
    () => ({
      color: [SEMANTIC_COLORS.reconciled],
      tooltip: { trigger: "axis" },
      grid: { left: 42, right: 16, top: 24, bottom: 26 },
      xAxis: {
        type: "category",
        boundaryGap: true,
        data: dailyItems.map((i) => String(i.day).slice(5)),
        axisLine: { lineStyle: { color: GRID_LINE } },
        axisLabel: { fontSize: 11, color: AXIS_TEXT },
      },
      yAxis: {
        type: "value",
        splitNumber: 3,
        max: (v) => Math.ceil((v.max || 1) * 1.3),
        splitLine: { lineStyle: { color: GRID_LINE } },
        axisLabel: { fontSize: 11, color: AXIS_TEXT },
      },
      series: [
        {
          name: "Disbursed (UGX)",
          type: "line",
          smooth: true,
          symbol: "circle",
          symbolSize: 6,
          areaStyle: { opacity: 0.16 },
          label: { show: true, position: "top", fontSize: 11, color: PRIMARY_INK, fontWeight: 700 },
          data: dailyItems.map((i) => Number(i.total_amount ?? 0)),
        },
      ],
    }),
    [dailyItems]
  );

  // 3. Amount by programme & cycle: Treemap
  const treemapOption = useMemo(
    () => ({
      color: CAT_PALETTE,
      tooltip: {
        trigger: "item",
        formatter: (p) => `<b>${p.name}</b><br/>Amount: ${Number(p.value || 0).toLocaleString()} UGX`,
      },
      series: [
        {
          type: "treemap",
          left: 4,
          right: 4,
          top: 4,
          bottom: 4,
          roam: false,
          nodeClick: false,
          breadcrumb: { show: false },
          label: { show: true, fontSize: 10.5, formatter: "{b}\n{c} UGX" },
          data: progCycleItems.map((it, idx) => ({
            name: `${it.cycle_name}`,
            value: Number(it.amount_ugx || 0),
            itemStyle: { color: CAT_PALETTE[idx % CAT_PALETTE.length] },
          })),
        },
      ],
    }),
    [progCycleItems]
  );

  // 4. Time to pay: histogram bars
  const ttpHistOption = useMemo(
    () => ({
      color: [SEMANTIC_COLORS.shipped],
      tooltip: { trigger: "axis" },
      grid: { left: 34, right: 12, top: 22, bottom: 24 },
      xAxis: {
        type: "category",
        data: ttpItems.map((i) => i.bucket),
        axisLine: { lineStyle: { color: GRID_LINE } },
        axisLabel: { fontSize: 10.5, color: AXIS_TEXT, interval: 0 },
      },
      yAxis: {
        type: "value",
        splitNumber: 3,
        minInterval: 1,
        max: (v) => Math.ceil((v.max || 1) * 1.25),
        splitLine: { lineStyle: { color: GRID_LINE } },
        axisLabel: { fontSize: 11, color: AXIS_TEXT },
      },
      series: [
        {
          name: "Disbursements",
          type: "bar",
          barMaxWidth: 28,
          label: { show: true, position: "top", fontSize: 11, fontWeight: 700, color: PRIMARY_INK },
          data: ttpItems.map((i) => i.value ?? 0),
        },
      ],
    }),
    [ttpItems]
  );

  // 5. Bank Ledger: stacked columns (Debits vs Credits)
  const ledgerStackedOption = useMemo(
    () => ({
      color: [SEMANTIC_COLORS.credit, SEMANTIC_COLORS.debit],
      tooltip: { trigger: "axis" },
      legend: { top: 0, right: 0, itemWidth: 10, itemHeight: 10, textStyle: { fontSize: 11, color: AXIS_TEXT } },
      grid: { left: 46, right: 12, top: 28, bottom: 26 },
      xAxis: {
        type: "category",
        data: ledgerItems.map((i) => formatCodeLabel(i.label)),
        axisLine: { lineStyle: { color: GRID_LINE } },
        axisLabel: { fontSize: 11, color: AXIS_TEXT },
      },
      yAxis: {
        type: "value",
        splitNumber: 3,
        splitLine: { lineStyle: { color: GRID_LINE } },
        axisLabel: { fontSize: 11, color: AXIS_TEXT },
      },
      series: [
        { name: "Amount (UGX)", type: "bar", stack: "ledger", barMaxWidth: 28, data: ledgerItems.map((i) => Number(i.total_amount ?? 0)) },
        { name: "Tx count", type: "bar", stack: "ledger", barMaxWidth: 28, data: ledgerItems.map((i) => Number(i.value ?? 0)) },
      ],
    }),
    [ledgerItems]
  );

  // 6. Payments by region & settlement: thin progress bars (top 6)
  const topRegionItems = regionItems.slice(0, 6);
  const regionBarsOption = useMemo(() => {
    const maxCnt = Math.max(1, ...topRegionItems.map((r) => r.value ?? 0));
    return {
      tooltip: {
        trigger: "axis",
        formatter: (params) => {
          const idx = params?.[0]?.dataIndex ?? 0;
          const r = topRegionItems[idx];
          if (!r) return "";
          return `<b>${formatCodeLabel(r.settlement)}</b> (${formatCodeLabel(r.region)})<br/>Disbursements: ${fmtCell(r)}<br/>Amount: ${Number(r.amount_ugx || 0).toLocaleString()} UGX`;
        },
      },
      grid: { left: 106, right: 32, top: 8, bottom: 12 },
      xAxis: { type: "value", max: maxCnt, show: false },
      yAxis: {
        type: "category",
        inverse: true,
        data: topRegionItems.map((r) => formatCodeLabel(r.settlement)),
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { fontSize: 11, color: PRIMARY_INK, width: 98, overflow: "truncate" },
      },
      series: [
        {
          type: "bar",
          barWidth: 9,
          showBackground: true,
          backgroundStyle: { color: "#EEF2F6", borderRadius: 6 },
          itemStyle: { color: SEMANTIC_COLORS.entitled, borderRadius: 6 },
          label: { show: true, position: "right", fontSize: 11, fontWeight: 700, color: PRIMARY_INK },
          data: topRegionItems.map((r) => r.value ?? 0),
        },
      ],
    };
  }, [topRegionItems]);

  // 7. Payment Funnel (Tall Right Panel): funnel chart
  const funnelOption = useMemo(
    () => ({
      color: [
        SEMANTIC_COLORS.declared,
        SEMANTIC_COLORS.received,
        SEMANTIC_COLORS.resolved,
        SEMANTIC_COLORS.available,
        SEMANTIC_COLORS.blocked,
        SEMANTIC_COLORS.shipped,
        SEMANTIC_COLORS.reconciled,
        SEMANTIC_COLORS.reversed,
      ],
      tooltip: { trigger: "item", formatter: "{b}: {c}" },
      series: [
        {
          name: "Payment Funnel",
          type: "funnel",
          left: "6%",
          right: "46%",
          top: 12,
          bottom: 12,
          minSize: "12%",
          sort: "none",
          gap: 10,
          labelLayout: { moveOverlap: "shiftY" },
          label: { show: true, position: "right", fontSize: 10.5, color: PRIMARY_INK, fontWeight: 600, formatter: "{b}: {c}" },
          labelLine: { show: true, length: 10, lineStyle: { color: AXIS_TEXT } },
          data: funnelItems.map((f) => ({ name: f.stage, value: f.value ?? 0 })),
        },
      ],
    }),
    [funnelItems]
  );

  const sourceLabel =
    filters.envelope_source === "test"
      ? "Test envelopes (smoke-test)"
      : filters.envelope_source === "all"
        ? "All envelopes (PBMS + test)"
        : "PBMS programme cycles (default)";

  const expandedModalConfig = useMemo(() => {
    if (!expandedPanel) return null;
    const configs = {
      stage: {
        title: "Payment Stage",
        subtitle: `Cumulative shipped to bank: ${fmtCell(k.shipped_to_bank)}`,
        option: stageRingOption,
        columns: ["Current Stage", "Disbursements", "Amount (UGX)"],
        rows: stageItems.map((s) => [formatCodeLabel(s.label), fmtCell(s), Number(s.total_amount || 0).toLocaleString()]),
      },
      daily: {
        title: "Disbursed per Day (UGX)",
        option: dailyAreaOption,
        columns: ["Date", "Disbursements", "Amount (UGX)"],
        rows: dailyItems.map((d) => [d.day, fmtCell(d.disbursement_count), Number(d.total_amount || 0).toLocaleString()]),
      },
      treemap: {
        title: "Amount by programme & cycle",
        option: treemapOption,
        columns: ["Programme", "Cycle", "Declared", "Amount (UGX)"],
        rows: progCycleItems.map((p) => [p.programme, p.cycle_name, fmtCell(p.declared), Number(p.amount_ugx || 0).toLocaleString()]),
      },
      ttp: {
        title: "Time to pay",
        subtitle: `Average envelope to reconciliation: ${formatDurationSeconds(ttpAvgSec)}`,
        option: ttpHistOption,
        columns: ["Bucket", "Disbursements"],
        rows: ttpItems.map((t) => [t.bucket, fmtCell(t)]),
      },
      ledger: {
        title: "Bank Ledger (Debits vs Credits)",
        option: ledgerStackedOption,
        columns: ["Type", "Transactions", "Amount (UGX)"],
        rows: ledgerItems.map((l) => [formatCodeLabel(l.label), fmtCell(l), Number(l.total_amount || 0).toLocaleString()]),
      },
      byRegion: {
        title: "Payments by region & settlement",
        option: regionBarsOption,
        columns: ["Region", "Settlement", "Disbursements", "Amount (UGX)"],
        rows: regionItems.map((r) => [formatCodeLabel(r.region), formatCodeLabel(r.settlement), fmtCell(r), Number(r.amount_ugx || 0).toLocaleString()]),
      },
      funnel: {
        title: "Payment Funnel",
        option: funnelOption,
        columns: ["Funnel Step", "Count"],
        rows: funnelItems.map((f) => [f.stage, fmtCell(f)]),
      },
    };
    const cfg = configs[expandedPanel];
    if (!cfg) return null;
    return {
      title: cfg.title,
      subtitle: cfg.subtitle,
      columns: cfg.columns,
      rows: cfg.rows,
      renderChart: cfg.option
        ? () => <EChartCard title="" loading={loading} isEmpty={false} option={cfg.option} />
        : null,
    };
  }, [
    expandedPanel,
    k.shipped_to_bank,
    stageRingOption,
    stageItems,
    dailyAreaOption,
    dailyItems,
    treemapOption,
    progCycleItems,
    ttpAvgSec,
    ttpHistOption,
    ttpItems,
    ledgerStackedOption,
    ledgerItems,
    regionBarsOption,
    regionItems,
    funnelOption,
    funnelItems,
    loading,
  ]);

  return (
    <DashboardShell
      config={DASHBOARD_CONFIGS.bridge}
      asOf={asOf}
      loading={loading}
      error={error}
      activeFilterCount={activeFilterCount}
      onClearFilters={() => setFilters(INITIAL_FILTERS)}
      onRefresh={() => setRefreshTick((n) => n + 1)}
      kpiCards={kpiCards}
      kpiNote={
        <div className="ov-kpi-note" role="status">
          Envelope source: <strong>{sourceLabel}</strong> · Cash-only funnel (commodity envelopes excluded).
        </div>
      }
      expandedPanel={expandedModalConfig}
      onCloseExpanded={() => setExpandedPanel(null)}
      returnFocusRef={lastExpandBtnRef}
      filterControls={(dispatchSide) => (
        <>
          <SidebarSelect id="br-prog" label="Programme" value={filters.programme || ""} options={filtersMeta?.programmes || []} onChange={(v) => setFilter("programme", v)} onSelectOpen={() => dispatchSide({ type: "SELECT_OPEN" })} onSelectClose={() => dispatchSide({ type: "SELECT_CLOSE" })} />
          <SidebarSelect id="br-code" label="Benefit code" value={filters.benefit_code || ""} options={filtersMeta?.benefit_codes || []} onChange={(v) => setFilter("benefit_code", v)} onSelectOpen={() => dispatchSide({ type: "SELECT_OPEN" })} onSelectClose={() => dispatchSide({ type: "SELECT_CLOSE" })} />
          <SidebarSelect id="br-env" label="Envelope" value={filters.envelope_id || ""} options={filtersMeta?.envelopes || []} onChange={(v) => setFilter("envelope_id", v)} onSelectOpen={() => dispatchSide({ type: "SELECT_OPEN" })} onSelectClose={() => dispatchSide({ type: "SELECT_CLOSE" })} />
          <div className="ov-filter-field">
            <label htmlFor="br-from">Date from</label>
            <input id="br-from" type="date" value={filters.date_from || ""} onChange={(e) => setFilter("date_from", e.target.value)} />
          </div>
          <div className="ov-filter-field">
            <label htmlFor="br-to">Date to</label>
            <input id="br-to" type="date" value={filters.date_to || ""} onChange={(e) => setFilter("date_to", e.target.value)} />
          </div>
          <SidebarSelect id="br-stg" label="Payment stage" value={filters.payment_stage || ""} options={filtersMeta?.payment_stages || []} formatOption={formatCodeLabel} onChange={(v) => setFilter("payment_stage", v)} onSelectOpen={() => dispatchSide({ type: "SELECT_OPEN" })} onSelectClose={() => dispatchSide({ type: "SELECT_CLOSE" })} />
          <SidebarSelect id="br-src" label="Envelope source" value={filters.envelope_source || "pbms"} options={filtersMeta?.envelope_sources || []} includeAll={false} onChange={(v) => setFilter("envelope_source", v)} onSelectOpen={() => dispatchSide({ type: "SELECT_OPEN" })} onSelectClose={() => dispatchSide({ type: "SELECT_CLOSE" })} />
        </>
      )}
      panelsContent={
        <>
          {/* 1. Payment Stage (ring gauge + current stage pills + cumulative shipped subtitle) */}
          <ChartPanel
            title="Payment Stage"
            subtitle={`Cumulative shipped to bank: ${fmtCell(k.shipped_to_bank)}`}
            onExpand={(e) => openPanel("stage", e)}
          >
            {loading ? (
              <div className="empty-state" role="status">Loading…</div>
            ) : !stageItems.length ? (
              <div className="empty-state">No disbursements match filters.</div>
            ) : (
              <div className="ov-legal-wrap">
                <div className="ov-legal-gauge">
                  <EChartCard title="" loading={false} isEmpty={false} option={stageRingOption} />
                </div>
                <div className="ov-pill-legend">
                  {stageItems.map((s, idx) => (
                    <span className="ov-pill" key={s.label}>
                      <span
                        className="ov-pill-dot"
                        style={{
                          backgroundColor:
                            s.label === "RECONCILED"
                              ? SEMANTIC_COLORS.reconciled
                              : s.label === "SENT_TO_BANK"
                                ? SEMANTIC_COLORS.shipped
                                : s.label === "REVERSED"
                                  ? SEMANTIC_COLORS.reversed
                                  : CAT_PALETTE[idx % CAT_PALETTE.length],
                        }}
                      />
                      <span>Current: {formatCodeLabel(s.label)}</span>
                      <strong>{fmtCell(s)}</strong>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </ChartPanel>

          {/* 2. Disbursed per Day (smooth area) */}
          <EChartCard
            title="Disbursed per Day (UGX)"
            loading={loading}
            isEmpty={!dailyItems.length}
            option={dailyAreaOption}
            headerAction={<ExpandBtn title="Disbursed per Day (UGX)" onClick={(e) => openPanel("daily", e)} />}
          />

          {/* 3. Amount by programme & cycle (treemap) */}
          <EChartCard
            title="Amount by programme & cycle"
            loading={loading}
            isEmpty={!progCycleItems.length}
            option={treemapOption}
            headerAction={<ExpandBtn title="Amount by programme & cycle" onClick={(e) => openPanel("treemap", e)} />}
          />

          {/* Tall Right Panel (29%): Payment Funnel */}
          <ChartPanel
            title="Payment Funnel"
            subtitle="Cash-only envelopes (commodity excluded)"
            className="ov-map-card"
            onExpand={(e) => openPanel("funnel", e)}
          >
            {loading ? (
              <div className="empty-state" role="status">Loading…</div>
            ) : !funnelItems.length ? (
              <div className="empty-state">No funnel data for current filters.</div>
            ) : (
              <div className="ov-origin-wrap">
                <EChartCard title="" loading={false} isEmpty={false} option={funnelOption} />
              </div>
            )}
          </ChartPanel>

          {/* 4. Time to pay (histogram) */}
          <ChartPanel
            title="Time to pay"
            subtitle={`Avg ${formatDurationSeconds(ttpAvgSec)}`}
            onExpand={(e) => openPanel("ttp", e)}
          >
            <EChartCard title="" loading={loading} isEmpty={!ttpItems.length} option={ttpHistOption} />
          </ChartPanel>

          {/* 5. Bank Ledger (stacked columns) */}
          <EChartCard
            title="Bank Ledger (Debits vs Credits)"
            loading={loading}
            isEmpty={!ledgerItems.length}
            option={ledgerStackedOption}
            headerAction={<ExpandBtn title="Bank Ledger (Debits vs Credits)" onClick={(e) => openPanel("ledger", e)} />}
          />

          {/* 6. Payments by region & settlement (thin progress bars) */}
          <EChartCard
            title="Payments by region & settlement"
            loading={loading}
            isEmpty={!topRegionItems.length}
            option={regionBarsOption}
            headerAction={<ExpandBtn title="Payments by region & settlement" onClick={(e) => openPanel("byRegion", e)} />}
          />
        </>
      }
    />
  );
}
