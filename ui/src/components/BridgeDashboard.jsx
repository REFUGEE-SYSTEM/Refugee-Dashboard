import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DASHBOARD_CONFIGS } from "../config/dashboards.js";
import { formatCodeLabel } from "../config/labels.js";
import { AXIS_TEXT, GRID_LINE, PRIMARY_INK, SEMANTIC_COLORS } from "../config/paletteTokens.js";
import { buildQuery, fetchJson, fmtCell, formatTimeHHMM, isSmallGroup } from "../utils/formatters.js";
const INITIAL_FILTERS = {};
import ChartPanel from "./shared/ChartPanel.jsx";
import DashboardShell from "./shared/DashboardShell.jsx";
import EChartCard from "./EChartCard.jsx";
import ExpandBtn from "./shared/ExpandBtn.jsx";
import { SidebarSelect } from "./shared/DashboardSidebar.jsx";

function fmtUgx(val) {
  return Number(val || 0).toLocaleString();
}

export default function BridgeDashboard() {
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
      paymentStage: `/api/bridge/charts/payment-stage${qs}`,
      daily: `/api/bridge/charts/daily-disbursed${qs}`,
      progCycle: `/api/bridge/charts/programme-cycle${qs}`,
      ledger: "/api/bridge/charts/bank-ledger",
      byRegion: `/api/bridge/charts/by-region${qs}`,
      spar: `/api/bridge/charts/spar-details${qs}`,
    };

    Promise.all(
      Object.entries(endpoints).map(([k, url]) => fetchJson(url).then((res) => [k, res]))
    )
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
    () => Object.entries(filters).filter(([, v]) => v !== undefined && v !== null && v !== "").length,
    [filters]
  );

  const openPanel = (panelId, e) => {
    lastExpandBtnRef.current = e?.currentTarget || null;
    setExpandedPanel(panelId);
  };

  const k = data.kpis || {};
  const stageItems = data.paymentStage?.items || [];
  const dailyItems = data.daily?.items || [];
  const progCycleItems = data.progCycle?.items || [];
  const ledgerItems = data.ledger?.items || [];
  const regionItems = data.byRegion?.items || [];
  const spar = data.spar || {};

  const successRate = Number(k.success_rate?.value ?? 0);
  const revRate = Number(k.reversal_or_failure_rate?.value ?? 0);

  // H5: Six KPI cards preserved from v7
  const kpiCards = useMemo(
    () => [
      {
        tone: "sand",
        label: "Declared disbursements",
        value: fmtCell(k.declared_disbursements),
        sub: "Cash-only envelopes",
        title: "Total disbursements declared in cash envelopes (commodity envelopes excluded).",
        small: isSmallGroup(k.declared_disbursements),
      },
      {
        tone: "amber",
        label: "Pending payments",
        value: fmtCell(k.pending_payments),
        sub: "Awaiting reconciliation",
        title: "Declared cash disbursements not yet reconciled or reversed.",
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
        title: "Percentage of declared disbursements that are reconciled.",
      },
      {
        tone: "olive",
        label: "Total disbursed (UGX)",
        value: fmtUgx(k.total_disbursed_ugx?.value),
        sub: "Declared cash total",
        title: "Total cash amount declared in UGX.",
      },
      {
        tone: "rose",
        label: "Reversal / failure rate",
        value: `${revRate}%`,
        sub: "Reversed or cancelled",
        ringPct: revRate,
        ringColor: SEMANTIC_COLORS.reversed,
        title: "Percentage of declared disbursements that were reversed or cancelled.",
      },
    ],
    [k, successRate, revRate]
  );

  // 1. Payment Stage (concentric radial rings — polar bar)
  const declaredTot = Number(k.declared_disbursements?.value ?? 0);
  const shippedTot = Number(k.shipped_to_bank?.value ?? 0);
  const reconciledTot = Number(k.reconciled?.value ?? 0);
  const pendingTot = Number(k.pending_payments?.value ?? 0);
  const radialMax = Math.max(1, declaredTot, reconciledTot, shippedTot, pendingTot);

  const stageRadialOption = useMemo(
    () => ({
      color: [SEMANTIC_COLORS.pending, SEMANTIC_COLORS.shipped, SEMANTIC_COLORS.reconciled],
      tooltip: {
        trigger: "item",
        formatter: (p) => `<b>${p.name}</b>: <b>${p.value}</b> of ${declaredTot} declared`,
      },
      polar: { radius: ["34%", "86%"] },
      angleAxis: { max: radialMax, startAngle: 90, show: false },
      radiusAxis: {
        type: "category",
        data: ["Pending", "Shipped", "Reconciled"],
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { fontSize: 9.5, color: AXIS_TEXT, interval: 0 },
      },
      series: [
        {
          type: "bar",
          coordinateSystem: "polar",
          roundCap: true,
          barWidth: 10,
          showBackground: true,
          backgroundStyle: { color: "#EEF2F7" },
          data: [
            { name: "Pending", value: pendingTot, itemStyle: { color: SEMANTIC_COLORS.pending } },
            { name: "Shipped to bank (cumulative)", value: shippedTot, itemStyle: { color: SEMANTIC_COLORS.shipped } },
            { name: "Reconciled", value: reconciledTot, itemStyle: { color: SEMANTIC_COLORS.reconciled } },
          ],
        },
      ],
    }),
    [declaredTot, pendingTot, shippedTot, reconciledTot, radialMax]
  );

  // 2. Disbursed per Day (UGX) — smooth gradient area wave with highlighted peak markers
  const dailyPeak = useMemo(() => {
    if (!dailyItems.length) return null;
    return dailyItems.reduce((best, cur) => ((cur.total_amount || 0) > (best.total_amount || 0) ? cur : best), dailyItems[0]);
  }, [dailyItems]);

  const dailyOption = useMemo(
    () => ({
      color: [SEMANTIC_COLORS.reconciled],
      tooltip: {
        trigger: "axis",
        formatter: (params) => {
          const p = params?.[0];
          const it = dailyItems[p?.dataIndex ?? 0];
          if (!it) return "";
          return `<b>${it.day}</b><br/>Amount: <b>${fmtUgx(it.total_amount)} UGX</b><br/>Disbursements: <b>${fmtCell(it)}</b>`;
        },
      },
      grid: { left: 46, right: 14, top: 26, bottom: 22 },
      xAxis: {
        type: "category",
        boundaryGap: false,
        data: dailyItems.map((d) => d.day.slice(5)),
        axisLine: { lineStyle: { color: GRID_LINE } },
        axisLabel: { fontSize: 10, color: AXIS_TEXT },
      },
      yAxis: {
        type: "value",
        splitNumber: 3,
        splitLine: { lineStyle: { color: GRID_LINE } },
        axisLabel: { fontSize: 10, color: AXIS_TEXT },
      },
      series: [
        {
          name: "UGX",
          type: "line",
          smooth: 0.45,
          symbol: "circle",
          symbolSize: 7,
          lineStyle: { width: 2.5 },
          areaStyle: {
            color: {
              type: "linear",
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: "rgba(23, 133, 89, 0.34)" },
                { offset: 1, color: "rgba(23, 133, 89, 0.03)" },
              ],
            },
          },
          markPoint: dailyPeak
            ? {
                symbolSize: [54, 42],
                label: { fontSize: 9.5, color: "#ffffff", formatter: (p) => fmtUgx(p.value) },
                itemStyle: { color: SEMANTIC_COLORS.entitled },
                data: [{ name: "Peak", coord: [dailyPeak.day.slice(5), dailyPeak.total_amount], value: dailyPeak.total_amount }],
              }
            : undefined,
          data: dailyItems.map((d) => d.total_amount || 0),
        },
      ],
    }),
    [dailyItems, dailyPeak]
  );

  // 3. Amount by programme & cycle (Treemap — UGX cash only)
  const treemapOption = useMemo(() => {
    const palette = [
      SEMANTIC_COLORS.reconciled,
      SEMANTIC_COLORS.pending,
      SEMANTIC_COLORS.failed,
      SEMANTIC_COLORS.reversed,
      SEMANTIC_COLORS.shipped,
      SEMANTIC_COLORS.entitled,
      SEMANTIC_COLORS.declared,
    ];
    return {
      tooltip: {
        trigger: "item",
        formatter: (p) => {
          const d = p.data || {};
          return `<b>${d.programme || ""}</b><br/>${d.name}: <b>${fmtUgx(d.value)} UGX</b><br/>Disbursements: <b>${d.declared ?? 0}</b>`;
        },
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
          itemStyle: { borderColor: "#ffffff", borderWidth: 2, gapWidth: 2 },
          label: { show: true, formatter: "{b}\n{c} UGX", fontSize: 10.5, color: "#ffffff" },
          data: progCycleItems.map((it, idx) => ({
            name: it.cycle_name,
            programme: it.programme,
            value: it.amount_ugx || 0,
            declared: it.declared?.value ?? 0,
            itemStyle: { color: palette[idx % palette.length] },
          })),
        },
      ],
    };
  }, [progCycleItems]);

  // 4. Bank Ledger (Debits vs Credits) — triangle / pyramid columns (pictorialBar)
  const ledgerOption = useMemo(
    () => ({
      color: [SEMANTIC_COLORS.reconciled, SEMANTIC_COLORS.pending],
      tooltip: {
        trigger: "axis",
        formatter: (params) => {
          const idx = params?.[0]?.dataIndex ?? 0;
          const it = ledgerItems[idx];
          if (!it) return "";
          return `<b>${formatCodeLabel(it.label)}</b><br/>Amount: <b>${fmtUgx(it.total_amount)} UGX</b><br/>Tx count: <b>${fmtCell(it)}</b>`;
        },
      },
      grid: { left: 52, right: 12, top: 20, bottom: 22 },
      xAxis: {
        type: "category",
        data: ledgerItems.map((l) => formatCodeLabel(l.label)),
        axisLine: { lineStyle: { color: GRID_LINE } },
        axisLabel: { fontSize: 10.5, color: AXIS_TEXT },
      },
      yAxis: {
        type: "value",
        splitNumber: 3,
        splitLine: { lineStyle: { color: GRID_LINE } },
        axisLabel: { fontSize: 10, color: AXIS_TEXT },
      },
      series: [
        {
          name: "Amount (UGX)",
          type: "pictorialBar",
          symbol: "path://M0,10 L10,10 L5,0 Z",
          barCategoryGap: "36%",
          label: {
            show: true,
            position: "top",
            fontSize: 10,
            fontWeight: 700,
            color: PRIMARY_INK,
            formatter: (p) => fmtUgx(p.value),
          },
          data: ledgerItems.map((l, idx) => ({
            value: l.total_amount || 0,
            itemStyle: { color: idx === 0 ? SEMANTIC_COLORS.reconciled : SEMANTIC_COLORS.pending },
          })),
        },
      ],
    }),
    [ledgerItems]
  );

  // 5. Payments by region & settlement — pill progress bars with value knobs (incl. Not recorded)
  const topSettlements = useMemo(() => regionItems.slice(0, 6), [regionItems]);
  const regionOption = useMemo(() => {
    const maxC = Math.max(1, ...topSettlements.map((r) => r.value ?? 0));
    return {
      color: [SEMANTIC_COLORS.reconciled],
      tooltip: {
        trigger: "item",
        formatter: (p) => {
          const it = topSettlements[p.dataIndex];
          if (!it) return "";
          return `<b>${formatCodeLabel(it.settlement)}</b> (${formatCodeLabel(it.region)})<br/>Disbursements: <b>${fmtCell(it)}</b><br/>Amount: <b>${fmtUgx(it.amount_ugx)} UGX</b>`;
        },
      },
      grid: { left: 98, right: 34, top: 8, bottom: 8 },
      xAxis: { type: "value", max: Math.ceil(maxC * 1.12), show: false },
      yAxis: {
        type: "category",
        inverse: true,
        data: topSettlements.map((r) => formatCodeLabel(r.settlement)),
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { fontSize: 10.5, color: PRIMARY_INK, width: 92, overflow: "truncate" },
      },
      series: [
        {
          name: "Pill",
          type: "bar",
          barWidth: 10,
          showBackground: true,
          backgroundStyle: { color: "#EEF2F7", borderRadius: 5 },
          itemStyle: { borderRadius: 5 },
          data: topSettlements.map((r) => r.value ?? 0),
        },
        {
          name: "Knob",
          type: "scatter",
          symbolSize: 13,
          itemStyle: { color: "#ffffff", borderColor: SEMANTIC_COLORS.reconciled, borderWidth: 3 },
          label: { show: true, position: "right", distance: 6, fontSize: 10.5, fontWeight: 700, color: PRIMARY_INK },
          data: topSettlements.map((r) => r.value ?? 0),
        },
      ],
    };
  }, [topSettlements]);

  // 6. SPAR mapped details — two semi-circle arc gauges (mapping coverage & resolution success)
  const mapCovPct = Number(spar.mapping_coverage_pct?.value ?? 0);
  const resSucPct = Number(spar.resolution_success_pct?.value ?? 0);

  const makeSemiGauge = (title, pct, color) => ({
    tooltip: { trigger: "item", formatter: `${title}: <b>${pct}%</b>` },
    series: [
      {
        type: "gauge",
        startAngle: 180,
        endAngle: 0,
        center: ["50%", "74%"],
        radius: "105%",
        pointer: { show: false },
        progress: { show: true, width: 12, roundCap: true, itemStyle: { color } },
        axisLine: { lineStyle: { width: 12, color: [[1, GRID_LINE]] } },
        splitLine: { show: false },
        axisTick: { show: false },
        axisLabel: { show: false },
        title: { fontSize: 10, color: AXIS_TEXT, offsetCenter: [0, "16%"] },
        detail: {
          valueAnimation: false,
          offsetCenter: [0, "-16%"],
          fontSize: 15,
          fontWeight: 700,
          color: PRIMARY_INK,
          formatter: "{value}%",
        },
        data: [{ value: pct, name: title }],
      },
    ],
  });

  const sparCovOption = useMemo(
    () => makeSemiGauge("Mapping coverage", mapCovPct, SEMANTIC_COLORS.shipped),
    [mapCovPct]
  );
  const sparResOption = useMemo(
    () => makeSemiGauge("Resolution success", resSucPct, SEMANTIC_COLORS.reconciled),
    [resSucPct]
  );

  const expandedModalConfig = useMemo(() => {
    if (!expandedPanel) return null;
    const map = {
      stage: {
        title: "Payment Stage",
        subtitle: `Current stage vs cumulative shipped (${fmtCell(k.shipped_to_bank)})`,
        option: stageRadialOption,
        columns: ["Current Stage", "Disbursements", "Amount (UGX)"],
        rows: stageItems.map((s) => [formatCodeLabel(s.label || s.payment_stage), fmtCell(s), fmtUgx(s.total_amount)]),
      },
      daily: {
        title: "Disbursed per Day (UGX)",
        option: dailyOption,
        columns: ["Date", "Disbursements", "Amount (UGX)"],
        rows: dailyItems.map((d) => [d.day, fmtCell(d), fmtUgx(d.total_amount)]),
      },
      progCycle: {
        title: "Amount by programme & cycle",
        subtitle: "Cash-only envelopes (UGX)",
        option: treemapOption,
        columns: ["Programme", "Cycle", "Declared", "Amount (UGX)"],
        rows: progCycleItems.map((r) => [r.programme, r.cycle_name, fmtCell(r.declared), fmtUgx(r.amount_ugx)]),
      },
      ledger: {
        title: "Bank Ledger (Debits vs Credits)",
        option: ledgerOption,
        columns: ["Type", "Transactions", "Amount (UGX)"],
        rows: ledgerItems.map((l) => [formatCodeLabel(l.label), fmtCell(l), fmtUgx(l.total_amount)]),
      },
      byRegion: {
        title: "Payments by region & settlement",
        option: regionOption,
        columns: ["Region", "Settlement", "Disbursements", "Amount (UGX)"],
        rows: regionItems.map((r) => [formatCodeLabel(r.region), formatCodeLabel(r.settlement), fmtCell(r), fmtUgx(r.amount_ugx)]),
      },
      spar: {
        title: "SPAR mapped details",
        subtitle: "Aggregated ID-to-financial-address mappings and Bridge resolution (no account IDs or addresses)",
        option: sparCovOption,
        columns: ["Address Type", "Status / Date", "Count"],
        rows: [
          ...(spar.by_type_status || []).map((r) => [r.address_type, r.status, fmtCell(r)]),
          ...(spar.by_date || []).map((d) => ["Created on", d.day, fmtCell(d)]),
          ["Resolution (disbursement_resolution_financial_address)", "Resolved address", `${fmtCell(spar.resolved_disbursements)} / ${fmtCell(spar.total_disbursements)}`],
          ["Resolution (disbursement_resolution_financial_address)", "Failed resolution", fmtCell(spar.failed_resolution_disbursements)],
          ["Resolution (disbursement_resolution_financial_address)", "Pending resolution", fmtCell(spar.pending_resolution_disbursements)],
        ],
      },
    };
    return map[expandedPanel] || null;
  }, [expandedPanel, k.shipped_to_bank, stageRadialOption, stageItems, dailyOption, dailyItems, treemapOption, progCycleItems, ledgerOption, ledgerItems, regionOption, regionItems, sparCovOption, spar]);

  const config = DASHBOARD_CONFIGS.bridge;

  return (
    <DashboardShell
      config={config}
      asOf={asOf}
      loading={loading}
      error={error}
      activeFilterCount={activeFilterCount}
      onClearFilters={() => setFilters(INITIAL_FILTERS)}
      onRefresh={() => setRefreshTick((n) => n + 1)}
      kpiCards={kpiCards}
      kpiNote={
        <div className="ov-kpi-note" role="status">
          Showing <strong>PBMS programme cycles</strong>; test envelopes excluded · Cash-only: commodity envelopes are excluded here; in-kind is on the Beneficiaries dashboard.
        </div>
      }
      expandedPanel={expandedModalConfig}
      onCloseExpanded={() => setExpandedPanel(null)}
      returnFocusRef={lastExpandBtnRef}
      panelsGridClass="ov-pay-grid"
      filterControls={(dispatchSide) => (
        <>
          <SidebarSelect id="br-prog" label="Programme" value={filters.programme || ""} options={filtersMeta?.programmes || []} onChange={(v) => setFilter("programme", v)} onSelectOpen={() => dispatchSide({ type: "SELECT_OPEN" })} onSelectClose={() => dispatchSide({ type: "SELECT_CLOSE" })} />
          <SidebarSelect id="br-code" label="Benefit code" value={filters.benefit_code || ""} options={filtersMeta?.benefit_codes || []} onChange={(v) => setFilter("benefit_code", v)} onSelectOpen={() => dispatchSide({ type: "SELECT_OPEN" })} onSelectClose={() => dispatchSide({ type: "SELECT_CLOSE" })} />
          <SidebarSelect id="br-stg" label="Payment stage" value={filters.payment_stage || ""} options={filtersMeta?.payment_stages || []} formatOption={formatCodeLabel} onChange={(v) => setFilter("payment_stage", v)} onSelectOpen={() => dispatchSide({ type: "SELECT_OPEN" })} onSelectClose={() => dispatchSide({ type: "SELECT_CLOSE" })} />
        </>
      )}
      panelsContent={
        <>
          {/* 1. Payment Stage (concentric radial rings) */}
          <ChartPanel
            title="Payment Stage"
            subtitle={`Cumulative shipped to bank: ${fmtCell(k.shipped_to_bank)}`}
            onExpand={(e) => openPanel("stage", e)}
          >
            {loading ? (
              <div className="empty-state" role="status">Loading…</div>
            ) : !declaredTot ? (
              <div className="empty-state">No disbursements match filters.</div>
            ) : (
              <div className="ov-legal-wrap">
                <div className="ov-legal-gauge">
                  <EChartCard title="" loading={false} isEmpty={false} option={stageRadialOption} />
                </div>
                <div className="ov-pill-legend">
                  {stageItems.map((s) => {
                    const stCode = s.label || s.payment_stage;
                    return (
                    <span className="ov-pill" key={stCode}>
                      <span
                        className="ov-pill-dot"
                        style={{
                          backgroundColor:
                            stCode === "RECONCILED"
                              ? SEMANTIC_COLORS.reconciled
                              : stCode === "SENT_TO_BANK"
                                ? SEMANTIC_COLORS.shipped
                                : SEMANTIC_COLORS.failed,
                        }}
                      />
                      <span>Current: {formatCodeLabel(stCode)}</span>
                      <strong>{fmtCell(s)}</strong>
                    </span>
                    );
                  })}
                </div>
              </div>
            )}
          </ChartPanel>

          {/* 2. Disbursed per Day (smooth gradient area wave + peak marker) */}
          <EChartCard
            title="Disbursed per Day (UGX)"
            loading={loading}
            isEmpty={!dailyItems.length}
            option={dailyOption}
            headerAction={<ExpandBtn title="Disbursed per Day (UGX)" onClick={(e) => openPanel("daily", e)} />}
          />

          {/* 3. Amount by programme & cycle (Treemap) */}
          <EChartCard
            title="Amount by programme & cycle"
            subtitle="Cash-only UGX"
            loading={loading}
            isEmpty={!progCycleItems.length}
            option={treemapOption}
            headerAction={<ExpandBtn title="Amount by programme & cycle" onClick={(e) => openPanel("progCycle", e)} />}
          />

          {/* 4. Bank Ledger (triangle/pyramid pictorialBar) */}
          <EChartCard
            title="Bank Ledger (Debits vs Credits)"
            loading={loading}
            isEmpty={!ledgerItems.length}
            option={ledgerOption}
            headerAction={<ExpandBtn title="Bank Ledger (Debits vs Credits)" onClick={(e) => openPanel("ledger", e)} />}
          />

          {/* 5. Payments by region & settlement (pill progress bars with value knobs) */}
          <EChartCard
            title="Payments by region & settlement"
            loading={loading}
            isEmpty={!topSettlements.length}
            option={regionOption}
            headerAction={<ExpandBtn title="Payments by region & settlement" onClick={(e) => openPanel("byRegion", e)} />}
          />

          {/* 6. SPAR mapped details (two semi-circle arc gauges + count chips) */}
          <ChartPanel
            title="SPAR mapped details"
            subtitle="Active ID-to-address mappings & Bridge resolution"
            onExpand={(e) => openPanel("spar", e)}
          >
            {loading ? (
              <div className="empty-state" role="status">Loading…</div>
            ) : (
              <div className="ov-spar-wrap">
                <div className="ov-spar-gauges">
                  <EChartCard title="" loading={false} isEmpty={false} option={sparCovOption} />
                  <EChartCard title="" loading={false} isEmpty={false} option={sparResOption} />
                </div>
                <div className="ov-spar-chips">
                  <span className="ov-pill">
                    <span className="ov-pill-dot" style={{ backgroundColor: SEMANTIC_COLORS.entitled }} />
                    <span>Active SPAR</span>
                    <strong>{fmtCell(spar.active_mappings)}</strong>
                  </span>
                  <span className="ov-pill">
                    <span className="ov-pill-dot" style={{ backgroundColor: SEMANTIC_COLORS.shipped }} />
                    <span>Mapped</span>
                    <strong>{fmtCell(spar.mapped_beneficiaries)} / {fmtCell(spar.entitled_beneficiaries)}</strong>
                  </span>
                  <span className="ov-pill">
                    <span className="ov-pill-dot" style={{ backgroundColor: SEMANTIC_COLORS.reconciled }} />
                    <span>Resolved</span>
                    <strong>{fmtCell(spar.resolved_disbursements)} / {fmtCell(spar.total_disbursements)}</strong>
                  </span>
                </div>
              </div>
            )}
          </ChartPanel>
        </>
      }
    />
  );
}
