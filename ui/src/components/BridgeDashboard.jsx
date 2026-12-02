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
      reconErrors: "/api/bridge/charts/recon-errors",
      bankLedger: "/api/bridge/charts/bank-ledger",
      envelopes: `/api/bridge/charts/envelopes-overview${qs}`,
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
  const errorItems = data.reconErrors?.items || [];
  const ledgerItems = data.bankLedger?.items || [];
  const envItems = data.envelopes?.items || [];

  const revRate = Number(k.reversal_or_failure_rate?.value ?? 0);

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
        tone: "violet",
        label: "Shipped to bank",
        value: fmtCell(k.shipped_to_bank),
        sub: "Dispatched to sponsor bank",
        small: isSmallGroup(k.shipped_to_bank),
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
        tone: "olive",
        label: "Total disbursed (UGX)",
        value: fmtCell(k.total_disbursed_ugx),
        sub: "Declared envelope total",
      },
      {
        tone: "amber",
        label: "Avg time to reconcile",
        value: formatDurationSeconds(k.avg_sec_to_reconcile),
        sub: "Envelope to reconciliation",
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
    [k, revRate]
  );

  // 1. Payment Stage: ring gauge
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
          stageItems.map((i) => `${formatCodeLabel(i.label)}: ${fmtCell(i)}`).join("<br/>"),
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
            itemStyle: { color: SEMANTIC_COLORS.reconciled },
          },
          axisLine: { lineStyle: { width: 12, color: [[1, GRID_LINE]] } },
          splitLine: { show: false },
          axisTick: { show: false },
          axisLabel: { show: false },
          data: [
            {
              value: reconciledStagePct,
              name: "Reconciled",
              title: { offsetCenter: ["0%", "38%"], fontSize: 10, color: AXIS_TEXT },
              detail: {
                valueAnimation: true,
                offsetCenter: ["0%", "-24%"],
                fontSize: 15,
                fontWeight: 800,
                color: PRIMARY_INK,
                formatter: "{value}%",
              },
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

  // 3. Reconciliation Errors: thin progress bars
  const errBarsOption = useMemo(() => {
    const maxErr = Math.max(1, ...errorItems.map((e) => e.value ?? 0));
    return {
      tooltip: { trigger: "axis" },
      grid: { left: 120, right: 32, top: 12, bottom: 16 },
      xAxis: { type: "value", max: maxErr, show: false },
      yAxis: {
        type: "category",
        inverse: true,
        data: errorItems.map((e) => formatCodeLabel(e.label)),
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { fontSize: 11, color: PRIMARY_INK, width: 110, overflow: "truncate" },
      },
      series: [
        {
          type: "bar",
          barWidth: 10,
          showBackground: true,
          backgroundStyle: { color: "#EEF2F6", borderRadius: 6 },
          itemStyle: { color: SEMANTIC_COLORS.error, borderRadius: 6 },
          label: { show: true, position: "right", fontSize: 11, fontWeight: 700, color: PRIMARY_INK },
          data: errorItems.map((e) => e.value ?? 0),
        },
      ],
    };
  }, [errorItems]);

  // 4. Bank Ledger: stacked columns (Debits vs Credits)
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
        {
          name: "Amount (UGX)",
          type: "bar",
          stack: "ledger",
          barMaxWidth: 28,
          data: ledgerItems.map((i) => Number(i.total_amount ?? 0)),
        },
        {
          name: "Tx count",
          type: "bar",
          stack: "ledger",
          barMaxWidth: 28,
          data: ledgerItems.map((i) => Number(i.value ?? 0)),
        },
      ],
    }),
    [ledgerItems]
  );

  // 5. Funds Status per Envelope: small rings
  const envCount = envItems.length;
  const availCount = envItems.filter((e) => e.funds_available === "FUNDS_AVAILABLE").length;
  const blockedCount = envItems.filter((e) => e.funds_blocked === "FUNDS_BLOCK_SUCCESS").length;
  const fundsRings = [
    {
      label: "Funds available",
      count: availCount,
      pct: envCount > 0 ? Number(((availCount / envCount) * 100).toFixed(1)) : 0,
      color: SEMANTIC_COLORS.available,
    },
    {
      label: "Funds blocked",
      count: blockedCount,
      pct: envCount > 0 ? Number(((blockedCount / envCount) * 100).toFixed(1)) : 0,
      color: SEMANTIC_COLORS.blocked,
    },
  ];

  // 6. Payment Funnel (Tall Right Panel): funnel chart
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
          label: {
            show: true,
            position: "right",
            fontSize: 10.5,
            color: PRIMARY_INK,
            fontWeight: 600,
            formatter: "{b}: {c}",
          },
          labelLine: {
            show: true,
            length: 10,
            lineStyle: { color: AXIS_TEXT },
          },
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
        option: stageRingOption,
        columns: ["Stage", "Disbursements", "Amount (UGX)"],
        rows: stageItems.map((s) => [
          formatCodeLabel(s.label),
          fmtCell(s),
          Number(s.total_amount || 0).toLocaleString(),
        ]),
      },
      daily: {
        title: "Disbursed per Day (UGX)",
        option: dailyAreaOption,
        columns: ["Date", "Disbursements", "Amount (UGX)"],
        rows: dailyItems.map((d) => [
          d.day,
          fmtCell(d.disbursement_count),
          Number(d.total_amount || 0).toLocaleString(),
        ]),
      },
      errors: {
        title: "Reconciliation Errors",
        option: errorItems.length ? errBarsOption : null,
        columns: ["Error Reason", "Count"],
        rows: errorItems.length
          ? errorItems.map((e) => [formatCodeLabel(e.label), fmtCell(e)])
          : [["No reconciliation errors", "0"]],
      },
      ledger: {
        title: "Bank Ledger (Debits vs Credits)",
        option: ledgerStackedOption,
        columns: ["Type", "Transactions", "Amount (UGX)"],
        rows: ledgerItems.map((l) => [
          formatCodeLabel(l.label),
          fmtCell(l),
          Number(l.total_amount || 0).toLocaleString(),
        ]),
      },
      funds: {
        title: "Funds Status per Envelope",
        option: null,
        columns: ["Date", "Programme", "Available", "Blocked"],
        rows: envItems.map((e) => [
          e.envelope_date,
          e.programme,
          formatCodeLabel(e.funds_available),
          formatCodeLabel(e.funds_blocked),
        ]),
      },
      envelopes: {
        title: "Envelopes Overview",
        option: null,
        columns: ["Date", "Programme", "Declared", "Shipped", "Reconciled", "Amount (UGX)"],
        rows: envItems.map((e) => [
          e.envelope_date,
          e.programme,
          fmtCell(e.declared),
          fmtCell(e.shipped),
          fmtCell(e.reconciled),
          Number(e.declared_amount || 0).toLocaleString(),
        ]),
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
      columns: cfg.columns,
      rows: cfg.rows,
      renderChart: cfg.option
        ? () => <EChartCard title="" loading={loading} isEmpty={false} option={cfg.option} />
        : null,
    };
  }, [
    expandedPanel,
    stageRingOption,
    stageItems,
    dailyAreaOption,
    dailyItems,
    errorItems,
    errBarsOption,
    ledgerStackedOption,
    ledgerItems,
    envItems,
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
          <SidebarSelect
            id="br-prog"
            label="Programme"
            value={filters.programme || ""}
            options={filtersMeta?.programmes || []}
            onChange={(v) => setFilter("programme", v)}
            onSelectOpen={() => dispatchSide({ type: "SELECT_OPEN" })}
            onSelectClose={() => dispatchSide({ type: "SELECT_CLOSE" })}
          />
          <SidebarSelect
            id="br-code"
            label="Benefit code"
            value={filters.benefit_code || ""}
            options={filtersMeta?.benefit_codes || []}
            onChange={(v) => setFilter("benefit_code", v)}
            onSelectOpen={() => dispatchSide({ type: "SELECT_OPEN" })}
            onSelectClose={() => dispatchSide({ type: "SELECT_CLOSE" })}
          />
          <SidebarSelect
            id="br-env"
            label="Envelope"
            value={filters.envelope_id || ""}
            options={filtersMeta?.envelopes || []}
            onChange={(v) => setFilter("envelope_id", v)}
            onSelectOpen={() => dispatchSide({ type: "SELECT_OPEN" })}
            onSelectClose={() => dispatchSide({ type: "SELECT_CLOSE" })}
          />
          <div className="ov-filter-field">
            <label htmlFor="br-from">Date from</label>
            <input
              id="br-from"
              type="date"
              value={filters.date_from || ""}
              onChange={(e) => setFilter("date_from", e.target.value)}
            />
          </div>
          <div className="ov-filter-field">
            <label htmlFor="br-to">Date to</label>
            <input
              id="br-to"
              type="date"
              value={filters.date_to || ""}
              onChange={(e) => setFilter("date_to", e.target.value)}
            />
          </div>
          <SidebarSelect
            id="br-stg"
            label="Payment stage"
            value={filters.payment_stage || ""}
            options={filtersMeta?.payment_stages || []}
            formatOption={formatCodeLabel}
            onChange={(v) => setFilter("payment_stage", v)}
            onSelectOpen={() => dispatchSide({ type: "SELECT_OPEN" })}
            onSelectClose={() => dispatchSide({ type: "SELECT_CLOSE" })}
          />
          <SidebarSelect
            id="br-src"
            label="Envelope source"
            value={filters.envelope_source || "pbms"}
            options={filtersMeta?.envelope_sources || []}
            includeAll={false}
            onChange={(v) => setFilter("envelope_source", v)}
            onSelectOpen={() => dispatchSide({ type: "SELECT_OPEN" })}
            onSelectClose={() => dispatchSide({ type: "SELECT_CLOSE" })}
          />
        </>
      )}
      panelsContent={
        <>
          {/* 1. Payment Stage (ring gauge + pills) */}
          <ChartPanel title="Payment Stage" onExpand={(e) => openPanel("stage", e)}>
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
                      <span>{formatCodeLabel(s.label)}</span>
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

          {/* 3. Reconciliation Errors (thin progress bars / clean empty state) */}
          <EChartCard
            title="Reconciliation Errors"
            loading={loading}
            isEmpty={!errorItems.length}
            emptyText="No reconciliation errors"
            option={errBarsOption}
            headerAction={<ExpandBtn title="Reconciliation Errors" onClick={(e) => openPanel("errors", e)} />}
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

          {/* 4. Bank Ledger (stacked columns) */}
          <EChartCard
            title="Bank Ledger (Debits vs Credits)"
            loading={loading}
            isEmpty={!ledgerItems.length}
            option={ledgerStackedOption}
            headerAction={<ExpandBtn title="Bank Ledger (Debits vs Credits)" onClick={(e) => openPanel("ledger", e)} />}
          />

          {/* 5. Funds Status per Envelope (small rings) */}
          <ChartPanel
            title="Funds Status per Envelope"
            subtitle={`${envCount} envelope(s) in scope`}
            onExpand={(e) => openPanel("funds", e)}
          >
            {loading ? (
              <div className="empty-state" role="status">Loading…</div>
            ) : !envItems.length ? (
              <div className="empty-state">No envelopes match filters.</div>
            ) : (
              <div className="ov-mini-rings-grid">
                {fundsRings.map((r) => (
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

          {/* 6. Envelopes Overview (compact table + mini progress bars) */}
          <ChartPanel
            title="Envelopes Overview"
            onExpand={(e) => openPanel("envelopes", e)}
          >
            {loading ? (
              <div className="empty-state" role="status">Loading…</div>
            ) : !envItems.length ? (
              <div className="empty-state">No envelopes match filters.</div>
            ) : (
              <div className="ov-cycles-list">
                {envItems.slice(0, 5).map((e, idx) => {
                  const dec = e.declared?.value ?? 0;
                  const rec = e.reconciled?.value ?? 0;
                  const pct = dec > 0 ? Math.min(100, Math.round((rec / dec) * 100)) : 0;
                  return (
                    <div className="ov-cycle-row" key={`${e.envelope_date}-${idx}`}>
                      <div className="ov-cycle-top">
                        <span className="ov-cycle-name">{e.envelope_date} · {e.programme}</span>
                        <span className="ov-cycle-amt">{Number(e.declared_amount || 0).toLocaleString()} UGX</span>
                      </div>
                      <div className="ov-cycle-bar-track">
                        <div
                          className="ov-cycle-bar-fill"
                          style={{ width: `${pct}%`, backgroundColor: SEMANTIC_COLORS.reconciled }}
                        />
                      </div>
                      <div className="ov-cycle-meta">
                        <span>{rec}/{dec} reconciled</span>
                        <span className="ov-cycle-chip">{formatCodeLabel(e.funds_blocked)}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </ChartPanel>
        </>
      }
    />
  );
}
