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
import BridgeLedgerHumpsCard from "./BridgeLedgerHumpsCard.jsx";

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
  const regionItems = data.byRegion?.items || [];
  const spar = data.spar || {};

  const revRate = Number(k.reversal_or_failure_rate?.value ?? 0);
  const entitledTot = Number(k.entitled?.value ?? 0);
  const withAcctTot = Number(k.with_account?.value ?? 0);
  const paidConfirmedTot = Number(k.paid_confirmed?.value ?? 0);
  const totalPaidUgx = Number(k.total_paid_ugx?.value ?? 0);
  const paidSharePct = entitledTot > 0 ? Math.round((1000 * paidConfirmedTot) / entitledTot) / 10 : 0;

  const kpiCards = useMemo(
    () => [
      {
        tone: "sand",
        label: "People on the list",
        value: fmtCell(k.on_list),
        sub: "All people in cash cycles",
        title: "All people included on PBMS cash disbursement lists (test cycles excluded).",
        infoTooltip:
          "Counts everyone on the cycle list, including people with 0 UGX or no registered bank account.",
        small: isSmallGroup(k.on_list),
      },
      {
        tone: "indigo",
        label: "Entitled people",
        value: fmtCell(k.entitled),
        sub: "Amount above 0 UGX",
        title: "People with an entitlement amount above 0 UGX.",
        small: isSmallGroup(k.entitled),
      },
      {
        tone: "sky",
        label: "Payments sent",
        value: fmtCell(k.payments_sent),
        sub: "Dispatched to bank",
        title: "Entitled people with a registered bank account whose payment was sent to the bank.",
        small: isSmallGroup(k.payments_sent),
      },
      {
        tone: "emerald",
        label: "Paid and confirmed by bank",
        value: fmtCell(k.paid_confirmed),
        sub: `With account: ${paidConfirmedTot} of ${withAcctTot} · Entitled: ${paidConfirmedTot} of ${entitledTot}`,
        ringPct: paidSharePct,
        ringColor: SEMANTIC_COLORS.reconciled,
        title: `People with an account: paid ${paidConfirmedTot} of ${withAcctTot}. Entitled people paid: ${paidConfirmedTot} of ${entitledTot} (the rest have no registered bank account).`,
        infoTooltip: `People with an account: paid ${paidConfirmedTot} of ${withAcctTot}. Entitled people paid: ${paidConfirmedTot} of ${entitledTot} (the rest have no registered bank account).`,
        small: isSmallGroup(k.paid_confirmed),
      },
      {
        tone: "olive",
        label: "Total paid (UGX)",
        value: fmtUgx(totalPaidUgx),
        sub: "Confirmed on statement",
        title: "Total UGX paid and confirmed on the bank statement.",
      },
      {
        tone: "amber",
        label: "Not paid",
        value: fmtCell(k.not_paid),
        sub: `${fmtCell(k.no_account)} no registered bank account`,
        title: "Entitled people who have not been paid.",
        small: isSmallGroup(k.not_paid),
      },
      {
        tone: "rose",
        label: "Reversed or failed rate",
        value: `${revRate}%`,
        sub: "Of entitled people",
        ringPct: revRate,
        ringColor: SEMANTIC_COLORS.reversed,
        title: "Percentage of entitled people whose payment was reversed or cancelled.",
      },
    ],
    [k, paidSharePct, totalPaidUgx, revRate]
  );

  // 1. Payment status (concentric radial rings — mutually exclusive summing to Entitled people)
  const payHues = PANEL_HUES.payments;

  const paymentStatusRows = useMemo(() => {
    const colorMap = {
      paid_confirmed: payHues.paymentStatus.reconciled,
      sent_waiting: payHues.paymentStatus.sentToBank,
      ready_to_send: payHues.paymentStatus.pending,
      no_account: "#D97706",
      reversed_or_failed: payHues.paymentStatus.reversed,
    };
    return stageItems.map((s) => ({
      key: s.key || s.label,
      label: s.label,
      value: Number(s.value ?? 0),
      amount: Number(s.total_amount ?? 0),
      color: colorMap[s.key] || payHues.paymentStatus.pending,
    }));
  }, [stageItems, payHues]);

  const radialMax = Math.max(1, entitledTot, ...paymentStatusRows.map((r) => r.value));

  const stageRadialOption = useMemo(
    () => ({
      color: paymentStatusRows.map((r) => r.color),
      tooltip: {
        trigger: "item",
        formatter: (p) => `<b>${p.name}</b>: <b>${p.value}</b> of ${entitledTot} entitled`,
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
    [entitledTot, paymentStatusRows, radialMax]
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

  // 4. Bank Ledger (dual overlapping humps chart rendered via BridgeLedgerHumpsCard)
  const ledgerTotals = ledgerData.totals || {};
  const ledgerBalance = ledgerData.balance || {};
  const ledgerDebTot = Number(ledgerTotals.debit_ugx ?? 0);
  const ledgerCredTot = Number(ledgerTotals.credit_ugx ?? 0);
  const ledgerDebTx = ledgerTotals.debit_tx;
  const ledgerCredTx = ledgerTotals.credit_tx;
  const ledgerDiff = Number(ledgerBalance.diff_ugx ?? 0);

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
          return `<b>${formatCodeLabel(it.settlement)}</b> (${formatCodeLabel(it.region)})<br/>Paid people: <b>${fmtCell(it)}</b><br/>Not paid (entitled): <b>${fmtCell(it.unpaid)}</b><br/>Paid amount: <b>${fmtUgx(it.amount_ugx)} UGX</b>`;
        },
      },
      grid: { left: 98, right: 86, top: 8, bottom: 8 },
      xAxis: { type: "value", max: Math.ceil(maxC * 1.15), show: false },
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
          label: {
            show: true,
            position: "right",
            distance: 6,
            fontSize: 10,
            fontWeight: 700,
            color: PRIMARY_INK,
            formatter: (p) => {
              const it = topSettlements[p.dataIndex];
              if (!it) return `${p.value}`;
              return `${fmtCell(it)} paid · ${fmtCell(it.unpaid)} unpaid`;
            },
          },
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
    () =>
      makeSemiGauge(
        "People with a SPAR link",
        mapCovPct,
        payHues.sparDetails.coverage,
        `${fmtCell(spar.mapped_beneficiaries)} of ${fmtCell(spar.entitled_beneficiaries)} entitled`
      ),
    [mapCovPct, payHues, spar]
  );
  const sparResOption = useMemo(
    () =>
      makeSemiGauge(
        "Bank accounts found",
        resSucPct,
        payHues.sparDetails.resolution,
        `${fmtCell(spar.resolved_disbursements)} of ${fmtCell(spar.total_disbursements)} entitled`
      ),
    [resSucPct, payHues, spar]
  );

  const ledgerAgreementNote = useMemo(() => {
    const diff = Math.abs(ledgerDebTot - totalPaidUgx);
    if (diff < 1) {
      return `Matches Total paid (${fmtUgx(totalPaidUgx)} UGX across ${fmtCell(ledgerDebTx)} payments)`;
    }
    return `Differs from Total paid by ${fmtUgx(diff)} UGX due to timing or unconfirmed bank logs`;
  }, [ledgerDebTot, totalPaidUgx, ledgerDebTx]);

  const expandedModalConfig = useMemo(() => {
    if (!expandedPanel) return null;
    const map = {
      stage: {
        title: "Payment status",
        subtitle: `Entitled people breakdown (total = ${entitledTot})`,
        option: stageRadialOption,
        columns: ["Payment Status", "People", "Amount (UGX)"],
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
        title: "Bank Ledger (Debits vs Credits)",
        subtitle: "UGX · PBMS programme cycles (cash-only, test excluded)",
        renderChart: () => (
          <BridgeLedgerHumpsCard ledgerData={ledgerData} loading={loading} />
        ),
        columns: ["Time Bucket", "Debits (UGX)", "Credits (UGX)", "Debit Tx", "Credit Tx"],
        rows: [
          ...(ledgerData.time_steps || []).map((ts, tIdx) => [
            ts,
            fmtUgx((ledgerData.debits || [])[tIdx] || 0),
            fmtUgx((ledgerData.credits || [])[tIdx] || 0),
            fmtCell((ledgerData.debit_counts || [])[tIdx] || 0),
            fmtCell((ledgerData.credit_counts || [])[tIdx] || 0),
          ]),
          [
            "Total",
            fmtUgx(ledgerDebTot),
            fmtUgx(ledgerCredTot),
            fmtCell(ledgerDebTx),
            fmtCell(ledgerCredTx),
          ],
          [
            "Difference",
            fmtUgx(ledgerDiff),
            ledgerBalance.balanced !== false ? "Balanced" : "Unbalanced",
            "—",
            "—",
          ],
        ],
      },
      byRegion: {
        title: "Paid people by region & settlement",
        option: regionOption,
        columns: ["Region", "Settlement", "Paid people", "Not paid (entitled)", "Paid amount (UGX)"],
        rows: regionItems.map((r) => [formatCodeLabel(r.region), formatCodeLabel(r.settlement), fmtCell(r), fmtCell(r.unpaid), fmtUgx(r.amount_ugx)]),
      },
      spar: {
        title: "SPAR mapped details",
        subtitle: "Entitled people only (no account IDs or addresses)",
        option: sparCovOption,
        columns: ["Address Type", "Status / Date", "Count"],
        rows: [
          ...(spar.by_type_status || []).map((r) => [r.address_type, r.status, fmtCell(r)]),
          ...(spar.by_date || []).map((d) => ["Created on", d.day, fmtCell(d)]),
          ["Bank accounts found", "Found", `${fmtCell(spar.resolved_disbursements)} of ${fmtCell(spar.total_disbursements)} entitled`],
          ["People with a SPAR link", "Active link", `${fmtCell(spar.mapped_beneficiaries)} of ${fmtCell(spar.entitled_beneficiaries)} entitled`],
          ["Entitled people without bank account", "Not paid (no account)", fmtCell(spar.unresolved_disbursements)],
        ],
      },
    };
    return map[expandedPanel] || null;
  }, [expandedPanel, entitledTot, stageRadialOption, paymentStatusRows, dailyOption, dailyItems, sunburstOption, progCycleItems, ledgerData, ledgerDebTot, ledgerCredTot, ledgerDebTx, ledgerCredTx, ledgerDiff, ledgerBalance, loading, regionOption, regionItems, sparCovOption, spar, resSucPct]);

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
            subtitle={`Entitled people: ${entitledTot} (${fmtCell(k.payments_sent)} sent)`}
            onExpand={(e) => openPanel("stage", e)}
          >
            {loading ? (
              <div className="empty-state" role="status">Loading…</div>
            ) : !entitledTot ? (
              <div className="empty-state">No entitled people match filters.</div>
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

          {/* 4. Bank Ledger (Debits vs Credits dual overlapping humps) */}
          <ChartPanel
            title="Bank Ledger (Debits vs Credits)"
            subtitle={ledgerAgreementNote}
            onExpand={(e) => openPanel("ledger", e)}
          >
            <BridgeLedgerHumpsCard ledgerData={ledgerData} loading={loading} />
          </ChartPanel>

          {/* 5. Paid people by region & settlement (pill progress bars with value knobs) */}
          <ChartPanel
            title="Paid people by region & settlement"
            subtitle="Counts paid people; unpaid entitled shown alongside"
            onExpand={(e) => openPanel("byRegion", e)}
          >
            {loading ? (
              <div className="empty-state" role="status">Loading…</div>
            ) : !topSettlements.length ? (
              <div className="empty-state">No region data matches filters.</div>
            ) : (
              <div style={{ width: "100%", height: "100%", minHeight: "215px" }}>
                <EChartCard title="" loading={false} isEmpty={false} option={regionOption} />
              </div>
            )}
          </ChartPanel>

          {/* 6. SPAR mapped details (two semi-circle arc gauges + count chips) */}
          <ChartPanel
            title="SPAR mapped details"
            subtitle="Entitled people with an active SPAR link and resolved bank account"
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
                  <span className="ov-pill" title="Total active ID-to-account links stored in SPAR across all programmes.">
                    <span className="ov-pill-dot" style={{ backgroundColor: payHues.sparDetails.chip }} />
                    <span>Active SPAR</span>
                    <strong>{fmtCell(spar.active_mappings)}</strong>
                  </span>
                  <span className="ov-pill" title="Entitled people in these cycles who currently have an active link in SPAR.">
                    <span className="ov-pill-dot" style={{ backgroundColor: payHues.sparDetails.coverage }} />
                    <span>People with a SPAR link</span>
                    <strong>{fmtCell(spar.mapped_beneficiaries)} of {fmtCell(spar.entitled_beneficiaries)} entitled</strong>
                  </span>
                  <span className="ov-pill" title="Entitled people whose bank account was found for payment.">
                    <span className="ov-pill-dot" style={{ backgroundColor: payHues.sparDetails.resolution }} />
                    <span>Bank accounts found</span>
                    <strong>{fmtCell(spar.resolved_disbursements)} of {fmtCell(spar.total_disbursements)} entitled</strong>
                  </span>
                </div>
                <div className="ov-spar-notes" style={{ fontSize: "11px", color: "#475569", marginTop: "6px", lineHeight: 1.4 }}>
                  <div>People with an account: paid {paidConfirmedTot} of {withAcctTot}. Entitled people paid: {paidConfirmedTot} of {entitledTot} (the rest have no registered bank account).</div>
                  <div>Active SPAR: Total active ID-to-account links stored in SPAR.</div>
                  <div>Bank accounts found: {fmtCell(spar.resolved_disbursements)} of {fmtCell(spar.total_disbursements)} entitled.</div>
                </div>
              </div>
            )}
          </ChartPanel>
        </>
      }
    />
  );
}
