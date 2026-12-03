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
import BridgeLedgerLayersCard from "./BridgeLedgerLayersCard.jsx";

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
  const [ledgerSide, setLedgerSide] = useState("debits");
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
      ledger: `/api/bridge/charts/ledger-layers${qs}`,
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
  const ledgerData = data.ledger || {};
  const ledgerLayers = ledgerData.layers || [];
  const ledgerBalance = ledgerData.balance || {};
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
        infoTooltip:
          "Showing PBMS programme cycles; test envelopes excluded. Cash-only: commodity envelopes are excluded here; in-kind is on the Beneficiaries dashboard.",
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
        label: "Total Cash disbursed (UGX)",
        value: fmtUgx(k.total_disbursed_ugx?.value),
        sub: "Declared cash total",
        title: "Total Cash disbursed (UGX) declared in cash envelopes.",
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

  // 1. Payment status (concentric radial rings — polar bar, mutually exclusive summing to Declared)
  const declaredTot = Number(k.declared_disbursements?.value ?? 0);
  const payHues = PANEL_HUES.payments;

  const paymentStatusRows = useMemo(() => {
    const byCode = {};
    for (const s of stageItems) {
      const code = s.label || s.payment_stage;
      if (!byCode[code]) byCode[code] = { count: 0, amount: 0 };
      byCode[code].count += Number(s.value ?? 0);
      byCode[code].amount += Number(s.total_amount ?? 0);
    }
    const rec = byCode.RECONCILED || { count: 0, amount: 0 };
    const sent = byCode.SENT_TO_BANK || { count: 0, amount: 0 };
    const pend = {
      count: (byCode.FA_RESOLVED?.count || 0) + (byCode.UNRESOLVED_OR_PENDING?.count || 0),
      amount: (byCode.FA_RESOLVED?.amount || 0) + (byCode.UNRESOLVED_OR_PENDING?.amount || 0),
    };
    const rev = {
      count: (byCode.REVERSED?.count || 0) + (byCode.CANCELLED?.count || 0),
      amount: (byCode.REVERSED?.amount || 0) + (byCode.CANCELLED?.amount || 0),
    };
    return [
      { key: "reconciled", label: "Reconciled", value: rec.count, amount: rec.amount, color: payHues.paymentStatus.reconciled },
      { key: "sent", label: "Sent to bank (awaiting reconciliation)", value: sent.count, amount: sent.amount, color: payHues.paymentStatus.sentToBank },
      { key: "pending", label: "Pending (not yet sent)", value: pend.count, amount: pend.amount, color: payHues.paymentStatus.pending },
      { key: "reversed", label: "Reversed / failed", value: rev.count, amount: rev.amount, color: payHues.paymentStatus.reversed },
    ];
  }, [stageItems, payHues]);

  const radialMax = Math.max(1, declaredTot, ...paymentStatusRows.map((r) => r.value));

  const stageRadialOption = useMemo(
    () => ({
      color: paymentStatusRows.map((r) => r.color),
      tooltip: {
        trigger: "item",
        formatter: (p) => `<b>${p.name}</b>: <b>${p.value}</b> of ${declaredTot} declared`,
      },
      polar: { radius: ["26%", "88%"] },
      angleAxis: { max: radialMax, startAngle: 90, show: false },
      radiusAxis: {
        type: "category",
        data: [...paymentStatusRows].reverse().map((r) => r.label),
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { show: false },
      },
      series: [
        {
          type: "bar",
          coordinateSystem: "polar",
          roundCap: true,
          barWidth: 9,
          showBackground: true,
          backgroundStyle: { color: "#EEF2F7" },
          data: [...paymentStatusRows].reverse().map((r) => ({
            name: r.label,
            value: r.value,
            itemStyle: { color: r.color },
          })),
        },
      ],
    }),
    [declaredTot, paymentStatusRows, radialMax]
  );

  // 2. Disbursed per Day (UGX) — smooth gradient area wave (Cobalt Blue family)
  const dailyPeak = useMemo(() => {
    if (!dailyItems.length) return null;
    return dailyItems.reduce((best, cur) => ((cur.total_amount || 0) > (best.total_amount || 0) ? cur : best), dailyItems[0]);
  }, [dailyItems]);

  const dailyOption = useMemo(
    () => ({
      color: [payHues.dailyDisbursed.primary],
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
          lineStyle: { width: 2.5, color: payHues.dailyDisbursed.primary },
          itemStyle: { color: payHues.dailyDisbursed.accent },
          areaStyle: {
            color: {
              type: "linear",
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: payHues.dailyDisbursed.areaTop },
                { offset: 1, color: payHues.dailyDisbursed.areaBottom },
              ],
            },
          },
          markPoint: dailyPeak
            ? {
                symbolSize: [54, 42],
                label: { fontSize: 9.5, color: "#ffffff", formatter: (p) => fmtUgx(p.value) },
                itemStyle: { color: payHues.dailyDisbursed.primary },
                data: [{ name: "Peak", coord: [dailyPeak.day.slice(5), dailyPeak.total_amount], value: dailyPeak.total_amount }],
              }
            : undefined,
          data: dailyItems.map((d) => d.total_amount || 0),
        },
      ],
    }),
    [dailyItems, dailyPeak, payHues]
  );

  // 3. Amount by programme & cycle (2-ring Sunburst — Violet / Plum family)
  const sunburstData = useMemo(() => {
    const byProg = new Map();
    const shades = payHues.programmeCycle.shades;
    for (const it of progCycleItems) {
      const prog = it.programme || "Programme";
      if (!byProg.has(prog)) byProg.set(prog, []);
      byProg.get(prog).push(it);
    }
    return Array.from(byProg.entries()).map(([prog, items], idx) => {
      const baseColor = shades[idx % shades.length];
      return {
        name: prog.length > 14 ? `${prog.slice(0, 12)}…` : prog,
        fullName: prog,
        itemStyle: { color: baseColor },
        children: items.map((c, cIdx) => ({
          name: `C${cIdx + 1}`,
          fullName: `${prog} · ${c.cycle_name}`,
          value: c.amount_ugx || 0,
          declared: c.declared?.value ?? 0,
          itemStyle: { color: shades[(idx + cIdx + 1) % shades.length] },
        })),
      };
    });
  }, [progCycleItems, payHues]);

  const sunburstOption = useMemo(
    () => ({
      tooltip: {
        trigger: "item",
        formatter: (p) => {
          const d = p.data || {};
          const title = d.fullName || d.name || "";
          return `<b>${title}</b><br/>Amount: <b>${fmtUgx(p.value)} UGX</b>${d.declared !== undefined ? `<br/>Disbursements: <b>${d.declared}</b>` : ""}`;
        },
      },
      series: [
        {
          type: "sunburst",
          radius: ["18%", "92%"],
          sort: undefined,
          emphasis: { focus: "ancestor" },
          itemStyle: { borderColor: "#ffffff", borderWidth: 2, borderRadius: 4 },
          levels: [
            {},
            {
              r0: "18%",
              r: "56%",
              label: { rotate: "tangential", fontSize: 9.5, color: "#ffffff", fontWeight: 600 },
            },
            {
              r0: "58%",
              r: "92%",
              label: { align: "center", fontSize: 9.5, color: "#ffffff", fontWeight: 700 },
            },
          ],
          data: sunburstData,
        },
      ],
    }),
    [sunburstData]
  );

  const topCycleLegend = useMemo(
    () =>
      [...progCycleItems]
        .sort((a, b) => (b.amount_ugx || 0) - (a.amount_ugx || 0))
        .slice(0, 4)
        .map((it, idx) => ({
          ...it,
          shortLabel: `C${idx + 1}`,
          color: payHues.programmeCycle.shades[idx % payHues.programmeCycle.shades.length],
        })),
    [progCycleItems, payHues]
  );

  // 4. Bank Ledger (2.5D layered area chart rendered via BridgeLedgerLayersCard)
  const ledgerDebTot = Number(ledgerBalance.total_debit ?? 0);
  const ledgerCredTot = Number(ledgerBalance.total_credit ?? 0);
  const ledgerDiff = Number(ledgerBalance.diff ?? 0);
  const ledgerBalanced = ledgerBalance.balanced !== false && ledgerDiff < 0.01;
  const ledgerBalanceText = ledgerBalanced
    ? `Debits ${fmtUgx(ledgerDebTot)} = Credits ${fmtUgx(ledgerCredTot)}, balanced`
    : `Out of balance by ${fmtUgx(ledgerDiff)} UGX`;

  // 5. Payments by region & settlement — pill progress bars with value knobs (Emerald Green family)
  const topSettlements = useMemo(() => regionItems.slice(0, 6), [regionItems]);
  const regionOption = useMemo(() => {
    const maxC = Math.max(1, ...topSettlements.map((r) => r.value ?? 0));
    return {
      color: [payHues.byRegion.primary],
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
          itemStyle: { borderRadius: 5, color: payHues.byRegion.primary },
          data: topSettlements.map((r) => r.value ?? 0),
        },
        {
          name: "Knob",
          type: "scatter",
          symbolSize: 13,
          itemStyle: { color: "#ffffff", borderColor: payHues.byRegion.accent, borderWidth: 3 },
          label: { show: true, position: "right", distance: 6, fontSize: 10.5, fontWeight: 700, color: PRIMARY_INK },
          data: topSettlements.map((r) => r.value ?? 0),
        },
      ],
    };
  }, [topSettlements, payHues]);

  // 6. SPAR mapped details — two semi-circle arc gauges (Magenta / Rose family)
  const mapCovPct = Number(spar.mapping_coverage_pct?.value ?? 0);
  const resSucPct = Number(spar.resolution_success_pct?.value ?? 0);

  const makeSemiGauge = (title, pct, color, tooltipNote = "") => ({
    tooltip: {
      trigger: "item",
      formatter: `${title}: <b>${pct}%</b>${tooltipNote ? `<br/><span style="font-size:11px">${tooltipNote}</span>` : ""}`,
    },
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
    () => makeSemiGauge("Mapping coverage", mapCovPct, payHues.sparDetails.coverage),
    [mapCovPct, payHues]
  );
  const sparResOption = useMemo(
    () =>
      makeSemiGauge(
        "Resolution success",
        resSucPct,
        payHues.sparDetails.resolution,
        "Resolved in FA table OR already shipped/reconciled"
      ),
    [resSucPct, payHues]
  );

  const expandedModalConfig = useMemo(() => {
    if (!expandedPanel) return null;
    const map = {
      stage: {
        title: "Payment status",
        subtitle: `Mutually exclusive status (sum = ${declaredTot}) vs cumulative shipped (${fmtCell(k.shipped_to_bank)})`,
        option: stageRadialOption,
        columns: ["Payment Status", "Disbursements", "Amount (UGX)"],
        rows: paymentStatusRows.map((s) => [s.label, s.value, fmtUgx(s.amount)]),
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
        option: sunburstOption,
        columns: ["Programme", "Cycle", "Declared", "Amount (UGX)"],
        rows: progCycleItems.map((r) => [r.programme, r.cycle_name, fmtCell(r.declared), fmtUgx(r.amount_ugx)]),
      },
      ledger: {
        title: "Bank Ledger",
        subtitle: `Treasury ledger by envelope (aggregate, cash-only) · ${ledgerBalanceText}`,
        customBody: (
          <BridgeLedgerLayersCard
            ledgerData={ledgerData}
            side={ledgerSide}
            loading={loading}
            className="ov-modal-map-canvas"
          />
        ),
        columns: [
          "Time Step",
          ...ledgerLayers.map((l) => l.label),
          ...(ledgerData.zero_envelopes || []).map((z) => z.label),
          `Total (${ledgerSide === "credits" ? "Credits" : "Debits"})`,
        ],
        rows: [
          ...(ledgerData.time_steps || []).map((ts, tIdx) => {
            const sideKey = ledgerSide === "credits" ? "credits" : "debits";
            const vals = ledgerLayers.map((l) => Number((l[sideKey] || [])[tIdx] || 0));
            const zeros = (ledgerData.zero_envelopes || []).map(() => 0);
            const rowTot = vals.reduce((a, b) => a + b, 0);
            return [ts, ...vals.map(fmtUgx), ...zeros.map(fmtUgx), fmtUgx(rowTot)];
          }),
          [
            "Total",
            ...ledgerLayers.map((l) =>
              fmtUgx(ledgerSide === "credits" ? l.total_credit : l.total_debit)
            ),
            ...(ledgerData.zero_envelopes || []).map(() => "0"),
            fmtUgx(ledgerSide === "credits" ? ledgerCredTot : ledgerDebTot),
          ],
          [
            "Balance",
            ...ledgerLayers.map(() => "—"),
            ...(ledgerData.zero_envelopes || []).map(() => "—"),
            ledgerBalanceText,
          ],
        ],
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
          ["Resolution success (FA resolved OR shipped/reconciled)", "Effective resolved", `${fmtCell(spar.resolved_disbursements)} / ${fmtCell(spar.total_disbursements)} (${resSucPct}%)`],
          ["Raw FA table (disbursement_resolution_financial_address)", "Resolved FA row", fmtCell(spar.fa_resolved_disbursements)],
          ["Raw FA table (disbursement_resolution_financial_address)", "Pending FA row (already sent to bank)", fmtCell(spar.shipped_pending_fa_disbursements)],
          ["Raw FA table (disbursement_resolution_financial_address)", "Failed resolution", fmtCell(spar.failed_resolution_disbursements)],
          ["Raw FA table (disbursement_resolution_financial_address)", "Pending resolution (total raw)", fmtCell(spar.pending_resolution_disbursements)],
        ],
      },
    };
    return map[expandedPanel] || null;
  }, [expandedPanel, declaredTot, k.shipped_to_bank, stageRadialOption, paymentStatusRows, dailyOption, dailyItems, sunburstOption, progCycleItems, ledgerData, ledgerLayers, ledgerSide, ledgerDebTot, ledgerCredTot, ledgerBalanceText, loading, regionOption, regionItems, sparCovOption, spar]);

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
      expandedPanel={expandedModalConfig}
      onCloseExpanded={() => setExpandedPanel(null)}
      returnFocusRef={lastExpandBtnRef}
      panelsGridClass="ov-pay-grid"
      filterControls={(dispatchSide) => (
        <>
          <SidebarSelect id="br-prog" label="Programme" value={filters.programme || ""} options={filtersMeta?.programmes || []} onChange={(v) => setFilter("programme", v)} onSelectOpen={() => dispatchSide({ type: "SELECT_OPEN" })} onSelectClose={() => dispatchSide({ type: "SELECT_CLOSE" })} />
          <SidebarSelect id="br-code" label="Benefit code" value={filters.benefit_code || ""} options={filtersMeta?.benefit_codes || []} onChange={(v) => setFilter("benefit_code", v)} onSelectOpen={() => dispatchSide({ type: "SELECT_OPEN" })} onSelectClose={() => dispatchSide({ type: "SELECT_CLOSE" })} />
          <SidebarSelect id="br-stg" label="Payment status" value={filters.payment_stage || ""} options={filtersMeta?.payment_stages || []} formatOption={formatCodeLabel} onChange={(v) => setFilter("payment_stage", v)} onSelectOpen={() => dispatchSide({ type: "SELECT_OPEN" })} onSelectClose={() => dispatchSide({ type: "SELECT_CLOSE" })} />
        </>
      )}
      panelsContent={
        <>
          {/* 1. Payment status (concentric radial rings) */}
          <ChartPanel
            title="Payment status"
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
                <div className="ov-status-legend">
                  {paymentStatusRows.map((r) => (
                    <div className="ov-status-row" key={r.key}>
                      <span className="ov-status-left">
                        <span className="ov-pill-dot" style={{ backgroundColor: r.color }} />
                        <span title={r.label}>{r.label}</span>
                      </span>
                      <strong>{r.value}</strong>
                    </div>
                  ))}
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

          {/* 3. Amount by programme & cycle (Sunburst + compact top segments legend) */}
          <ChartPanel
            title="Amount by programme & cycle"
            subtitle="Cash-only UGX"
            onExpand={(e) => openPanel("progCycle", e)}
          >
            {loading ? (
              <div className="empty-state" role="status">Loading…</div>
            ) : !progCycleItems.length ? (
              <div className="empty-state">No programme cycle amounts match filters.</div>
            ) : (
              <div className="ov-sunburst-wrap">
                <div className="ov-sunburst-chart">
                  <EChartCard title="" loading={false} isEmpty={false} option={sunburstOption} />
                </div>
                <div className="ov-sunburst-legend">
                  {topCycleLegend.map((it, idx) => (
                    <div className="ov-sunburst-item" key={`${it.programme}-${it.cycle_name}-${idx}`} title={`${it.programme} · ${it.cycle_name}: ${fmtUgx(it.amount_ugx)} UGX`}>
                      <span className="ov-sunburst-item-name">
                        <span className="ov-pill-dot" style={{ backgroundColor: it.color }} />
                        <span>{it.shortLabel} · {it.programme}</span>
                      </span>
                      <strong>{fmtUgx(it.amount_ugx)}</strong>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </ChartPanel>

          {/* 4. Bank Ledger (2.5D layered area chart in perspective) */}
          <ChartPanel
            title="Bank Ledger"
            subtitle="Treasury ledger by envelope (aggregate, cash-only)"
            className="ov-ledger-panel"
            extraHeader={
              <div className="ov-ledger-head-controls">
                <span className={`ov-bal-chip${ledgerBalanced ? "" : " is-warn"}`} title={ledgerBalanceText}>
                  {ledgerBalanceText}
                </span>
                <div className="ov-seg-ctrl" role="group" aria-label="Ledger side">
                  <button
                    type="button"
                    className={`ov-seg-btn${ledgerSide === "debits" ? " is-active" : ""}`}
                    aria-pressed={ledgerSide === "debits"}
                    onClick={() => setLedgerSide("debits")}
                  >
                    Debits
                  </button>
                  <button
                    type="button"
                    className={`ov-seg-btn${ledgerSide === "credits" ? " is-active" : ""}`}
                    aria-pressed={ledgerSide === "credits"}
                    onClick={() => setLedgerSide("credits")}
                  >
                    Credits
                  </button>
                </div>
              </div>
            }
            onExpand={(e) => openPanel("ledger", e)}
          >
            <BridgeLedgerLayersCard
              ledgerData={ledgerData}
              side={ledgerSide}
              loading={loading}
            />
          </ChartPanel>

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
                    <span className="ov-pill-dot" style={{ backgroundColor: payHues.sparDetails.chip }} />
                    <span>Active SPAR</span>
                    <strong>{fmtCell(spar.active_mappings)}</strong>
                  </span>
                  <span className="ov-pill">
                    <span className="ov-pill-dot" style={{ backgroundColor: payHues.sparDetails.coverage }} />
                    <span>Mapped</span>
                    <strong>{fmtCell(spar.mapped_beneficiaries)} / {fmtCell(spar.entitled_beneficiaries)}</strong>
                  </span>
                  <span className="ov-pill">
                    <span className="ov-pill-dot" style={{ backgroundColor: payHues.sparDetails.resolution }} />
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
