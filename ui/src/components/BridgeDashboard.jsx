import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DASHBOARD_CONFIGS } from "../config/dashboards.js";
import { formatCodeLabel } from "../config/labels.js";
import { AXIS_TEXT, GRID_LINE, PANEL_HUES, PRIMARY_INK, SEMANTIC_COLORS } from "../config/paletteTokens.js";
import { buildQuery, fetchJson, fmtCell, formatDateIST, formatTimeIST, isSmallGroup } from "../utils/formatters.js";
import ChartPanel from "./shared/ChartPanel.jsx";
import DashboardShell from "./shared/DashboardShell.jsx";
import EChartCard from "./EChartCard.jsx";
import ExpandBtn from "./shared/ExpandBtn.jsx";
import { SidebarSelect } from "./shared/DashboardSidebar.jsx";

const INITIAL_FILTERS = {};
const VIEW_MODE_STORAGE_KEY = "bridge_dashboard_view_mode";

function fmtUgx(val) {
  return Number(val || 0).toLocaleString();
}

function loadSavedMode() {
  if (typeof window !== "undefined") {
    const paramMode = new URLSearchParams(window.location.search).get("mode");
    if (paramMode === "cash" || paramMode === "inkind") return paramMode;
    try {
      const saved = window.sessionStorage.getItem(VIEW_MODE_STORAGE_KEY);
      if (saved === "cash" || saved === "inkind") return saved;
    } catch {
      // Ignore storage errors
    }
  }
  return "cash";
}

function saveMode(mode) {
  if (typeof window !== "undefined") {
    try {
      window.sessionStorage.setItem(VIEW_MODE_STORAGE_KEY, mode);
    } catch {
      // Ignore storage errors
    }
  }
}

export default function BridgeDashboard() {
  const [mode, setMode] = useState(loadSavedMode);
  const [filtersMeta, setFiltersMeta] = useState(null);
  const [inkindFiltersMeta, setInkindFiltersMeta] = useState(null);
  const [filters, setFilters] = useState(INITIAL_FILTERS);
  const [refreshTick, setRefreshTick] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [data, setData] = useState({});
  const [inkindData, setInkindData] = useState(null);
  const [asOf, setAsOf] = useState(() => formatTimeIST(new Date()));
  const [expandedPanel, setExpandedPanel] = useState(null);
  const [attentionOpen, setAttentionOpen] = useState(false);
  const lastExpandBtnRef = useRef(null);

  const switchMode = useCallback((nextMode) => {
    setMode(nextMode);
    saveMode(nextMode);
    setFilters(INITIAL_FILTERS);
    setAttentionOpen(false);
    setExpandedPanel(null);
  }, []);

  useEffect(() => {
    saveMode(mode);
  }, [mode]);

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

  // ---------------- CASH DATA & CHARTS ----------------
  const k = data.kpis || {};
  const stageItems = data.paymentStage?.items || [];
  const dailyItems = data.daily?.items || [];
  const ledgerData = data.ledger || {};
  const regionItems = data.byRegion?.items || [];
  const spar = data.spar || {};
  const cyclesSummary = data.cyclesSummary || {};
  const cycleRows = cyclesSummary.cycles || [];
  const cashAttention = cyclesSummary.attention_items || [];

  const revRate = Number(k.reversal_or_failure_rate?.value ?? 0);
  const onListTot = Number(k.on_list?.value ?? 0);
  const entitledTot = Number(k.entitled?.value ?? 0);
  const withAcctTot = Number(k.with_account?.value ?? 0);
  const sentTot = Number(k.payments_sent?.value ?? 0);
  const paidConfirmedTot = Number(k.paid_confirmed?.value ?? 0);
  const totalPaidUgx = Number(k.total_paid_ugx?.value ?? 0);
  const paidSharePct = entitledTot > 0 ? Math.round((1000 * paidConfirmedTot) / entitledTot) / 10 : 0;
  const payHues = PANEL_HUES.payments;

  const cashKpiCards = useMemo(
    () => [
      {
        tone: "sand",
        label: "People on the list",
        value: fmtCell(k.on_list),
        sub: "All on cash lists",
        infoTooltip: "Counts everyone on PBMS cash lists, including 0 UGX and no-account rows.",
        small: isSmallGroup(k.on_list),
      },
      {
        tone: "indigo",
        label: "Entitled people",
        value: fmtCell(k.entitled),
        sub: "Amount above 0 UGX",
        infoTooltip: "People with an entitlement above 0 UGX.",
        small: isSmallGroup(k.entitled),
      },
      {
        tone: "sky",
        label: "Payments sent",
        value: fmtCell(k.payments_sent),
        sub: "Dispatched to bank",
        infoTooltip: "Entitled people with a registered bank account whose payment was sent.",
        small: isSmallGroup(k.payments_sent),
      },
      {
        tone: "emerald",
        label: "Paid and confirmed by bank",
        value: fmtCell(k.paid_confirmed),
        sub: "Matched on statement",
        ringPct: paidSharePct,
        ringColor: SEMANTIC_COLORS.reconciled,
        infoTooltip: `People with an account: paid ${paidConfirmedTot} of ${withAcctTot}. Entitled people paid: ${paidConfirmedTot} of ${entitledTot} (the rest have no registered bank account).`,
        small: isSmallGroup(k.paid_confirmed),
      },
      {
        tone: "olive",
        label: "Total paid (UGX)",
        value: fmtUgx(totalPaidUgx),
        sub: "Confirmed on statement",
        infoTooltip: "Total UGX paid and matched on the bank statement.",
      },
      {
        tone: "amber",
        label: "Not paid",
        value: fmtCell(k.not_paid),
        sub: "No registered bank account",
        infoTooltip: `${fmtCell(k.no_account)} entitled people have no registered bank account.`,
        small: isSmallGroup(k.not_paid),
      },
      {
        tone: "rose",
        label: "Reversed or failed rate",
        value: `${revRate}%`,
        sub: "Of entitled people",
        ringPct: revRate,
        ringColor: SEMANTIC_COLORS.reversed,
        infoTooltip: "Share of entitled payments reversed or cancelled.",
      },
    ],
    [k, paidSharePct, paidConfirmedTot, withAcctTot, entitledTot, totalPaidUgx, revRate]
  );

  // 1a. Real ECharts Funnel
  const funnelSteps = useMemo(() => {
    const raw = [
      { name: "On the list", value: onListTot, prev: onListTot, color: "#94A3B8" },
      { name: "Entitled", value: entitledTot, prev: onListTot, color: "#6366F1" },
      { name: "With a bank account", value: withAcctTot, prev: entitledTot, color: "#0284C7" },
      { name: "Payment sent", value: sentTot, prev: withAcctTot, color: "#0EA5E9" },
      { name: "Paid and confirmed", value: paidConfirmedTot, prev: sentTot, color: payHues.paymentStatus.reconciled },
    ];
    return raw.map((s, idx) => ({
      ...s,
      stepPct: idx === 0 ? 100 : s.prev > 0 ? Math.round((1000 * s.value) / s.prev) / 10 : 0,
    }));
  }, [onListTot, entitledTot, withAcctTot, sentTot, paidConfirmedTot, payHues]);

  const cashFunnelOption = useMemo(
    () => ({
      tooltip: {
        trigger: "item",
        formatter: (p) => {
          const d = p.data || {};
          return `<b>${d.name}</b><br/>Count: <b>${fmtUgx(d.value)}</b><br/>Of previous step: <b>${d.stepPct}%</b>`;
        },
      },
      series: [
        {
          type: "funnel",
          left: "6%",
          right: "8%",
          top: 10,
          bottom: 10,
          minSize: "24%",
          maxSize: "96%",
          sort: "none",
          gap: 3,
          label: {
            show: true,
            position: "inside",
            color: "#ffffff",
            fontSize: 10.5,
            fontWeight: 700,
            formatter: (p) => {
              const d = p.data || {};
              return p.dataIndex === 0 ? `${d.name}: ${d.value}` : `${d.name}: ${d.value} (${d.stepPct}%)`;
            },
          },
          itemStyle: { borderColor: "#ffffff", borderWidth: 1.5 },
          data: funnelSteps.map((s) => ({
            name: s.name,
            value: s.value,
            stepPct: s.stepPct,
            itemStyle: { color: s.color },
          })),
        },
      ],
    }),
    [funnelSteps]
  );

  // 1b. Paid per day (columns + running-total line)
  const dailyWithRunning = useMemo(() => {
    let run = 0;
    return dailyItems.map((d) => {
      const amt = Number(d.total_amount || 0);
      run += amt;
      return { ...d, amt, running: run };
    });
  }, [dailyItems]);

  const dailyComboOption = useMemo(
    () => ({
      tooltip: {
        trigger: "axis",
        formatter: (params) => {
          const idx = params?.[0]?.dataIndex ?? 0;
          const it = dailyWithRunning[idx];
          if (!it) return "";
          return `<b>${formatDateIST(it.day, true)}</b><br/>Paid that day: <b>${fmtUgx(it.amt)} UGX</b> (${fmtCell(it.disbursement_count)} payments)<br/>Running total: <b>${fmtUgx(it.running)} UGX</b>`;
        },
      },
      legend: { top: 0, right: 6, itemWidth: 10, itemHeight: 8, textStyle: { fontSize: 10, color: AXIS_TEXT } },
      grid: { left: 52, right: 20, top: 32, bottom: 24 },
      xAxis: {
        type: "category",
        data: dailyWithRunning.map((d) => formatDateIST(d.day, false)),
        axisLine: { lineStyle: { color: GRID_LINE } },
        axisLabel: { fontSize: 10.5, color: AXIS_TEXT },
      },
      yAxis: {
        type: "value",
        splitNumber: 3,
        max: (v) => Math.ceil((v.max || 1000) * 1.2),
        splitLine: { lineStyle: { color: GRID_LINE } },
        axisLabel: { fontSize: 10, color: AXIS_TEXT, formatter: (v) => (v >= 1000 ? `${Math.round(v / 1000)}k` : `${v}`) },
      },
      series: [
        {
          name: "Daily paid",
          type: "bar",
          barWidth: 28,
          itemStyle: { color: payHues.dailyDisbursed.primary, borderRadius: [6, 6, 0, 0] },
          label: { show: true, position: "top", fontSize: 10, fontWeight: 700, color: PRIMARY_INK, formatter: (p) => fmtUgx(p.value) },
          data: dailyWithRunning.map((d) => d.amt),
        },
        {
          name: "Running total",
          type: "line",
          smooth: 0.3,
          symbol: "circle",
          symbolSize: 7,
          lineStyle: { width: 2.5, color: "#0D9488" },
          itemStyle: { color: "#0D9488" },
          label: { show: true, position: "top", fontSize: 9.5, fontWeight: 700, color: "#0F766E", formatter: (p) => fmtUgx(p.value) },
          data: dailyWithRunning.map((d) => d.running),
        },
      ],
    }),
    [dailyWithRunning, payHues]
  );

  // 1c. Amount by programme and cycle (stacked columns: Paid vs Not paid)
  const stackedCycleOption = useMemo(
    () => ({
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        formatter: (params) => {
          const idx = params?.[0]?.dataIndex ?? 0;
          const it = cycleRows[idx];
          if (!it) return "";
          const pAmt = Number(it.paid_ugx || 0);
          const uAmt = Number(it.unpaid_ugx || 0);
          return `<b>${it.cycle_name}</b><br/>Paid: <b>${fmtUgx(pAmt)} UGX</b><br/>Not paid (no account): <b>${fmtUgx(uAmt)} UGX</b><br/>Entitled total: <b>${fmtUgx(pAmt + uAmt)} UGX</b>`;
        },
      },
      legend: { top: 0, right: 6, itemWidth: 10, itemHeight: 8, textStyle: { fontSize: 10, color: AXIS_TEXT } },
      grid: { left: 48, right: 16, top: 32, bottom: 26 },
      xAxis: {
        type: "category",
        data: cycleRows.map((c) => c.cycle_name.replace("Disbursement ", "")),
        axisLine: { lineStyle: { color: GRID_LINE } },
        axisLabel: { fontSize: 10.5, color: PRIMARY_INK },
      },
      yAxis: {
        type: "value",
        splitNumber: 3,
        max: (v) => Math.ceil((v.max || 1000) * 1.18),
        splitLine: { lineStyle: { color: GRID_LINE } },
        axisLabel: { fontSize: 10, color: AXIS_TEXT, formatter: (v) => (v >= 1000 ? `${Math.round(v / 1000)}k` : `${v}`) },
      },
      series: [
        {
          name: "Paid",
          type: "bar",
          stack: "ugx",
          barWidth: 26,
          itemStyle: { color: payHues.paymentStatus.reconciled },
          label: { show: true, position: "inside", fontSize: 9.5, color: "#ffffff", fontWeight: 700, formatter: (p) => (p.value > 0 ? `${Math.round(p.value / 1000)}k` : "") },
          data: cycleRows.map((c) => Number(c.paid_ugx || 0)),
        },
        {
          name: "Not paid: no account",
          type: "bar",
          stack: "ugx",
          barWidth: 26,
          itemStyle: { color: "#D97706", borderRadius: [5, 5, 0, 0] },
          label: { show: true, position: "inside", fontSize: 9.5, color: "#ffffff", fontWeight: 700, formatter: (p) => (p.value > 0 ? `${Math.round(p.value / 1000)}k` : "") },
          data: cycleRows.map((c) => Number(c.unpaid_ugx || 0)),
        },
      ],
    }),
    [cycleRows, payHues]
  );

  // 1d. Bank check (2 thick bars Debits vs Credits)
  const ledgerTotals = ledgerData.totals || {};
  const ledgerBalance = ledgerData.balance || {};
  const ledgerDebTot = Number(ledgerTotals.debit_ugx ?? 0);
  const ledgerCredTot = Number(ledgerTotals.credit_ugx ?? 0);
  const ledgerDebTx = fmtCell(ledgerTotals.debit_tx);
  const ledgerCredTx = fmtCell(ledgerTotals.credit_tx);
  const ledgerBalanced = ledgerBalance.balanced !== false && Number(ledgerBalance.diff_ugx ?? 0) < 0.01;

  const bankCheckOption = useMemo(
    () => ({
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        formatter: (params) => {
          const p = params?.[0];
          if (!p) return "";
          const cnt = p.dataIndex === 0 ? ledgerDebTx : ledgerCredTx;
          return `<b>${p.name}</b><br/>Amount: <b>${fmtUgx(p.value)} UGX</b><br/>Payments: <b>${cnt}</b>`;
        },
      },
      grid: { left: 54, right: 20, top: 26, bottom: 26 },
      xAxis: {
        type: "category",
        data: [`Debits (${ledgerDebTx})`, `Credits (${ledgerCredTx})`],
        axisLine: { lineStyle: { color: GRID_LINE } },
        axisLabel: { fontSize: 11, fontWeight: 700, color: PRIMARY_INK },
      },
      yAxis: {
        type: "value",
        splitNumber: 3,
        max: (v) => Math.ceil((v.max || 1000) * 1.22),
        splitLine: { lineStyle: { color: GRID_LINE } },
        axisLabel: { fontSize: 10, color: AXIS_TEXT, formatter: (v) => (v >= 1000 ? `${Math.round(v / 1000)}k` : `${v}`) },
      },
      series: [
        {
          type: "bar",
          barWidth: 44,
          label: { show: true, position: "top", fontSize: 10.5, fontWeight: 700, color: PRIMARY_INK, formatter: (p) => `${fmtUgx(p.value)} UGX` },
          data: [
            { value: ledgerDebTot, itemStyle: { color: "#B45309", borderRadius: [6, 6, 0, 0] } },
            { value: ledgerCredTot, itemStyle: { color: "#0F2F63", borderRadius: [6, 6, 0, 0] } },
          ],
        },
      ],
    }),
    [ledgerDebTot, ledgerCredTot, ledgerDebTx, ledgerCredTx]
  );

  // 1e. Paid people by region & settlement (stacked horizontal bars: Paid vs Not paid)
  const topSettlements = useMemo(
    () =>
      [...regionItems]
        .sort((a, b) => (Number(b.value || 0) + Number(b.unpaid?.value || 0)) - (Number(a.value || 0) + Number(a.unpaid?.value || 0)))
        .slice(0, 6),
    [regionItems]
  );

  const regionStackedOption = useMemo(
    () => ({
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        formatter: (params) => {
          const it = topSettlements[params?.[0]?.dataIndex ?? 0];
          if (!it) return "";
          return `<b>${formatCodeLabel(it.settlement)}</b><br/>Paid: <b>${fmtCell(it)}</b> (${fmtUgx(it.amount_ugx)} UGX)<br/>Not paid: <b>${fmtCell(it.unpaid)}</b>`;
        },
      },
      legend: { top: 0, right: 6, itemWidth: 10, itemHeight: 8, textStyle: { fontSize: 10, color: AXIS_TEXT } },
      grid: { left: 96, right: 26, top: 28, bottom: 10 },
      xAxis: { type: "value", show: false },
      yAxis: {
        type: "category",
        inverse: true,
        data: topSettlements.map((r) => formatCodeLabel(r.settlement)),
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { fontSize: 10.5, color: PRIMARY_INK },
      },
      series: [
        {
          name: "Paid",
          type: "bar",
          stack: "people",
          barWidth: 12,
          itemStyle: { color: payHues.paymentStatus.reconciled },
          label: { show: true, position: "inside", fontSize: 9.5, color: "#ffffff", fontWeight: 700, formatter: (p) => (p.value > 0 ? `${p.value}` : "") },
          data: topSettlements.map((r) => Number(r.value ?? 0)),
        },
        {
          name: "Not paid",
          type: "bar",
          stack: "people",
          barWidth: 12,
          itemStyle: { color: "#D97706", borderRadius: [0, 5, 5, 0] },
          label: { show: true, position: "inside", fontSize: 9.5, color: "#ffffff", fontWeight: 700, formatter: (p) => (p.value > 0 ? `${p.value}` : "") },
          data: topSettlements.map((r) => Number(r.unpaid?.value ?? 0)),
        },
      ],
    }),
    [topSettlements, payHues]
  );

  // 1f. SPAR mapped details (two clean rings, definitions in header "i" tooltip)
  const mapCovPct = Number(spar.mapping_coverage_pct?.value ?? 0);
  const resSucPct = Number(spar.resolution_success_pct?.value ?? 0);
  const makeRingGauge = (title, pct, color) => ({
    tooltip: { trigger: "item", formatter: `${title}: <b>${pct}%</b>` },
    series: [
      {
        type: "gauge",
        startAngle: 90,
        endAngle: -270,
        center: ["50%", "46%"],
        radius: "76%",
        pointer: { show: false },
        progress: { show: true, overlap: false, roundCap: true, clip: false, itemStyle: { color } },
        axisLine: { lineStyle: { width: 10, color: [[1, GRID_LINE]] } },
        splitLine: { show: false },
        axisTick: { show: false },
        axisLabel: { show: false },
        title: { fontSize: 10.5, color: PRIMARY_INK, fontWeight: 700, offsetCenter: [0, "128%"] },
        detail: { valueAnimation: false, offsetCenter: [0, "4%"], fontSize: 16, fontWeight: 800, color: PRIMARY_INK, formatter: "{value}%" },
        data: [{ value: pct, name: title }],
      },
    ],
  });
  const sparCovOption = useMemo(() => makeRingGauge("With SPAR link", mapCovPct, payHues.sparDetails.coverage), [mapCovPct, payHues]);
  const sparResOption = useMemo(() => makeRingGauge("Accounts found", resSucPct, payHues.sparDetails.resolution), [resSucPct, payHues]);

  // ---------------- IN-KIND DATA & CHARTS ----------------
  const ik = inkindData?.kpis || {};
  const ikFunnel = inkindData?.funnel || [];
  const ikWarehouses = inkindData?.by_warehouse || [];
  const ikAgencies = inkindData?.by_agency || [];
  const ikLocations = inkindData?.by_location || [];
  const ikCycles = inkindData?.cycles || [];
  const ikSankeyNodes = inkindData?.sankey_nodes || [];
  const ikSankeyLinks = inkindData?.sankey_links || [];
  const ikAttention = inkindData?.attention_items || [];

  const inkindKpiCards = useMemo(
    () => [
      {
        tone: "sand",
        label: "Kits declared",
        value: fmtCell(ik.kits_declared),
        sub: "Entitled kits",
        infoTooltip: `${fmtCell(ik.entitled_people)} entitled people across in-kind cycles.`,
      },
      {
        tone: "indigo",
        label: "Kits assigned",
        value: fmtCell(ik.kits_assigned_warehouse),
        sub: "Assigned to warehouses",
        infoTooltip: "Kits assigned to warehouses for distribution.",
      },
      {
        tone: "sky",
        label: "Locations identified",
        value: fmtCell(ik.locations_identified),
        sub: "Camps or settlements",
        infoTooltip: "Distinct camps or settlements matched.",
      },
      {
        tone: "emerald",
        label: "Warehouses used",
        value: fmtCell(ik.warehouses_used),
        sub: "Assigned storage sites",
        infoTooltip: "Distinct warehouses assigned.",
      },
      {
        tone: "olive",
        label: "Agencies used",
        value: fmtCell(ik.agencies_used),
        sub: "Distribution partners",
        infoTooltip: "Distinct distribution partner agencies assigned.",
      },
      {
        tone: "muted",
        label: "Deliveries confirmed",
        value: "Not available",
        sub: "No delivery feed yet",
        infoTooltip: ik.deliveries_note || "Not available: no delivery confirmation feed yet.",
      },
      {
        tone: "amber",
        label: "Not assigned yet",
        value: fmtCell(ik.not_assigned_yet),
        sub: "Pending assignment",
        infoTooltip: ik.not_assigned_reason || "All entitled kits assigned to warehouses.",
      },
    ],
    [ik]
  );

  // 2a. Sankey: Location -> Warehouse -> Agency (width = kits)
  const ikSankeyOption = useMemo(
    () => ({
      tooltip: {
        trigger: "item",
        formatter: (p) => {
          if (p.dataType === "edge") {
            return `<b>${p.data.source.replace(/^[^:]+:\s*/, "")}</b> → <b>${p.data.target.replace(/^[^:]+:\s*/, "")}</b><br/>Kits: <b>${p.data.value}</b>`;
          }
          return `<b>${String(p.name || "").replace(/^[^:]+:\s*/, "")}</b>: <b>${p.value} kits</b>`;
        },
      },
      series: [
        {
          type: "sankey",
          left: 16,
          right: 120,
          top: 12,
          bottom: 12,
          nodeWidth: 14,
          nodeGap: 10,
          emphasis: { focus: "adjacency" },
          label: {
            fontSize: 10.5,
            color: PRIMARY_INK,
            formatter: (p) => String(p.name || "").replace(/^[^:]+:\s*/, ""),
          },
          lineStyle: { color: "gradient", curveness: 0.45, opacity: 0.45 },
          data: ikSankeyNodes.map((n) => ({
            name: n.name,
            itemStyle: {
              color: n.tier === "location" ? "#059669" : n.tier === "warehouse" ? "#0284C7" : "#7C3AED",
            },
          })),
          links: ikSankeyLinks,
        },
      ],
    }),
    [ikSankeyNodes, ikSankeyLinks]
  );

  // 2c. Kits by warehouse (donut with total in centre & % share)
  const whTotalKits = useMemo(() => ikWarehouses.reduce((s, r) => s + Number(r.kits || 0), 0), [ikWarehouses]);
  const ikWhDonutOption = useMemo(
    () => ({
      tooltip: { trigger: "item", formatter: (p) => `<b>${p.name}</b><br/>${p.value} kits (${p.percent}%)` },
      series: [
        {
          type: "pie",
          radius: ["46%", "74%"],
          center: ["50%", "52%"],
          itemStyle: { borderColor: "#ffffff", borderWidth: 2 },
          label: { fontSize: 10, color: PRIMARY_INK, formatter: "{b}\n{d}%" },
          data: ikWarehouses.map((w, i) => ({
            name: w.label,
            value: Number(w.kits || 0),
            itemStyle: { color: ["#0284C7", "#0EA5E9", "#38BDF8", "#0369A1"][i % 4] },
          })),
        },
      ],
      graphic: [
        {
          type: "text",
          left: "center",
          top: "47%",
          style: { text: `${whTotalKits} kits`, fontSize: 14, fontWeight: 800, fill: PRIMARY_INK },
        },
      ],
    }),
    [ikWarehouses, whTotalKits]
  );

  // 2d. Kits by agency (rounded horizontal bars with kits and %)
  const agTotalKits = useMemo(() => Math.max(1, ikAgencies.reduce((s, r) => s + Number(r.kits || 0), 0)), [ikAgencies]);
  const ikAgBarOption = useMemo(
    () => ({
      tooltip: { trigger: "item", formatter: (p) => `<b>${p.name}</b>: <b>${p.value} kits</b> (${Math.round((100 * p.value) / agTotalKits)}%)` },
      grid: { left: 118, right: 76, top: 8, bottom: 10 },
      xAxis: { type: "value", show: false },
      yAxis: {
        type: "category",
        inverse: true,
        data: ikAgencies.map((a) => a.label),
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { fontSize: 10.5, color: PRIMARY_INK },
      },
      series: [
        {
          type: "bar",
          barWidth: 14,
          itemStyle: { color: "#7C3AED", borderRadius: [0, 6, 6, 0] },
          label: {
            show: true,
            position: "right",
            fontSize: 10,
            fontWeight: 700,
            color: PRIMARY_INK,
            formatter: (p) => `${p.value} kits (${Math.round((100 * p.value) / agTotalKits)}%)`,
          },
          data: ikAgencies.map((a) => Number(a.kits || 0)),
        },
      ],
    }),
    [ikAgencies, agTotalKits]
  );

  // 2e. Kits by location (Treemap)
  const ikLocTreemapOption = useMemo(
    () => ({
      tooltip: { trigger: "item", formatter: (p) => `<b>${p.name}</b>: <b>${p.value} kits</b>` },
      series: [
        {
          type: "treemap",
          left: 4,
          right: 4,
          top: 4,
          bottom: 4,
          roam: false,
          breadcrumb: { show: false },
          label: { show: true, formatter: "{b}\n{c} kits", fontSize: 11, fontWeight: 700, color: "#ffffff" },
          itemStyle: { borderColor: "#ffffff", borderWidth: 2, borderRadius: 4 },
          data: ikLocations.map((l, i) => ({
            name: l.label,
            value: Number(l.kits || 0),
            itemStyle: { color: ["#059669", "#0D9488", "#10B981", "#047857", "#14B8A6", "#0F766E"][i % 6] },
          })),
        },
      ],
    }),
    [ikLocations]
  );

  // 2f. Kits per cycle (column chart with data labels)
  const ikCycleColOption = useMemo(
    () => ({
      tooltip: { trigger: "item", formatter: (p) => `<b>${p.name}</b>: <b>${p.value} kits</b>` },
      grid: { left: 36, right: 12, top: 26, bottom: 26 },
      xAxis: {
        type: "category",
        data: ikCycles.map((c) => c.cycle_name.replace("Disbursement ", "")),
        axisLine: { lineStyle: { color: GRID_LINE } },
        axisLabel: { fontSize: 10.5, color: PRIMARY_INK },
      },
      yAxis: { type: "value", max: (v) => Math.ceil((v.max || 10) * 1.25), splitLine: { lineStyle: { color: GRID_LINE } }, axisLabel: { fontSize: 10, color: AXIS_TEXT } },
      series: [
        {
          type: "bar",
          barWidth: 24,
          itemStyle: { color: "#D97706", borderRadius: [6, 6, 0, 0] },
          label: { show: true, position: "top", fontSize: 10.5, fontWeight: 700, color: PRIMARY_INK, formatter: "{c}" },
          data: ikCycles.map((c) => Number(c.entitled?.value ?? 0)),
        },
      ],
    }),
    [ikCycles]
  );

  // ---------------- EXPANDED MODAL ----------------
  const expandedModalConfig = useMemo(() => {
    if (!expandedPanel || mode === "inkind") return null;
    const map = {
      stage: {
        title: "Cash payment funnel",
        option: cashFunnelOption,
        columns: ["Stage", "People", "Of previous step"],
        rows: funnelSteps.map((s) => [s.name, s.value, `${s.stepPct}%`]),
      },
      daily: {
        title: "Paid per day (UGX)",
        option: dailyComboOption,
        columns: ["Date (IST)", "Paid people", "Paid that day (UGX)", "Running total (UGX)"],
        rows: dailyWithRunning.map((d) => [formatDateIST(d.day, true), fmtCell(d.disbursement_count), fmtUgx(d.amt), fmtUgx(d.running)]),
      },
      progCycle: {
        title: "Amount by programme and cycle",
        option: stackedCycleOption,
        columns: ["Cycle", "Paid (UGX)", "Not paid (UGX)", "Entitled total (UGX)"],
        rows: cycleRows.map((c) => [c.cycle_name, fmtUgx(c.paid_ugx), fmtUgx(c.unpaid_ugx), fmtUgx(Number(c.paid_ugx || 0) + Number(c.unpaid_ugx || 0))]),
      },
      ledger: {
        title: "Bank check",
        option: bankCheckOption,
        columns: ["Side", "Amount (UGX)", "Payments"],
        rows: [
          ["Debits", fmtUgx(ledgerDebTot), ledgerDebTx],
          ["Credits", fmtUgx(ledgerCredTot), ledgerCredTx],
          ["Status", ledgerBalanced ? "Balanced" : "Unbalanced", "—"],
        ],
      },
      byRegion: {
        title: "Paid people by region and settlement",
        option: regionStackedOption,
        columns: ["Region", "Settlement", "Paid", "Not paid", "Paid amount (UGX)"],
        rows: regionItems.map((r) => [formatCodeLabel(r.region), formatCodeLabel(r.settlement), fmtCell(r), fmtCell(r.unpaid), fmtUgx(r.amount_ugx)]),
      },
      spar: {
        title: "SPAR mapped details",
        option: sparResOption,
        columns: ["Metric", "Value"],
        rows: [
          ["Active SPAR links", fmtCell(spar.active_mappings)],
          ["People with a SPAR link", `${fmtCell(spar.mapped_beneficiaries)} of ${fmtCell(spar.entitled_beneficiaries)} entitled (${mapCovPct}%)`],
          ["Bank accounts found", `${fmtCell(spar.resolved_disbursements)} of ${fmtCell(spar.total_disbursements)} entitled (${resSucPct}%)`],
        ],
      },
    };
    return map[expandedPanel] || null;
  }, [expandedPanel, mode, cashFunnelOption, funnelSteps, dailyComboOption, dailyWithRunning, stackedCycleOption, cycleRows, bankCheckOption, ledgerDebTot, ledgerCredTot, ledgerDebTx, ledgerCredTx, ledgerBalanced, regionStackedOption, regionItems, sparResOption, spar, mapCovPct, resSucPct]);

  const config = DASHBOARD_CONFIGS.bridge;
  const activeMeta = mode === "inkind" ? (inkindFiltersMeta || {}) : (filtersMeta || {});
  const activeAttention = mode === "inkind" ? ikAttention : cashAttention;

  const sidebarTopSlot = (
    <div className="ov-side-mode-switch" role="tablist" aria-label="Bridge view mode">
      <button
        type="button"
        role="tab"
        aria-selected={mode === "cash"}
        className={`ov-side-mode-btn ${mode === "cash" ? "is-active" : ""}`}
        onClick={() => switchMode("cash")}
      >
        Cash
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={mode === "inkind"}
        className={`ov-side-mode-btn ${mode === "inkind" ? "is-active" : ""}`}
        onClick={() => switchMode("inkind")}
      >
        In-kind
      </button>
    </div>
  );

  const railTopSlot = (
    <div className="ov-rail-mode-switch" role="group" aria-label="Bridge view mode">
      <button
        type="button"
        title="Cash view"
        aria-label="Cash view"
        aria-pressed={mode === "cash"}
        className={`ov-rail-mode-btn ${mode === "cash" ? "is-active" : ""}`}
        onClick={() => switchMode("cash")}
      >
        C
      </button>
      <button
        type="button"
        title="In-kind view"
        aria-label="In-kind view"
        aria-pressed={mode === "inkind"}
        className={`ov-rail-mode-btn ${mode === "inkind" ? "is-active" : ""}`}
        onClick={() => switchMode("inkind")}
      >
        I
      </button>
    </div>
  );

  const attentionBanner = (
    <div
      className={`ov-attention-banner ${activeAttention.length ? "ov-attention-banner--warn" : "ov-attention-banner--ok"}`}
      role="status"
    >
      <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
        <strong>{activeAttention.length ? `${activeAttention.length} need action` : "All clear"}</strong>
        {activeAttention.length > 0 && (
          <span>
            {attentionOpen ? activeAttention.map((a) => a.text).join(" · ") : activeAttention[0].text}
          </span>
        )}
        {activeAttention.length > 1 && (
          <button
            type="button"
            onClick={() => setAttentionOpen((v) => !v)}
            style={{ border: "none", background: "transparent", color: "inherit", textDecoration: "underline", cursor: "pointer", fontSize: "12px", fontWeight: 700 }}
          >
            {attentionOpen ? "Hide details" : "Show details"}
          </button>
        )}
      </div>
      {mode === "inkind" && (
        <span style={{ background: "#e2e8f0", color: "#334155", padding: "3px 10px", borderRadius: "999px", fontSize: "11.5px", fontWeight: 700 }}>
          Partner messages: {ik.partner_messages_note || "Switched off in this demo"}
        </span>
      )}
    </div>
  );

  return (
    <DashboardShell
      config={config}
      asOf={asOf}
      loading={loading}
      error={error}
      activeFilterCount={activeFilterCount}
      onClearFilters={() => setFilters(INITIAL_FILTERS)}
      onRefresh={() => setRefreshTick((n) => n + 1)}
      sidebarTopSlot={sidebarTopSlot}
      railTopSlot={railTopSlot}
      kpiCards={mode === "inkind" ? inkindKpiCards : cashKpiCards}
      kpiNote={attentionBanner}
      expandedPanel={expandedModalConfig}
      onCloseExpanded={() => setExpandedPanel(null)}
      returnFocusRef={lastExpandBtnRef}
      panelsGridClass={mode === "inkind" ? "ov-pay-grid ov-pay-grid--inkind" : "ov-pay-grid"}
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
        mode === "inkind" ? (
          <>
            <div style={{ gridColumn: "1 / -1" }}>
              <div className="ov-ik-strip" aria-label="In-kind progress">
                {ikFunnel.map((st) => {
                  const isMissing = st.value === null;
                  return (
                    <div key={st.key} className={`ov-ik-stage ${isMissing ? "is-muted" : "is-done"}`}>
                      <div style={{ fontWeight: 700 }}>{isMissing ? st.label : `✓ ${st.label}`}</div>
                      <div style={{ fontSize: "12px", marginTop: "2px", fontWeight: 700 }}>
                        {isMissing ? "Not available" : `${st.value} kits`}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div style={{ gridColumn: "span 2", display: "flex", flexDirection: "column", minHeight: "260px" }}>
              <EChartCard title="In-kind distribution flow" loading={loading} isEmpty={!ikSankeyLinks.length} option={ikSankeyOption} />
            </div>
            <EChartCard title="Kits by warehouse" loading={loading} isEmpty={!ikWarehouses.length} option={ikWhDonutOption} />
            <EChartCard title="Kits by agency" loading={loading} isEmpty={!ikAgencies.length} option={ikAgBarOption} />
            <EChartCard title="Kits by location" loading={loading} isEmpty={!ikLocations.length} option={ikLocTreemapOption} />
            <EChartCard title="Kits per cycle" loading={loading} isEmpty={!ikCycles.length} option={ikCycleColOption} />

            <div style={{ gridColumn: "1 / -1" }}>
              <details className="ov-cycle-details">
                <summary>Cycle details ({ikCycles.length} cycles)</summary>
                <div style={{ overflowX: "auto", marginTop: "8px" }}>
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
              </details>
            </div>
          </>
        ) : (
          <>
            <EChartCard
              title="Cash payment funnel"
              loading={loading}
              isEmpty={!onListTot}
              option={cashFunnelOption}
              headerAction={<ExpandBtn title="Cash payment funnel" onClick={(e) => openPanel("stage", e)} />}
            />

            <EChartCard
              title="Paid per day (UGX)"
              loading={loading}
              isEmpty={!dailyItems.length}
              option={dailyComboOption}
              headerAction={<ExpandBtn title="Paid per day (UGX)" onClick={(e) => openPanel("daily", e)} />}
            />

            <EChartCard
              title="Amount by programme and cycle"
              loading={loading}
              isEmpty={!cycleRows.length}
              option={stackedCycleOption}
              headerAction={<ExpandBtn title="Amount by programme and cycle" onClick={(e) => openPanel("progCycle", e)} />}
            />

            <EChartCard
              title="Bank check"
              loading={loading}
              isEmpty={!ledgerDebTot && !ledgerCredTot}
              option={bankCheckOption}
              headerExtra={
                <span style={{ fontSize: "11px", fontWeight: 700, padding: "2px 8px", borderRadius: "999px", background: ledgerBalanced ? "#ecfdf5" : "#fef2f2", color: ledgerBalanced ? "#065f46" : "#991b1b", marginRight: "6px" }}>
                  {ledgerBalanced ? "✓ Balanced" : "Unbalanced"}
                </span>
              }
              headerAction={<ExpandBtn title="Bank check" onClick={(e) => openPanel("ledger", e)} />}
            />

            <EChartCard
              title="Paid people by region and settlement"
              loading={loading}
              isEmpty={!topSettlements.length}
              option={regionStackedOption}
              headerAction={<ExpandBtn title="Paid people by region and settlement" onClick={(e) => openPanel("byRegion", e)} />}
            />

            <ChartPanel
              title="SPAR mapped details"
              extraHeader={
                <span
                  title={`Active SPAR: ${fmtCell(spar.active_mappings)} active links stored. Mapped: ${fmtCell(spar.mapped_beneficiaries)} of ${fmtCell(spar.entitled_beneficiaries)} entitled. Accounts found: ${fmtCell(spar.resolved_disbursements)} of ${fmtCell(spar.total_disbursements)} entitled.`}
                  style={{ fontSize: "11px", fontWeight: 700, color: "#475569", cursor: "help", marginRight: "6px" }}
                >
                  ⓘ
                </span>
              }
              onExpand={(e) => openPanel("spar", e)}
            >
              {loading ? (
                <div className="empty-state" role="status">Loading…</div>
              ) : (
                <div className="ov-spar-gauges" style={{ height: "195px" }}>
                  <EChartCard title="" loading={false} isEmpty={false} option={sparCovOption} />
                  <EChartCard title="" loading={false} isEmpty={false} option={sparResOption} />
                </div>
              )}
            </ChartPanel>

            <div style={{ gridColumn: "1 / -1" }}>
              <details className="ov-cycle-details">
                <summary>Cycle details ({cycleRows.length} cycles)</summary>
                <div style={{ overflowX: "auto", marginTop: "8px" }}>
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
              </details>
            </div>
          </>
        )
      }
    />
  );
}
