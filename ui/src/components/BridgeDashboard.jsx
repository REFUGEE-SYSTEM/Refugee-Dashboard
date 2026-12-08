import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DASHBOARD_CONFIGS } from "../config/dashboards.js";
import { formatCodeLabel } from "../config/labels.js";
import { AXIS_TEXT, GRID_LINE, PANEL_HUES, PRIMARY_INK, SEMANTIC_COLORS } from "../config/paletteTokens.js";
import { buildQuery, fetchJson, fmtCell, formatDateIST, formatDateTimeBucketIST, formatTimeIST, isSmallGroup } from "../utils/formatters.js";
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
  const initialMode = useMemo(() => {
    if (typeof window !== "undefined") {
      const m = new URLSearchParams(window.location.search).get("mode");
      if (m === "inkind") return "inkind";
    }
    return "cash";
  }, []);
  const [mode, setMode] = useState(initialMode);
  const [filtersMeta, setFiltersMeta] = useState(null);
  const [inkindFiltersMeta, setInkindFiltersMeta] = useState(null);
  const [filters, setFilters] = useState({});
  const [refreshTick, setRefreshTick] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [data, setData] = useState({});
  const [inkindData, setInkindData] = useState(null);
  const [asOf, setAsOf] = useState(() => formatTimeIST(new Date()));
  const [expandedPanel, setExpandedPanel] = useState(null);
  const lastExpandBtnRef = useRef(null);

  useEffect(() => {
    fetchJson("/api/bridge/filters")
      .then(setFiltersMeta)
      .catch((e) => setError(e.message));
    fetchJson("/api/bridge/inkind/filters")
      .then(setInkindFiltersMeta)
      .catch(() => {});
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    const qs = buildQuery(filters);

    if (mode === "inkind") {
      fetchJson(`/api/bridge/inkind/overview${qs}`)
        .then((res) => {
          if (!cancelled) {
            setInkindData(res);
            setAsOf(formatTimeIST(new Date()));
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
    }

    const endpoints = {
      kpis: `/api/bridge/kpis${qs}`,
      paymentStage: `/api/bridge/charts/payment-stage${qs}`,
      daily: `/api/bridge/charts/daily-disbursed${qs}`,
      progCycle: `/api/bridge/charts/programme-cycle${qs}`,
      ledger: `/api/bridge/charts/ledger-layers${qs}`,
      byRegion: `/api/bridge/charts/by-region${qs}`,
      spar: `/api/bridge/charts/spar-details${qs}`,
      cyclesSummary: `/api/bridge/charts/cycles-summary${qs}`,
    };

    Promise.all(
      Object.entries(endpoints).map(([k, url]) => fetchJson(url).then((res) => [k, res]))
    )
      .then((entries) => {
        if (!cancelled) {
          setData(Object.fromEntries(entries));
          setAsOf(formatTimeIST(new Date()));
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
  }, [filters, refreshTick, mode]);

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
  const cyclesSummary = data.cyclesSummary || {};
  const cycleRows = cyclesSummary.cycles || [];
  const attentionItems = cyclesSummary.attention_items || [];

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

  // 1. Cash funnel (On the list -> Entitled -> With a bank account -> Payment sent -> Paid and confirmed)
  const onListTot = Number(k.on_list?.value ?? 0);
  const payHues = PANEL_HUES.payments;

  const funnelSteps = useMemo(() => {
    const baseMax = Math.max(1, onListTot);
    const items = [
      { key: "on_list", label: "On the list", value: onListTot, color: "#94A3B8" },
      { key: "entitled", label: "Entitled", value: entitledTot, color: "#6366F1" },
      { key: "with_account", label: "With a bank account", value: withAcctTot, color: "#0284C7" },
      { key: "sent", label: "Payment sent", value: Number(k.payments_sent?.value ?? 0), color: "#0EA5E9" },
      { key: "paid", label: "Paid and confirmed", value: paidConfirmedTot, color: payHues.paymentStatus.reconciled },
    ];
    return items.map((it) => ({
      ...it,
      pctOfMax: Math.round((100 * it.value) / baseMax),
    }));
  }, [onListTot, entitledTot, withAcctTot, k.payments_sent, paidConfirmedTot, payHues]);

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

  const funnelOption = useMemo(
    () => ({
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        formatter: (params) => {
          const p = params?.[0];
          const it = funnelSteps[p?.dataIndex ?? 0];
          return it ? `<b>${it.label}</b>: <b>${it.value.toLocaleString()}</b>` : "";
        },
      },
      grid: { left: 132, right: 44, top: 8, bottom: 16 },
      xAxis: { type: "value", max: Math.max(1, onListTot), show: false },
      yAxis: {
        type: "category",
        inverse: true,
        data: funnelSteps.map((s) => s.label),
        axisLine: { show: false },
        axisTick: { show: false },
      },
      series: [
        {
          type: "bar",
          barWidth: 16,
          data: funnelSteps.map((s) => ({ value: s.value, itemStyle: { color: s.color, borderRadius: [0, 6, 6, 0] } })),
          label: { show: true, position: "right", fontWeight: 700 },
        },
      ],
    }),
    [funnelSteps, onListTot]
  );

  // 2. Paid per day (UGX) — smooth gradient area wave (Cobalt Blue family)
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
          return `<b>${formatDateIST(it.day, true)}</b><br/>Paid amount: <b>${fmtUgx(it.total_amount)} UGX</b><br/>Paid people: <b>${fmtCell(it.disbursement_count)}</b>`;
        },
      },
      grid: { left: 54, right: 32, top: 44, bottom: 26 },
      xAxis: {
        type: "category",
        boundaryGap: false,
        data: dailyItems.map((d) => formatDateIST(d.day, false)),
        axisLine: { lineStyle: { color: GRID_LINE } },
        axisLabel: { fontSize: 10, color: AXIS_TEXT },
      },
      yAxis: {
        type: "value",
        splitNumber: 3,
        max: (v) => Math.ceil((v.max || 1000) * 1.25),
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
              symbolSize: [58, 40],
              label: { fontSize: 9.5, color: "#ffffff", formatter: (p) => fmtUgx(p.value) },
              itemStyle: { color: payHues.dailyDisbursed.primary },
              data: [{ name: "Peak", coord: [formatDateIST(dailyPeak.day, false), dailyPeak.total_amount], value: dailyPeak.total_amount }],
            }
            : undefined,
          data: dailyItems.map((d) => d.total_amount || 0),
        },
      ],
    }),
    [dailyItems, dailyPeak, payHues]
  );

  // 3. Amount by programme & cycle — simple bar per cycle (no truncated names)
  const cycleBarItems = useMemo(
    () =>
      [...progCycleItems].sort((a, b) =>
        String(a.cycle_name || "").localeCompare(String(b.cycle_name || ""), undefined, { numeric: true })
      ),
    [progCycleItems]
  );

  const cycleBarOption = useMemo(() => {
    const maxAmt = Math.max(1, ...cycleBarItems.map((c) => Number(c.amount_ugx || 0)));
    const shades = payHues.programmeCycle.shades;
    return {
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        formatter: (params) => {
          const idx = params?.[0]?.dataIndex ?? 0;
          const it = cycleBarItems[idx];
          if (!it) return "";
          return `<b>${it.programme}</b><br/>${it.cycle_name}<br/>Declared amount: <b>${fmtUgx(it.amount_ugx)} UGX</b><br/>People on the list: <b>${fmtCell(it.declared)}</b>`;
        },
      },
      grid: { left: 120, right: 64, top: 10, bottom: 20 },
      xAxis: {
        type: "value",
        max: Math.ceil(maxAmt * 1.15),
        splitLine: { lineStyle: { color: GRID_LINE } },
        axisLabel: { fontSize: 10, color: AXIS_TEXT, formatter: (v) => (v >= 1000 ? `${Math.round(v / 1000)}k` : `${v}`) },
      },
      yAxis: {
        type: "category",
        inverse: true,
        data: cycleBarItems.map((c) => c.cycle_name || "Cycle"),
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { fontSize: 10.5, color: PRIMARY_INK },
      },
      series: [
        {
          type: "bar",
          barWidth: 16,
          itemStyle: { borderRadius: [0, 6, 6, 0] },
          label: {
            show: true,
            position: "right",
            fontSize: 10,
            fontWeight: 700,
            color: PRIMARY_INK,
            formatter: (p) => `${fmtUgx(p.value)} UGX`,
          },
          data: cycleBarItems.map((c, idx) => ({
            value: Number(c.amount_ugx || 0),
            itemStyle: { color: shades[idx % shades.length] },
          })),
        },
      ],
    };
  }, [cycleBarItems, payHues]);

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
        center: ["50%", "66%"],
        radius: "86%",
        pointer: { show: false },
        progress: { show: true, width: 10, roundCap: true, itemStyle: { color } },
        axisLine: { lineStyle: { width: 10, color: [[1, GRID_LINE]] } },
        splitLine: { show: false },
        axisTick: { show: false },
        axisLabel: { show: false },
        title: { fontSize: 10, color: AXIS_TEXT, offsetCenter: [0, "28%"] },
        detail: {
          valueAnimation: false,
          offsetCenter: [0, "-10%"],
          fontSize: 13,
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
        title: "Cash payment funnel",
        subtitle: `On the list (${onListTot}) to Paid and confirmed (${paidConfirmedTot})`,
        option: funnelOption,
        columns: ["Stage", "People", "Amount (UGX)"],
        rows: [
          ...funnelSteps.map((fStep) => [fStep.label, fStep.value, "—"]),
          ...paymentStatusRows.map((s) => [s.label, s.value, fmtUgx(s.amount)]),
        ],
      },
      daily: {
        title: "Paid per day (UGX)",
        option: dailyOption,
        columns: ["Date (IST)", "Paid people", "Paid amount (UGX)"],
        rows: dailyItems.map((d) => [formatDateIST(d.day, true), fmtCell(d.disbursement_count), fmtUgx(d.total_amount)]),
      },
      progCycle: {
        title: "Amount by programme and cycle",
        subtitle: "Declared cash per cycle (UGX)",
        option: cycleBarOption,
        columns: ["Programme", "Cycle", "People on the list", "Declared amount (UGX)"],
        rows: cycleBarItems.map((r) => [r.programme, r.cycle_name, fmtCell(r.declared), fmtUgx(r.amount_ugx)]),
      },
      ledger: {
        title: "Bank Ledger (Debits vs Credits)",
        subtitle: "UGX · PBMS programme cycles (cash-only, test excluded)",
        renderChart: () => (
          <BridgeLedgerHumpsCard ledgerData={ledgerData} loading={loading} />
        ),
        columns: ["Time (IST)", "Debits (UGX)", "Credits (UGX)", "Debit payments", "Credit payments"],
        rows: [
          ...(ledgerData.time_steps || []).map((ts, tIdx) => [
            formatDateTimeBucketIST(ts, true),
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
          ...(spar.by_date || []).map((d) => ["Created on", formatDateIST(d.day, true), fmtCell(d)]),
          ["Bank accounts found", "Found", `${fmtCell(spar.resolved_disbursements)} of ${fmtCell(spar.total_disbursements)} entitled`],
          ["People with a SPAR link", "Active link", `${fmtCell(spar.mapped_beneficiaries)} of ${fmtCell(spar.entitled_beneficiaries)} entitled`],
          ["Entitled people without bank account", "Not paid (no account)", fmtCell(spar.unresolved_disbursements)],
        ],
      },
    };
    return map[expandedPanel] || null;
  }, [expandedPanel, onListTot, paidConfirmedTot, funnelOption, funnelSteps, paymentStatusRows, dailyOption, dailyItems, cycleBarOption, cycleBarItems, ledgerData, ledgerDebTot, ledgerCredTot, ledgerDebTx, ledgerCredTx, ledgerDiff, ledgerBalance, loading, regionOption, regionItems, sparCovOption, spar]);

  const ik = inkindData?.kpis || {};
  const ikFunnel = inkindData?.funnel || [];
  const ikWarehouses = inkindData?.by_warehouse || [];
  const ikAgencies = inkindData?.by_agency || [];
  const ikLocations = inkindData?.by_location || [];
  const ikCycles = inkindData?.cycles || [];
  const ikAttention = inkindData?.attention_items || [];

  const inkindKpiCards = useMemo(
    () => [
      {
        tone: "sand",
        label: "Kits declared",
        value: fmtCell(ik.kits_declared),
        sub: `${fmtCell(ik.entitled_people)} entitled people`,
        title: "Total entitled kits declared across in-kind cycles.",
      },
      {
        tone: "indigo",
        label: "Kits assigned to warehouse",
        value: fmtCell(ik.kits_assigned_warehouse),
        sub: "Ready for distribution",
        title: "Kits assigned to warehouses across locations.",
      },
      {
        tone: "sky",
        label: "Locations identified",
        value: fmtCell(ik.locations_identified),
        sub: "Camps or settlements",
        title: "Distinct settlements/locations matched.",
      },
      {
        tone: "emerald",
        label: "Warehouses used",
        value: fmtCell(ik.warehouses_used),
        sub: "Assigned storage sites",
        title: "Distinct warehouses assigned.",
      },
      {
        tone: "olive",
        label: "Agencies used",
        value: fmtCell(ik.agencies_used),
        sub: "Distribution partners",
        title: "Distinct distribution partner agencies assigned.",
      },
      {
        tone: "muted",
        label: "Deliveries confirmed",
        value: "Not available",
        sub: ik.deliveries_note || "Not available: no delivery confirmation feed yet",
        title: "No proof-of-delivery confirmation feed is connected yet.",
      },
      {
        tone: "amber",
        label: "Not assigned yet",
        value: fmtCell(ik.not_assigned_yet),
        sub: ik.not_assigned_reason || "All entitled kits assigned",
        title: "Entitled kits not yet assigned to a warehouse.",
      },
    ],
    [ik]
  );

  const makeInkindBarOption = useCallback((rows, color, unitWord = "kits") => {
    const maxK = Math.max(1, ...rows.map((r) => Number(r.kits || 0)));
    return {
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        formatter: (params) => {
          const it = rows[params?.[0]?.dataIndex ?? 0];
          if (!it) return "";
          return `<b>${it.label}</b><br/>Kits: <b>${it.kits}</b><br/>People: <b>${it.people}</b>`;
        },
      },
      grid: { left: 132, right: 92, top: 8, bottom: 16 },
      xAxis: { type: "value", max: Math.ceil(maxK * 1.15), show: false },
      yAxis: {
        type: "category",
        inverse: true,
        data: rows.map((r) => r.label),
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { fontSize: 10.5, color: PRIMARY_INK },
      },
      series: [
        {
          type: "bar",
          barWidth: 14,
          itemStyle: { color, borderRadius: [0, 6, 6, 0] },
          label: {
            show: true,
            position: "right",
            fontSize: 10,
            fontWeight: 700,
            color: PRIMARY_INK,
            formatter: (p) => {
              const it = rows[p.dataIndex];
              return it ? `${it.kits} ${unitWord} · ${it.people} people` : `${p.value}`;
            },
          },
          data: rows.map((r) => Number(r.kits || 0)),
        },
      ],
    };
  }, []);

  const ikWhOption = useMemo(() => makeInkindBarOption(ikWarehouses, "#0284C7"), [ikWarehouses, makeInkindBarOption]);
  const ikAgOption = useMemo(() => makeInkindBarOption(ikAgencies, "#7C3AED"), [ikAgencies, makeInkindBarOption]);
  const ikLocOption = useMemo(() => makeInkindBarOption(ikLocations.slice(0, 6), "#059669"), [ikLocations, makeInkindBarOption]);
  const ikCycleOption = useMemo(
    () =>
      makeInkindBarOption(
        ikCycles.map((c) => ({ label: c.cycle_name, kits: c.entitled?.value ?? 0, people: c.entitled?.value ?? 0 })),
        "#D97706"
      ),
    [ikCycles, makeInkindBarOption]
  );

  const config = DASHBOARD_CONFIGS.bridge;
  const activeMeta = mode === "inkind" ? (inkindFiltersMeta || {}) : (filtersMeta || {});

  return (
    <DashboardShell
      config={config}
      asOf={asOf}
      loading={loading}
      error={error}
      activeFilterCount={activeFilterCount}
      onClearFilters={() => setFilters(INITIAL_FILTERS)}
      onRefresh={() => setRefreshTick((n) => n + 1)}
      kpiCards={mode === "inkind" ? inkindKpiCards : kpiCards}
      expandedPanel={mode === "inkind" ? null : expandedModalConfig}
      onCloseExpanded={() => setExpandedPanel(null)}
      returnFocusRef={lastExpandBtnRef}
      panelsGridClass="ov-pay-grid"
      filterControls={(dispatchSide) => (
        <>
          <SidebarSelect id="br-prog" label="Programme" value={filters.programme || ""} options={activeMeta?.programmes || []} onChange={(v) => setFilter("programme", v)} onSelectOpen={() => dispatchSide({ type: "SELECT_OPEN" })} onSelectClose={() => dispatchSide({ type: "SELECT_CLOSE" })} />
          <SidebarSelect id="br-cyc" label="Cycle" value={filters.cycle_name || ""} options={activeMeta?.cycles || []} onChange={(v) => setFilter("cycle_name", v)} onSelectOpen={() => dispatchSide({ type: "SELECT_OPEN" })} onSelectClose={() => dispatchSide({ type: "SELECT_CLOSE" })} />
          <SidebarSelect id="br-code" label="Benefit" value={filters.benefit_code || ""} options={activeMeta?.benefit_codes || []} formatOption={formatCodeLabel} onChange={(v) => setFilter("benefit_code", v)} onSelectOpen={() => dispatchSide({ type: "SELECT_OPEN" })} onSelectClose={() => dispatchSide({ type: "SELECT_CLOSE" })} />
          <div className="ov-filter-field">
            <label htmlFor="br-from">From date (IST)</label>
            <input id="br-from" type="date" value={filters.date_from || ""} onChange={(e) => setFilter("date_from", e.target.value)} />
          </div>
          <div className="ov-filter-field">
            <label htmlFor="br-to">To date (IST)</label>
            <input id="br-to" type="date" value={filters.date_to || ""} onChange={(e) => setFilter("date_to", e.target.value)} />
          </div>
          {mode === "cash" && (
            <SidebarSelect id="br-stg" label="Payment status" value={filters.payment_stage || ""} options={filtersMeta?.payment_stages || []} onChange={(v) => setFilter("payment_stage", v)} onSelectOpen={() => dispatchSide({ type: "SELECT_OPEN" })} onSelectClose={() => dispatchSide({ type: "SELECT_CLOSE" })} />
          )}
        </>
      )}
      panelsContent={
        <>
          <div style={{ gridColumn: "1 / -1", display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "-4px" }}>
            <div className="ov-mode-switch" role="tablist" aria-label="Bridge view mode">
              <button
                type="button"
                role="tab"
                aria-selected={mode === "cash"}
                className={`ov-mode-btn ${mode === "cash" ? "is-active" : ""}`}
                onClick={() => { setMode("cash"); setFilters(INITIAL_FILTERS); }}
              >
                Cash
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === "inkind"}
                className={`ov-mode-btn ${mode === "inkind" ? "is-active" : ""}`}
                onClick={() => { setMode("inkind"); setFilters(INITIAL_FILTERS); }}
              >
                In-kind
              </button>
            </div>
            <span style={{ fontSize: "12px", color: "#475569" }}>
              {mode === "inkind" ? "In-kind kit distribution across warehouses and agencies" : "Cash payments and bank statement matching"}
            </span>
          </div>

          {mode === "inkind" ? (
            <>
              <ChartPanel title="In-kind funnel" subtitle="From entitled kits to delivery confirmation">
                {loading ? (
                  <div className="empty-state" role="status">Loading…</div>
                ) : (
                  <div className="ov-funnel-list">
                    {ikFunnel.map((step) => {
                      const base = Math.max(1, Number(ik.kits_declared?.value ?? 1));
                      const pct = step.value === null ? 0 : Math.round((100 * Number(step.value || 0)) / base);
                      return (
                        <div className="ov-funnel-row" key={step.key}>
                          <span>{step.label}</span>
                          {step.value === null ? (
                            <span style={{ fontSize: "11px", color: "#64748b", gridColumn: "2 / 4" }}>{step.note}</span>
                          ) : (
                            <>
                              <div className="ov-funnel-track">
                                <div className="ov-funnel-fill" style={{ width: `${pct}%`, backgroundColor: "#059669" }} />
                              </div>
                              <strong style={{ textAlign: "right" }}>{step.value}</strong>
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </ChartPanel>

              <EChartCard title="Kits by warehouse" loading={loading} isEmpty={!ikWarehouses.length} option={ikWhOption} headerExtra={<span className="ov-card-subtitle">Kits and people</span>} />
              <EChartCard title="Kits by agency" loading={loading} isEmpty={!ikAgencies.length} option={ikAgOption} headerExtra={<span className="ov-card-subtitle">Kits and people</span>} />
              <EChartCard title="Kits by location" loading={loading} isEmpty={!ikLocations.length} option={ikLocOption} headerExtra={<span className="ov-card-subtitle">Entitled kits and people by settlement</span>} />
              <EChartCard title="Kits per cycle" loading={loading} isEmpty={!ikCycles.length} option={ikCycleOption} />

              <ChartPanel title="Partner messages" subtitle="Warehouse, agency, and beneficiary notifications">
                <div className="ov-attention-ok" style={{ background: "#f1f5f9", borderColor: "#cbd5e1", color: "#334155" }}>
                  {ik.partner_messages_note || "Switched off in this demo"}
                </div>
                <div style={{ marginTop: "10px", fontSize: "12px", color: "#475569" }}>
                  Deliveries confirmed: {ik.deliveries_note || "Not available: no delivery confirmation feed yet"}
                </div>
              </ChartPanel>

              <div className="ov-bridge-bottom-grid" style={{ gridColumn: "1 / -1" }}>
                <ChartPanel title="Needs attention" subtitle="In-kind issues to follow up on">
                  {loading ? (
                    <div className="empty-state" role="status">Loading…</div>
                  ) : !ikAttention.length ? (
                    <div className="ov-attention-ok">Nothing needs attention</div>
                  ) : (
                    <div className="ov-attention-list">
                      {ikAttention.map((it, idx) => (
                        <div className="ov-attention-item" key={idx}>
                          <span>•</span>
                          <span>{it.text}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </ChartPanel>

                <ChartPanel title="In-kind cycle status" subtitle="One row per cycle (times in IST)">
                  {loading ? (
                    <div className="empty-state" role="status">Loading…</div>
                  ) : !ikCycles.length ? (
                    <div className="empty-state">No in-kind cycles match filters.</div>
                  ) : (
                    <div style={{ overflowX: "auto" }}>
                      <table className="ov-cycle-table">
                        <thead>
                          <tr>
                            <th>Cycle</th>
                            <th>Entitled</th>
                            <th>Assigned</th>
                            <th>Delivered</th>
                            <th>Last update (IST)</th>
                            <th>Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {ikCycles.map((c, idx) => (
                            <tr key={`${c.programme}-${c.cycle_name}-${idx}`}>
                              <td>{c.cycle_name}</td>
                              <td>{fmtCell(c.entitled)}</td>
                              <td>{fmtCell(c.assigned)}</td>
                              <td>{c.delivered}</td>
                              <td>{c.last_update_ist}</td>
                              <td>{c.status}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </ChartPanel>
              </div>
            </>
          ) : (
            <>
          {/* 1. Cash payment funnel + status breakdown */}
          <ChartPanel
            title="Cash payment funnel"
            subtitle={`On the list: ${onListTot} · Entitled: ${entitledTot}`}
            onExpand={(e) => openPanel("stage", e)}
          >
            {loading ? (
              <div className="empty-state" role="status">Loading…</div>
            ) : !onListTot ? (
              <div className="empty-state">No records match filters.</div>
            ) : (
              <div>
                <div className="ov-funnel-list">
                  {funnelSteps.map((step) => (
                    <div className="ov-funnel-row" key={step.key}>
                      <span>{step.label}</span>
                      <div className="ov-funnel-track">
                        <div className="ov-funnel-fill" style={{ width: `${step.pctOfMax}%`, backgroundColor: step.color }} />
                      </div>
                      <strong style={{ textAlign: "right" }}>{step.value.toLocaleString()}</strong>
                    </div>
                  ))}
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

          {/* 2. Paid per day (UGX) */}
          <EChartCard
            title="Paid per day (UGX)"
            loading={loading}
            isEmpty={!dailyItems.length}
            option={dailyOption}
            headerAction={<ExpandBtn title="Paid per day (UGX)" onClick={(e) => openPanel("daily", e)} />}
          />

          {/* 3. Amount by programme and cycle (simple bar per cycle) */}
          <EChartCard
            title="Amount by programme and cycle"
            loading={loading}
            isEmpty={!cycleBarItems.length}
            option={cycleBarOption}
            headerExtra={<span className="ov-card-subtitle" style={{ marginRight: "6px" }}>{cycleBarItems[0]?.programme || "Cash cycles"}</span>}
            headerAction={<ExpandBtn title="Amount by programme and cycle" onClick={(e) => openPanel("progCycle", e)} />}
          />

          {/* 4. Bank Ledger (Debits vs Credits dual overlapping humps) */}
          <ChartPanel
            title="Bank Ledger (Debits vs Credits)"
            subtitle={ledgerAgreementNote}
            onExpand={(e) => openPanel("ledger", e)}
          >
            <BridgeLedgerHumpsCard ledgerData={ledgerData} loading={loading} />
          </ChartPanel>

          {/* 5. Paid people by region & settlement */}
          <EChartCard
            title="Paid people by region & settlement"
            loading={loading}
            isEmpty={!topSettlements.length}
            option={regionOption}
            headerExtra={<span className="ov-card-subtitle" style={{ marginRight: "6px" }}>Paid vs unpaid</span>}
            headerAction={<ExpandBtn title="Paid people by region & settlement" onClick={(e) => openPanel("byRegion", e)} />}
          />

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

          {/* 7 & 8. Needs attention + Cycle summary table (full-width bottom row) */}
          <div className="ov-bridge-bottom-grid" style={{ gridColumn: "1 / -1" }}>
            <ChartPanel title="Needs attention" subtitle="Issues to follow up on">
              {loading ? (
                <div className="empty-state" role="status">Loading…</div>
              ) : !attentionItems.length ? (
                <div className="ov-attention-ok">Nothing needs attention</div>
              ) : (
                <div className="ov-attention-list">
                  {attentionItems.map((it, idx) => (
                    <div className="ov-attention-item" key={idx}>
                      <span>•</span>
                      <span>{it.text}</span>
                    </div>
                  ))}
                </div>
              )}
            </ChartPanel>

            <ChartPanel title="Cycle summary" subtitle="One row per cycle">
              {loading ? (
                <div className="empty-state" role="status">Loading…</div>
              ) : !cycleRows.length ? (
                <div className="empty-state">No cycles match filters.</div>
              ) : (
                <div style={{ overflowX: "auto" }}>
                  <table className="ov-cycle-table">
                    <thead>
                      <tr>
                        <th>Cycle</th>
                        <th>On the list</th>
                        <th>Entitled</th>
                        <th>Paid</th>
                        <th>Not paid</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {cycleRows.map((c, idx) => (
                        <tr key={`${c.programme}-${c.cycle_name}-${idx}`}>
                          <td>{c.cycle_name}</td>
                          <td>{fmtCell(c.on_list)}</td>
                          <td>{fmtCell(c.entitled)}</td>
                          <td>{fmtCell(c.paid)}</td>
                          <td>{fmtCell(c.not_paid)}</td>
                          <td>{c.status}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </ChartPanel>
          </div>
            </>
          )}
        </>
      }
    />
  );
}
