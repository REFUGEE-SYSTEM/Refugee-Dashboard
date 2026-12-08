import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DASHBOARD_CONFIGS } from "../config/dashboards.js";
import { formatCodeLabel } from "../config/labels.js";
import { AXIS_TEXT, GRID_LINE, PANEL_HUES, PRIMARY_INK, SEMANTIC_COLORS } from "../config/paletteTokens.js";
import { buildQuery, fetchJson, fmtCell, formatDateIST, formatTimeIST, isSmallGroup } from "../utils/formatters.js";
import { buildAgencyDotPlotData, buildKitBoxRows, shortenLabel } from "../utils/bridgeChartHelpers.js";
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
  const lastExpandBtnRef = useRef(null);

  const switchMode = useCallback((nextMode) => {
    setMode(nextMode);
    saveMode(nextMode);
    setFilters(INITIAL_FILTERS);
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

  // 1a. Where people drop out (centred Funnel, labels outside right, Violet family)
  const funnelSteps = useMemo(() => {
    const raw = [
      { name: "On the list", value: onListTot, prev: onListTot, dropNote: "", color: "#4C1D95" },
      {
        name: "Entitled",
        value: entitledTot,
        prev: onListTot,
        dropNote: onListTot > entitledTot ? `${fmtUgx(onListTot - entitledTot)} not entitled` : "",
        color: "#5B21B6",
      },
      {
        name: "With a bank account",
        value: withAcctTot,
        prev: entitledTot,
        dropNote: entitledTot > withAcctTot ? `${fmtUgx(entitledTot - withAcctTot)} no registered bank account` : "",
        color: "#6D28D9",
      },
      {
        name: "Payment sent",
        value: sentTot,
        prev: withAcctTot,
        dropNote: withAcctTot > sentTot ? `${fmtUgx(withAcctTot - sentTot)} not sent` : "",
        color: "#7C3AED",
      },
      {
        name: "Paid and confirmed",
        value: paidConfirmedTot,
        prev: sentTot,
        dropNote: sentTot > paidConfirmedTot ? `${fmtUgx(sentTot - paidConfirmedTot)} not confirmed` : "",
        color: "#8B5CF6",
      },
    ];
    return raw.map((s, idx) => ({
      ...s,
      stepPct: idx === 0 ? 100 : s.prev > 0 ? Math.round((1000 * s.value) / s.prev) / 10 : 0,
    }));
  }, [onListTot, entitledTot, withAcctTot, sentTot, paidConfirmedTot]);

  const cashDropoutOption = useMemo(
    () => ({
      tooltip: {
        trigger: "item",
        formatter: (p) => {
          const d = p.data || {};
          const loss = d.dropNote ? `<br/><span style="color:#6d28d9">${d.dropNote}</span>` : "";
          return `<b>${d.name}</b><br/>Count: <b>${fmtUgx(d.value)}</b> (${d.stepPct}% of previous)${loss}`;
        },
      },
      series: [
        {
          type: "funnel",
          left: "4%",
          width: "46%",
          top: 10,
          bottom: 10,
          minSize: "20%",
          maxSize: "96%",
          sort: "none",
          gap: 4,
          label: {
            show: true,
            position: "right",
            color: PRIMARY_INK,
            fontSize: 10,
            fontWeight: 700,
            lineHeight: 13,
            formatter: (p) => {
              const d = p.data || {};
              const head = p.dataIndex === 0 ? `${d.name}: ${fmtUgx(d.value)}` : `${d.name}: ${fmtUgx(d.value)} (${d.stepPct}%)`;
              return d.dropNote ? `${head}\n{loss|(${d.dropNote})}` : head;
            },
            rich: {
              loss: { fontSize: 9.5, fontWeight: 600, color: "#6D28D9", lineHeight: 12 },
            },
          },
          labelLine: { show: true, length: 10, lineStyle: { color: "#C4B5FD", width: 1 } },
          itemStyle: { borderColor: "#ffffff", borderWidth: 1.5 },
          data: funnelSteps.map((s) => ({
            name: s.name,
            value: s.value,
            stepPct: s.stepPct,
            dropNote: s.dropNote,
            itemStyle: { color: s.color },
          })),
        },
      ],
    }),
    [funnelSteps]
  );

  // 1b. Paid per day (UGX) — smooth area line of running total, Teal family, no bars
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
      grid: { left: 46, right: 42, top: 34, bottom: 26 },
      xAxis: {
        type: "category",
        boundaryGap: true,
        data: dailyWithRunning.map((d) => formatDateIST(d.day, false)),
        axisLine: { lineStyle: { color: GRID_LINE } },
        axisLabel: { fontSize: 10.5, color: PRIMARY_INK },
      },
      yAxis: {
        type: "value",
        min: 0,
        splitNumber: 3,
        max: (v) => Math.ceil((v.max || 1000) * 1.28),
        splitLine: { lineStyle: { color: GRID_LINE } },
        axisLabel: { fontSize: 10, color: AXIS_TEXT, formatter: (v) => (v >= 1000 ? `${Math.round(v / 1000)}k` : `${v}`) },
      },
      series: [
        {
          name: "Running total",
          type: "line",
          smooth: true,
          symbol: "circle",
          symbolSize: 10,
          lineStyle: { width: 3, color: "#0D9488" },
          itemStyle: { color: "#0D9488", borderColor: "#ffffff", borderWidth: 2 },
          areaStyle: {
            color: {
              type: "linear",
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: "rgba(13, 148, 136, 0.28)" },
                { offset: 1, color: "rgba(13, 148, 136, 0.03)" },
              ],
            },
          },
          label: {
            show: true,
            position: "top",
            distance: 8,
            fontSize: 9.5,
            fontWeight: 700,
            lineHeight: 12,
            color: "#0F766E",
            formatter: (p) => {
              const it = dailyWithRunning[p.dataIndex];
              if (!it) return "";
              return `${fmtUgx(it.amt)} paid\n(${fmtUgx(it.running)} total)`;
            },
          },
          data: dailyWithRunning.map((d) => d.running),
        },
      ],
    }),
    [dailyWithRunning]
  );

  // 1c. Amount by programme and cycle (Small donuts per cycle, Amber family)
  const cycleDonutConfigs = useMemo(
    () =>
      cycleRows.map((c) => {
        const pAmt = Number(c.paid_ugx || 0);
        const uAmt = Number(c.unpaid_ugx || 0);
        const shortName = String(c.cycle_name || "").replace("Disbursement ", "");
        const centerText = pAmt >= 1000 ? `${Math.round(pAmt / 1000)}k` : `${pAmt}`;
        return {
          name: shortName,
          fullName: c.cycle_name,
          paid: pAmt,
          unpaid: uAmt,
          option: {
            tooltip: {
              trigger: "item",
              formatter: (p) => `<b>${c.cycle_name}</b><br/>${p.name}: <b>${fmtUgx(p.value)} UGX</b> (${p.percent}%)`,
            },
            series: [
              {
                type: "pie",
                radius: ["54%", "82%"],
                center: ["50%", "50%"],
                label: { show: false },
                itemStyle: { borderColor: "#ffffff", borderWidth: 1.5 },
                data: [
                  { name: "Paid", value: pAmt, itemStyle: { color: "#D97706" } },
                  { name: "Not paid: no account", value: uAmt, itemStyle: { color: "#FDE68A" } },
                ],
              },
            ],
            graphic: [
              {
                type: "text",
                left: "center",
                top: "40%",
                style: { text: centerText, fontSize: 11, fontWeight: 800, fill: PRIMARY_INK },
              },
            ],
          },
        };
      }),
    [cycleRows]
  );

  // Keep stacked summary option for Expanded modal view of Amount by programme and cycle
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
          return `<b>${it.cycle_name}</b><br/>Paid: <b>${fmtUgx(pAmt)} UGX</b><br/>Not paid (no account): <b>${fmtUgx(uAmt)} UGX</b>`;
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
          itemStyle: { color: "#D97706" },
          data: cycleRows.map((c) => Number(c.paid_ugx || 0)),
        },
        {
          name: "Not paid: no account",
          type: "bar",
          stack: "ugx",
          barWidth: 26,
          itemStyle: { color: "#FDE68A", borderRadius: [5, 5, 0, 0] },
          data: cycleRows.map((c) => Number(c.unpaid_ugx || 0)),
        },
      ],
    }),
    [cycleRows]
  );

  // 1d. Bank check (two big number cards, Blue family + green Balanced tick)
  const ledgerTotals = ledgerData.totals || {};
  const ledgerBalance = ledgerData.balance || {};
  const ledgerDebTot = Number(ledgerTotals.debit_ugx ?? 0);
  const ledgerCredTot = Number(ledgerTotals.credit_ugx ?? 0);
  const ledgerDebTx = fmtCell(ledgerTotals.debit_tx);
  const ledgerCredTx = fmtCell(ledgerTotals.credit_tx);
  const ledgerDiff = Math.abs(ledgerDebTot - ledgerCredTot);
  const ledgerBalanced = ledgerBalance.balanced !== false && Number(ledgerBalance.diff_ugx ?? ledgerDiff) < 0.01;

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
          itemStyle: { color: "#059669" },
          label: { show: true, position: "inside", fontSize: 9.5, color: "#ffffff", fontWeight: 700, formatter: (p) => (p.value > 0 ? `${p.value}` : "") },
          data: topSettlements.map((r) => Number(r.value ?? 0)),
        },
        {
          name: "Not paid",
          type: "bar",
          stack: "people",
          barWidth: 12,
          itemStyle: { color: "#6366F1", borderRadius: [0, 5, 5, 0] },
          label: { show: true, position: "inside", fontSize: 9.5, color: "#ffffff", fontWeight: 700, formatter: (p) => (p.value > 0 ? `${p.value}` : "") },
          data: topSettlements.map((r) => Number(r.unpaid?.value ?? 0)),
        },
      ],
    }),
    [topSettlements, payHues]
  );

  // 1f. Bank accounts found (one speedometer gauge, definitions in header "i" tooltip)
  const mapCovPct = Number(spar.mapping_coverage_pct?.value ?? 0);
  const resSucPct = Number(spar.resolution_success_pct?.value ?? 0);
  const resolvedCount = fmtCell(spar.resolved_disbursements);
  const entitledDisbCount = fmtCell(spar.total_disbursements);
  const activeSparCount = fmtCell(spar.active_mappings);
  const bankGaugeOption = useMemo(
    () => ({
      tooltip: {
        trigger: "item",
        formatter: `Bank accounts found: <b>${resSucPct}%</b><br/>${resolvedCount} of ${entitledDisbCount} entitled people`,
      },
      series: [
        {
          type: "gauge",
          startAngle: 200,
          endAngle: -20,
          min: 0,
          max: 100,
          center: ["50%", "54%"],
          radius: "86%",
          axisLine: {
            lineStyle: {
              width: 14,
              color: [
                [0.6, "#D97706"],
                [1, "#059669"],
              ],
            },
          },
          pointer: {
            show: true,
            length: "48%",
            width: 5,
            itemStyle: { color: PRIMARY_INK },
          },
          anchor: {
            show: true,
            showAbove: true,
            size: 8,
            itemStyle: { borderWidth: 2, borderColor: PRIMARY_INK, color: "#ffffff" },
          },
          axisTick: { show: false },
          splitLine: { length: 8, distance: -14, lineStyle: { color: "#ffffff", width: 2 } },
          axisLabel: { show: false },
          title: {
            offsetCenter: [0, "56%"],
            fontSize: 10.5,
            fontWeight: 700,
            color: AXIS_TEXT,
          },
          detail: {
            valueAnimation: false,
            offsetCenter: [0, "32%"],
            fontSize: 21,
            fontWeight: 800,
            color: PRIMARY_INK,
            formatter: "{value}%",
          },
          data: [{ value: resSucPct, name: `${resolvedCount} of ${entitledDisbCount} entitled people` }],
        },
      ],
      graphic: [
        {
          type: "text",
          left: "center",
          bottom: 4,
          style: {
            text: `Active SPAR links: ${activeSparCount}`,
            fontSize: 10.5,
            fontWeight: 700,
            fill: AXIS_TEXT,
          },
        },
      ],
    }),
    [resSucPct, resolvedCount, entitledDisbCount, activeSparCount]
  );

  // ---------------- IN-KIND DATA & CHARTS ----------------
  const ik = inkindData?.kpis || {};
  const ikWarehouses = inkindData?.by_warehouse || [];
  const ikAgencies = inkindData?.by_agency || [];
  const ikLocations = inkindData?.by_location || [];
  const ikCycles = inkindData?.cycles || [];
  const ikSankeyLinks = inkindData?.sankey_links || [];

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

  // 2a. Kits by warehouse and agency (Agency Dot Plot: true x-y chart, dodged slots, unique shape & colour per agency)
  const dotPlotData = useMemo(
    () => buildAgencyDotPlotData(ikWarehouses, ikAgencies, ikSankeyLinks),
    [ikWarehouses, ikAgencies, ikSankeyLinks]
  );

  const ikWhAgencyOption = useMemo(() => {
    const { whNames, whTotals, agNames, series } = dotPlotData;
    const hasZoom = whNames.length > 8;
    return {
      tooltip: {
        trigger: "item",
        formatter: (p) => {
          const d = p.data || {};
          return `<b>${d.warehouse}</b><br/>${d.agency}: <b>${d.kits} kits</b>`;
        },
      },
      legend: {
        top: 0,
        left: 0,
        right: 8,
        data: agNames,
        itemWidth: 11,
        itemHeight: 11,
        textStyle: { fontSize: 10, color: PRIMARY_INK },
      },
      grid: { left: 40, right: 16, top: 34, bottom: hasZoom ? 56 : 38 },
      xAxis: {
        type: "value",
        min: -0.5,
        max: Math.max(0.5, whNames.length - 0.5),
        interval: 1,
        axisLine: { lineStyle: { color: GRID_LINE } },
        axisTick: { show: false },
        splitLine: { show: false },
        axisLabel: {
          interval: 0,
          fontSize: 10,
          lineHeight: 13,
          color: PRIMARY_INK,
          formatter: (val) => {
            const idx = Math.round(val);
            if (Math.abs(val - idx) > 0.01 || idx < 0 || idx >= whNames.length) return "";
            const shortWh = shortenLabel(whNames[idx].replace(/^WH\s+/i, ""), 13);
            return `{wh|${shortWh}}\n{tot|${whTotals[idx] || 0} kits}`;
          },
          rich: {
            wh: { fontSize: 10, fontWeight: 700, color: PRIMARY_INK },
            tot: { fontSize: 9.5, fontWeight: 600, color: AXIS_TEXT },
          },
        },
      },
      yAxis: {
        type: "value",
        min: 0,
        splitNumber: 4,
        max: (v) => Math.ceil((v.max || 10) * 1.24),
        splitLine: { lineStyle: { color: GRID_LINE } },
        axisLine: { show: true, lineStyle: { color: GRID_LINE } },
        axisLabel: { fontSize: 10, color: AXIS_TEXT },
      },
      ...(hasZoom
        ? {
            dataZoom: [
              {
                type: "slider",
                xAxisIndex: 0,
                startValue: -0.5,
                endValue: 7.5,
                height: 14,
                bottom: 4,
                borderColor: "#CBD5E1",
                fillerColor: "rgba(8, 145, 178, 0.16)",
              },
            ],
          }
        : {}),
      series: series.map((s, sIdx) => ({
        name: s.name,
        type: "scatter",
        symbol: s.shape,
        symbolSize: 12,
        itemStyle: { color: s.color, borderColor: "#ffffff", borderWidth: 1.5 },
        label: {
          show: true,
          position: "top",
          distance: 4,
          fontSize: 9.5,
          fontWeight: 700,
          color: PRIMARY_INK,
          formatter: (p) => String(p.data?.kits ?? ""),
        },
        ...(sIdx === 0
          ? {
              markLine: {
                silent: true,
                symbol: "none",
                lineStyle: { color: "#CBD5E1", type: "dashed", width: 1 },
                label: { show: false },
                data: whNames.map((_, i) => ({ xAxis: i })),
              },
            }
          : {}),
        data: s.points,
      })),
    };
  }, [dotPlotData]);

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

  // 2d. Kits by agency (Kit Boxes pictogram, Violet monochrome shades)
  const kitBoxData = useMemo(() => buildKitBoxRows(ikAgencies), [ikAgencies]);

  // 2e. Kits by camp or settlement (sorted horizontal gradient bars, Magenta/Pink family)
  const sortedLocations = useMemo(() => [...ikLocations].sort((a, b) => Number(b.kits || 0) - Number(a.kits || 0)), [ikLocations]);
  const locTotalKits = useMemo(() => Math.max(1, sortedLocations.reduce((s, r) => s + Number(r.kits || 0), 0)), [sortedLocations]);
  const ikLocBarOption = useMemo(
    () => ({
      tooltip: {
        trigger: "item",
        formatter: (p) => `<b>${p.name}</b>: <b>${p.value} kits</b> (${Math.round((100 * p.value) / locTotalKits)}%)`,
      },
      grid: { left: 96, right: 82, top: 8, bottom: 8 },
      xAxis: { type: "value", show: false },
      yAxis: {
        type: "category",
        inverse: true,
        data: sortedLocations.map((l) => l.label),
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { fontSize: 10.5, color: PRIMARY_INK },
      },
      series: [
        {
          type: "bar",
          barWidth: 14,
          itemStyle: {
            borderRadius: [0, 6, 6, 0],
            color: {
              type: "linear",
              x: 0,
              y: 0,
              x2: 1,
              y2: 0,
              colorStops: [
                { offset: 0, color: "#BE185D" },
                { offset: 1, color: "#EC4899" },
              ],
            },
          },
          label: {
            show: true,
            position: "right",
            fontSize: 10,
            fontWeight: 700,
            color: PRIMARY_INK,
            formatter: (p) => `${p.value} kits (${Math.round((100 * p.value) / locTotalKits)}%)`,
          },
          data: sortedLocations.map((l) => Number(l.kits || 0)),
        },
      ],
    }),
    [sortedLocations, locTotalKits]
  );

  // 2f. Kits per cycle (smooth line with area fill and labelled markers, y axis starts at 0)
  const ikCycleLineOption = useMemo(
    () => ({
      tooltip: { trigger: "axis", formatter: (params) => `<b>${params?.[0]?.name || ""}</b>: <b>${params?.[0]?.value ?? 0} kits</b>` },
      grid: { left: 36, right: 18, top: 26, bottom: 26 },
      xAxis: {
        type: "category",
        boundaryGap: true,
        data: ikCycles.map((c) => c.cycle_name.replace("Disbursement ", "")),
        axisLine: { lineStyle: { color: GRID_LINE } },
        axisLabel: { fontSize: 10.5, color: PRIMARY_INK },
      },
      yAxis: {
        type: "value",
        min: 0,
        max: (v) => Math.ceil((v.max || 10) * 1.25),
        splitLine: { lineStyle: { color: GRID_LINE } },
        axisLabel: { fontSize: 10, color: AXIS_TEXT },
      },
      series: [
        {
          type: "line",
          smooth: true,
          symbol: "circle",
          symbolSize: 8,
          lineStyle: { width: 2.5, color: "#D97706" },
          itemStyle: { color: "#D97706", borderColor: "#ffffff", borderWidth: 1.5 },
          areaStyle: {
            color: {
              type: "linear",
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: "rgba(217, 119, 6, 0.25)" },
                { offset: 1, color: "rgba(217, 119, 6, 0.02)" },
              ],
            },
          },
          label: { show: true, position: "top", distance: 6, fontSize: 10.5, fontWeight: 700, color: PRIMARY_INK, formatter: "{c}" },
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
        title: "Where people drop out",
        option: cashDropoutOption,
        columns: ["Stage", "People", "Of previous step", "Drop-off"],
        rows: funnelSteps.map((s) => [s.name, s.value, `${s.stepPct}%`, s.dropNote || "—"]),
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
        option: {
          tooltip: { trigger: "item" },
          xAxis: { type: "category", data: [`Debits (${ledgerDebTx})`, `Credits (${ledgerCredTx})`] },
          yAxis: { type: "value" },
          series: [
            {
              type: "bar",
              barWidth: 48,
              data: [
                { value: ledgerDebTot, itemStyle: { color: "#2563EB" } },
                { value: ledgerCredTot, itemStyle: { color: "#059669" } },
              ],
            },
          ],
        },
        columns: ["Side", "Amount (UGX)", "Payments"],
        rows: [
          ["Debits", fmtUgx(ledgerDebTot), ledgerDebTx],
          ["Credits", fmtUgx(ledgerCredTot), ledgerCredTx],
          ["Status", ledgerBalanced ? "Balanced" : `Difference: ${fmtUgx(ledgerDiff)} UGX`, "—"],
        ],
      },
      byRegion: {
        title: "Paid people by region and settlement",
        option: regionStackedOption,
        columns: ["Region", "Settlement", "Paid", "Not paid", "Paid amount (UGX)"],
        rows: regionItems.map((r) => [formatCodeLabel(r.region), formatCodeLabel(r.settlement), fmtCell(r), fmtCell(r.unpaid), fmtUgx(r.amount_ugx)]),
      },
      spar: {
        title: "Bank accounts found",
        option: bankGaugeOption,
        columns: ["Metric", "Value"],
        rows: [
          ["Active SPAR links", fmtCell(spar.active_mappings)],
          ["People with a SPAR link", `${fmtCell(spar.mapped_beneficiaries)} of ${fmtCell(spar.entitled_beneficiaries)} entitled (${mapCovPct}%)`],
          ["Bank accounts found", `${fmtCell(spar.resolved_disbursements)} of ${fmtCell(spar.total_disbursements)} entitled (${resSucPct}%)`],
        ],
      },
    };
    return map[expandedPanel] || null;
  }, [expandedPanel, mode, cashDropoutOption, funnelSteps, dailyComboOption, dailyWithRunning, stackedCycleOption, cycleRows, ledgerDebTot, ledgerCredTot, ledgerDebTx, ledgerCredTx, ledgerBalanced, ledgerDiff, regionStackedOption, regionItems, bankGaugeOption, spar, mapCovPct, resSucPct]);

  const config = DASHBOARD_CONFIGS.bridge;
  const activeMeta = mode === "inkind" ? (inkindFiltersMeta || {}) : (filtersMeta || {});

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
      kpiNote={null}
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
            <EChartCard className="ov-span-2" title="Kits by warehouse and agency" loading={loading} isEmpty={!dotPlotData.whNames.length} emptyText="No data" option={ikWhAgencyOption} />
            <EChartCard title="Kits by warehouse" loading={loading} isEmpty={!ikWarehouses.length} emptyText="No data" option={ikWhDonutOption} />
            <ChartPanel title="Kits by agency">
              {loading ? (
                <div className="empty-state" role="status">Loading…</div>
              ) : !kitBoxData.rows.length ? (
                <div className="empty-state">No data</div>
              ) : (
                <div className="ov-kit-boxes">
                  <div className="ov-kit-rows">
                    {kitBoxData.rows.map((row) => (
                      <div key={row.label} className="ov-kit-row">
                        <span className="ov-kit-label" title={row.label}>{row.label}</span>
                        <div className="ov-kit-track" aria-label={`${row.label}: ${row.kits} kits`}>
                          {Array.from({ length: row.fullBoxes }).map((_, bIdx) => (
                            <span key={bIdx} className="ov-kit-box" style={{ background: row.color }} />
                          ))}
                          {row.hasPartial && (
                            <span className="ov-kit-box ov-kit-box--partial" style={{ background: row.color }} title={`${row.remainder} of ${kitBoxData.kitsPerBox} kits`} />
                          )}
                        </div>
                        <span className="ov-kit-count">{row.kits} kits</span>
                      </div>
                    ))}
                  </div>
                  <div className="ov-kit-note">1 box = {kitBoxData.kitsPerBox} {kitBoxData.kitsPerBox === 1 ? "kit" : "kits"}</div>
                </div>
              )}
            </ChartPanel>
            <EChartCard title="Kits by camp or settlement" loading={loading} isEmpty={!sortedLocations.length} emptyText="No data" option={ikLocBarOption} />
            <EChartCard title="Kits per cycle" loading={loading} isEmpty={!ikCycles.length} emptyText="No data" option={ikCycleLineOption} />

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
              title="Where people drop out"
              loading={loading}
              isEmpty={!onListTot}
              emptyText="No data"
              option={cashDropoutOption}
              headerAction={<ExpandBtn title="Where people drop out" onClick={(e) => openPanel("stage", e)} />}
            />

            <EChartCard
              title="Paid per day (UGX)"
              loading={loading}
              isEmpty={!dailyItems.length}
              emptyText="No data"
              option={dailyComboOption}
              headerAction={<ExpandBtn title="Paid per day (UGX)" onClick={(e) => openPanel("daily", e)} />}
            />

            <ChartPanel
              title="Amount by programme and cycle"
              onExpand={(e) => openPanel("progCycle", e)}
            >
              {loading ? (
                <div className="empty-state" role="status">Loading…</div>
              ) : !cycleDonutConfigs.length ? (
                <div className="empty-state">No data</div>
              ) : (
                <div className="ov-cycle-donuts-wrap">
                  <div className="ov-cycle-donuts-legend">
                    <span><i style={{ background: "#D97706" }} />Paid</span>
                    <span><i style={{ background: "#FDE68A" }} />Not paid: no account</span>
                  </div>
                  <div
                    className="ov-cycle-donuts-grid"
                    style={cycleDonutConfigs.length === 1 ? { gridTemplateColumns: "1fr" } : undefined}
                  >
                    {cycleDonutConfigs.map((dc) => (
                      <div key={dc.fullName} className="ov-cycle-donut-cell">
                        <EChartCard title="" loading={false} isEmpty={false} option={dc.option} />
                        <div className="ov-cycle-donut-label">{dc.name}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </ChartPanel>

            <ChartPanel
              title="Bank check"
              extraHeader={
                <span style={{ fontSize: "11px", fontWeight: 700, padding: "2px 8px", borderRadius: "999px", background: ledgerBalanced ? "#ecfdf5" : "#fffbeb", color: ledgerBalanced ? "#065f46" : "#b45309", marginRight: "6px" }}>
                  {ledgerBalanced ? "✓ Balanced" : `Difference: ${fmtUgx(ledgerDiff)} UGX`}
                </span>
              }
              onExpand={(e) => openPanel("ledger", e)}
            >
              {loading ? (
                <div className="empty-state" role="status">Loading…</div>
              ) : !ledgerDebTot && !ledgerCredTot ? (
                <div className="empty-state">No data</div>
              ) : (
                <div className="ov-bank-cards">
                  <div className="ov-bank-card">
                    <span className="ov-bank-card-label">Debits</span>
                    <span className="ov-bank-card-amt">{fmtUgx(ledgerDebTot)} UGX</span>
                    <span className="ov-bank-card-sub">({ledgerDebTx} payments)</span>
                  </div>
                  <div className={`ov-bank-mid ${ledgerBalanced ? "ov-bank-mid--ok" : "ov-bank-mid--warn"}`}>
                    {ledgerBalanced ? "✓ Balanced" : `Diff ${fmtUgx(ledgerDiff)}`}
                  </div>
                  <div className="ov-bank-card">
                    <span className="ov-bank-card-label">Credits</span>
                    <span className="ov-bank-card-amt">{fmtUgx(ledgerCredTot)} UGX</span>
                    <span className="ov-bank-card-sub">({ledgerCredTx} payments)</span>
                  </div>
                </div>
              )}
            </ChartPanel>

            <EChartCard
              title="Paid people by region and settlement"
              loading={loading}
              isEmpty={!topSettlements.length}
              emptyText="No data"
              option={regionStackedOption}
              headerAction={<ExpandBtn title="Paid people by region and settlement" onClick={(e) => openPanel("byRegion", e)} />}
            />

            <EChartCard
              title="Bank accounts found"
              loading={loading}
              isEmpty={!entitledTot}
              emptyText="No data"
              option={bankGaugeOption}
              headerExtra={
                <span
                  title={`Active SPAR: ${activeSparCount} active links stored. Mapped: ${fmtCell(spar.mapped_beneficiaries)} of ${fmtCell(spar.entitled_beneficiaries)} entitled. Accounts found: ${resolvedCount} of ${entitledDisbCount} entitled.`}
                  style={{ fontSize: "11px", fontWeight: 700, color: "#475569", cursor: "help", marginRight: "6px" }}
                >
                  ⓘ
                </span>
              }
              headerAction={<ExpandBtn title="Bank accounts found" onClick={(e) => openPanel("spar", e)} />}
            />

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
