import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as echarts from "echarts";
import EChartCard from "./EChartCard.jsx";
import DashboardShell from "./shared/DashboardShell.jsx";
import ChartPanel from "./shared/ChartPanel.jsx";
import ExpandBtn from "./shared/ExpandBtn.jsx";
import { SidebarSelect } from "./shared/DashboardSidebar.jsx";
import { formatCodeLabel } from "../config/labels.js";
import { DASHBOARD_CONFIGS } from "../config/dashboards.js";
import {
  AXIS_TEXT,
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

let registeredBenUganda = false;

function shortProgLabel(name, idx) {
  const words = String(name || "").split(/\s+/).filter(Boolean);
  if (words.length <= 1) return String(name || `P${idx + 1}`).slice(0, 10);
  return words.map((w) => w[0]).join("").toUpperCase().slice(0, 4) || `P${idx + 1}`;
}

function BeneficiariesMap({ districtsData, loading }) {
  const boxRef = useRef(null);
  const [geoReady, setGeoReady] = useState(registeredBenUganda);

  useEffect(() => {
    if (registeredBenUganda) {
      setGeoReady(true);
      return;
    }
    let cancelled = false;
    fetch("/uganda-districts.geojson")
      .then((r) => r.json())
      .then((gj) => {
        if (cancelled) return;
        if (!echarts.getMap("uganda-districts")) {
          const filtered = {
            ...gj,
            features: (gj.features || []).filter((f) => f?.properties?.name !== "Lake Victoria"),
          };
          echarts.registerMap("uganda-districts", filtered);
        }
        registeredBenUganda = true;
        setGeoReady(true);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const items = districtsData?.items || [];
  const notRecorded = districtsData?.not_recorded_count?.value ?? 0;

  useEffect(() => {
    if (!geoReady || !boxRef.current || loading) return;
    const chart = echarts.init(boxRef.current);
    boxRef.current.__echarts_inst__ = chart;

    const maxVal = Math.max(1, ...items.map((i) => i.value ?? 0));
    const seriesData = items.map((i) => ({
      name: i.district,
      value: i.suppressed ? 1 : (i.value ?? 0),
      rawValue: fmtCell(i),
      region: formatCodeLabel(i.region),
      settlements: (i.settlements || []).map(formatCodeLabel).join(", "),
      hasRhino: (i.settlements || []).includes("RHINO_CAMP"),
    }));

    chart.setOption({
      tooltip: {
        trigger: "item",
        appendToBody: true,
        confine: false,
        formatter: (params) => {
          const d = params.data;
          if (!d) return `<b>${params.name}</b><br/>Beneficiaries: 0`;
          const rhinoNote = d.hasRhino
            ? "<br/><i>Rhino Camp spans Madi-Okollo and Terego; shown under Madi-Okollo</i>"
            : "";
          return `<b>${params.name}</b> (${d.region})<br/>Beneficiaries: <b>${d.rawValue}</b><br/>Settlements: ${d.settlements}${rhinoNote}`;
        },
      },
      visualMap: {
        type: "continuous",
        min: 0,
        max: maxVal,
        left: 4,
        bottom: 4,
        itemWidth: 10,
        itemHeight: 64,
        text: [`${maxVal}`, "0"],
        textStyle: { fontSize: 10, color: AXIS_TEXT },
        inRange: { color: ["#E2E8F0", "#A7F3D0", "#34D399", "#178559", "#065F46"] },
      },
      series: [
        {
          name: "Beneficiaries by district",
          type: "map",
          map: "uganda-districts",
          nameMap: {
            Kalanga: "Kalangala",
            Kitagwenga: "Kitagwenda",
            Rubirzi: "Rubirizi",
            "Madi Okollo": "Madi-Okollo",
          },
          roam: false,
          left: "18%",
          right: "6%",
          top: 4,
          bottom: 4,
          itemStyle: { areaColor: "#E2E8F0", borderColor: "#94A3B8", borderWidth: 0.6 },
          emphasis: { label: { show: false }, itemStyle: { areaColor: "#FCDC04" } },
          data: seriesData,
        },
      ],
    });

    const onResize = () => chart.resize();
    window.addEventListener("resize", onResize);
    window.addEventListener("ov:sidebar-settled", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("ov:sidebar-settled", onResize);
      chart.dispose();
    };
  }, [geoReady, items, loading]);

  return (
    <div className="ov-ben-map-wrap">
      {loading || !geoReady ? (
        <div className="empty-state" role="status">Loading Uganda map…</div>
      ) : (
        <div ref={boxRef} className="ov-ben-map-box" />
      )}
      <div className="ov-ben-map-foot">
        Not recorded: <strong>{notRecorded}</strong>
      </div>
    </div>
  );
}

export default function PbmsDashboard() {
  const [filtersMeta, setFiltersMeta] = useState(null);
  const [filters, setFilters] = useState({});
  const [searchQ, setSearchQ] = useState("");
  const [refreshTick, setRefreshTick] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [summary, setSummary] = useState(null);
  const [listData, setListData] = useState({ items: [], total: 0 });
  const [asOf, setAsOf] = useState(() => formatTimeHHMM(new Date()));
  const [expandedPanel, setExpandedPanel] = useState(null);
  const [selectedPerson, setSelectedPerson] = useState(null);
  const lastExpandBtnRef = useRef(null);

  useEffect(() => {
    fetchJson("/api/pbms/beneficiaries/filters")
      .then(setFiltersMeta)
      .catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    const qs = buildQuery(filters);
    const listQs = buildQuery({ ...filters, q: searchQ || undefined });

    Promise.all([
      fetchJson(`/api/pbms/beneficiaries/summary${qs}`),
      fetchJson(`/api/pbms/beneficiaries/list${listQs}`).catch((err) => {
        if (String(err.message).includes("HTTP 404")) return { items: [], total: 0, disabled: true };
        throw err;
      }),
    ])
      .then(([sumRes, listRes]) => {
        if (!cancelled) {
          setSummary(sumRes);
          setListData(listRes);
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
  }, [filters, searchQ, refreshTick]);

  const setFilter = useCallback((key, value) => {
    setFilters((prev) => {
      const next = { ...prev, [key]: value };
      if (key === "programme") next.cycle_name = "";
      if (key === "region") next.settlement = "";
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

  const settlementOptions = useMemo(() => {
    const map = filtersMeta?.settlements_by_region || {};
    if (filters.region) return map[filters.region] || [];
    const all = new Set();
    Object.values(map).forEach((arr) => arr.forEach((s) => all.add(s)));
    return Array.from(all).sort();
  }, [filtersMeta, filters.region]);

  const openPanel = (panelId, e) => {
    lastExpandBtnRef.current = e?.currentTarget || null;
    setSelectedPerson(null);
    setExpandedPanel(panelId);
  };

  const k = summary?.kpis || {};
  const journeyItems = summary?.journey || [];
  const progStatusItems = summary?.status_by_programme || [];
  const paidData = summary?.paid_vs_unpaid || {};
  const pyramidItems = summary?.who_is_covered || [];
  const distData = summary?.districts || {};
  const failureItems = summary?.failure_reasons || [];
  const listEnabled = summary?.beneficiary_list_enabled !== false && !listData?.disabled;

  const rejRate = Number(k.rejection_rate_pct?.value ?? 0);
  const covPct = Number(k.coverage_pct?.value ?? 0);

  const kpiCards = useMemo(
    () => [
      {
        tone: "sand",
        label: "Beneficiaries",
        value: fmtCell(k.beneficiaries),
        sub: "People on >=1 list",
        title: "Distinct registered refugees appearing on at least one programme list. Equals Received payment + Approved (awaiting payment) + Pending + Rejected / failed.",
        small: isSmallGroup(k.beneficiaries),
      },
      {
        tone: "olive",
        label: "Received payment",
        value: fmtCell(k.received_payment),
        sub: "Reconciled in Bridge",
        title: "Exclusive status (priority 1): beneficiaries with at least one reconciled cash disbursement (amount > 0, no reversal).",
        small: isSmallGroup(k.received_payment),
      },
      {
        tone: "emerald",
        label: "Approved",
        value: fmtCell(k.approved),
        sub: "Awaiting payment",
        title: "Exclusive status (priority 2): beneficiaries not yet paid whose most recent programme list is approved.",
        small: isSmallGroup(k.approved),
      },
      {
        tone: "amber",
        label: "Pending",
        value: fmtCell(k.pending),
        sub: "Awaiting approval",
        title: "Exclusive status (priority 3): beneficiaries not yet paid/approved whose most recent programme list is pending.",
        small: isSmallGroup(k.pending),
      },
      {
        tone: "rose",
        label: "Rejected / failed",
        value: fmtCell(k.rejected),
        sub: `${rejRate}% of beneficiaries`,
        ringPct: rejRate,
        ringColor: SEMANTIC_COLORS.reversed,
        title: "Exclusive status (priority 4): beneficiaries whose most recent list is rejected, eligibility failed, or envelope creation failed.",
        small: isSmallGroup(k.rejected),
      },
      {
        tone: "violet",
        label: "Coverage",
        value: `${covPct}%`,
        sub: `${fmtCell(k.beneficiaries)} of ${fmtCell(k.total_registered)}`,
        ringPct: covPct,
        ringColor: SEMANTIC_COLORS.shipped,
        title: "Beneficiaries as a share of all registered refugees.",
      },
    ],
    [k, rejRate, covPct]
  );

  // 1. Beneficiary journey (funnel)
  const journeyOption = useMemo(
    () => ({
      color: [
        SEMANTIC_COLORS.declared,
        SEMANTIC_COLORS.shipped,
        SEMANTIC_COLORS.entitled,
        SEMANTIC_COLORS.reconciled,
      ],
      tooltip: { trigger: "item", formatter: "{b}: {c}" },
      series: [
        {
          type: "funnel",
          left: "4%",
          right: "48%",
          top: 8,
          bottom: 8,
          minSize: "14%",
          sort: "none",
          gap: 8,
          labelLayout: { moveOverlap: "shiftY" },
          label: { show: true, position: "right", fontSize: 10.5, color: PRIMARY_INK, fontWeight: 600, formatter: "{b}: {c}" },
          data: journeyItems.map((j) => ({ name: j.stage, value: j.value ?? 0 })),
        },
      ],
    }),
    [journeyItems]
  );

  // 2. Status by programme (stacked columns)
  const progStackedOption = useMemo(
    () => ({
      color: [SEMANTIC_COLORS.reconciled, SEMANTIC_COLORS.entitled, SEMANTIC_COLORS.pending, SEMANTIC_COLORS.failed],
      tooltip: {
        trigger: "axis",
        formatter: (params) => {
          const idx = params?.[0]?.dataIndex ?? 0;
          const p = progStatusItems[idx];
          if (!p) return "";
          return `<b>${p.programme}</b><br/>` + params.map((x) => `${x.marker}${x.seriesName}: <b>${x.value}</b>`).join("<br/>");
        },
      },
      legend: { top: 0, right: 0, itemWidth: 10, itemHeight: 10, textStyle: { fontSize: 10.5, color: AXIS_TEXT } },
      grid: { left: 32, right: 10, top: 26, bottom: 24 },
      xAxis: {
        type: "category",
        data: progStatusItems.map((p, idx) => shortProgLabel(p.programme, idx)),
        axisLine: { lineStyle: { color: GRID_LINE } },
        axisLabel: { fontSize: 11, color: AXIS_TEXT, interval: 0 },
      },
      yAxis: {
        type: "value",
        splitNumber: 3,
        minInterval: 1,
        splitLine: { lineStyle: { color: GRID_LINE } },
        axisLabel: { fontSize: 11, color: AXIS_TEXT },
      },
      series: [
        { name: "Received", type: "bar", stack: "status", barMaxWidth: 26, data: progStatusItems.map((p) => p.received?.value ?? 0) },
        { name: "Approved", type: "bar", stack: "status", barMaxWidth: 26, data: progStatusItems.map((p) => p.approved?.value ?? 0) },
        { name: "Pending", type: "bar", stack: "status", barMaxWidth: 26, data: progStatusItems.map((p) => p.pending?.value ?? 0) },
        { name: "Rejected", type: "bar", stack: "status", barMaxWidth: 26, data: progStatusItems.map((p) => p.rejected?.value ?? 0) },
      ],
    }),
    [progStatusItems]
  );

  // 3. Paid vs not yet paid (ring gauge)
  const recVal = paidData.received?.value ?? 0;
  const notPaidVal = paidData.not_paid?.value ?? 0;
  const paidTot = recVal + notPaidVal;
  const paidPct = paidTot > 0 ? Number(((recVal / paidTot) * 100).toFixed(1)) : 0;

  const paidRingOption = useMemo(
    () => ({
      tooltip: {
        trigger: "item",
        formatter: () => `Received payment: ${fmtCell(paidData.received)}<br/>Not yet paid: ${fmtCell(paidData.not_paid)}`,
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
              value: paidPct,
              name: "Paid",
              title: { offsetCenter: ["0%", "38%"], fontSize: 10, color: AXIS_TEXT },
              detail: { valueAnimation: true, offsetCenter: ["0%", "-24%"], fontSize: 15, fontWeight: 800, color: PRIMARY_INK, formatter: "{value}%" },
            },
          ],
        },
      ],
    }),
    [paidData, paidPct]
  );

  // 4. Who is covered (population pyramid)
  const pyramidOption = useMemo(() => {
    const maxSide = Math.max(
      1,
      ...pyramidItems.flatMap((r) => [r.female?.value ?? 0, r.male?.value ?? 0])
    );
    return {
      color: ["#7C5CD6", "#178559"],
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        formatter: (params) =>
          `<b>${params?.[0]?.name || ""}</b><br/>` +
          params.map((p) => `${p.marker}${p.seriesName}: <b>${Math.abs(p.value)}</b>`).join("<br/>"),
      },
      legend: { top: 0, right: 0, itemWidth: 10, itemHeight: 10, textStyle: { fontSize: 10.5, color: AXIS_TEXT } },
      grid: { left: 46, right: 16, top: 24, bottom: 20 },
      xAxis: {
        type: "value",
        min: -maxSide,
        max: maxSide,
        splitNumber: 4,
        splitLine: { lineStyle: { color: GRID_LINE } },
        axisLabel: { fontSize: 10.5, color: AXIS_TEXT, formatter: (v) => Math.abs(v) },
      },
      yAxis: {
        type: "category",
        data: pyramidItems.map((r) => r.age_group),
        axisLine: { lineStyle: { color: GRID_LINE } },
        axisLabel: { fontSize: 11, color: PRIMARY_INK },
      },
      series: [
        { name: "Female", type: "bar", stack: "pop", barWidth: 10, data: pyramidItems.map((r) => -(r.female?.value ?? 0)) },
        { name: "Male", type: "bar", stack: "pop", barWidth: 10, data: pyramidItems.map((r) => r.male?.value ?? 0) },
      ],
    };
  }, [pyramidItems]);

  // 6. Why rejected or failed (thin progress bars)
  const failureOption = useMemo(() => {
    const maxF = Math.max(1, ...failureItems.map((f) => f.value ?? 0));
    return {
      tooltip: { trigger: "axis" },
      grid: { left: 120, right: 28, top: 10, bottom: 14 },
      xAxis: { type: "value", max: maxF, show: false },
      yAxis: {
        type: "category",
        inverse: true,
        data: failureItems.map((f) => formatCodeLabel(f.reason)),
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { fontSize: 11, color: PRIMARY_INK, width: 112, overflow: "truncate" },
      },
      series: [
        {
          type: "bar",
          barWidth: 10,
          showBackground: true,
          backgroundStyle: { color: "#EEF2F6", borderRadius: 6 },
          itemStyle: { color: SEMANTIC_COLORS.failed, borderRadius: 6 },
          label: { show: true, position: "right", fontSize: 11, fontWeight: 700, color: PRIMARY_INK },
          data: failureItems.map((f) => f.value ?? 0),
        },
      ],
    };
  }, [failureItems]);

  const expandedModalConfig = useMemo(() => {
    if (selectedPerson) {
      return {
        title: `Beneficiary ${selectedPerson.masked_id}`,
        subtitle: `${formatCodeLabel(selectedPerson.sex)} · Age ${selectedPerson.age_group} · ${formatCodeLabel(selectedPerson.settlement)} (${formatCodeLabel(selectedPerson.region)})`,
        columns: ["Programme", "Cycle", "Approval", "Payment", "Received (UGX)"],
        rows: (selectedPerson.history || []).map((h) => [
          h.programme,
          h.cycle_name,
          formatCodeLabel(h.approval_status),
          formatCodeLabel(h.payment_status),
          Number(h.amount_ugx || 0).toLocaleString(),
        ]),
        renderChart: null,
      };
    }
    if (!expandedPanel) return null;
    const configs = {
      journey: {
        title: "Beneficiary journey",
        option: journeyOption,
        columns: ["Stage", "People"],
        rows: journeyItems.map((j) => [j.stage, fmtCell(j)]),
      },
      statusProg: {
        title: "Status by programme",
        option: progStackedOption,
        subtitle: "Exclusive status per programme; programme totals can exceed Beneficiaries",
        columns: ["Programme", "Received", "Approved", "Pending", "Rejected", "Total"],
        rows: progStatusItems.map((p) => [p.programme, fmtCell(p.received), fmtCell(p.approved), fmtCell(p.pending), fmtCell(p.rejected), fmtCell(p.total)]),
      },
      paid: {
        title: "Paid vs not yet paid",
        option: paidRingOption,
        columns: ["Status", "People"],
        rows: [
          ["Received payment", fmtCell(paidData.received)],
          ["Not yet paid", fmtCell(paidData.not_paid)],
        ],
      },
      pyramid: {
        title: "Who is covered",
        option: pyramidOption,
        columns: ["Age group", "Female", "Male"],
        rows: pyramidItems.map((r) => [r.age_group, fmtCell(r.female), fmtCell(r.male)]),
      },
      map: {
        title: "Beneficiaries by district",
        subtitle: "Rhino Camp spans Madi-Okollo and Terego; shown under Madi-Okollo",
        option: null,
        columns: ["Region", "District / Unmatched", "Settlements", "Beneficiaries"],
        rows: [
          ...(distData.items || []).map((d) => [
            formatCodeLabel(d.region),
            d.district,
            (d.settlements || []).map(formatCodeLabel).join(", "),
            fmtCell(d),
          ]),
          ...(distData.unmapped || []).map((u) => [
            formatCodeLabel(u.region),
            `${formatCodeLabel(u.settlement)} (no polygon)`,
            formatCodeLabel(u.settlement),
            fmtCell(u),
          ]),
          ["—", "Not recorded", "—", fmtCell(distData.not_recorded_count)],
        ],
      },
      failures: {
        title: "Why rejected or failed",
        subtitle: "List entries (approval rejected, eligibility or envelope failed)",
        option: failureItems.length ? failureOption : null,
        columns: ["Reason / Status", "List entries"],
        rows: failureItems.length
          ? failureItems.map((f) => [formatCodeLabel(f.reason), fmtCell(f)])
          : [["No rejections or failures", "0"]],
      },
      list: {
        title: "Beneficiaries",
        option: null,
        columns: ["ID", "Sex", "Age", "Settlement", "Programme", "Approval", "Payment", "UGX"],
        rows: (listData.items || []).map((r) => [
          r.masked_id,
          formatCodeLabel(r.sex),
          r.age_group,
          formatCodeLabel(r.settlement),
          r.programme,
          formatCodeLabel(r.approval_status),
          formatCodeLabel(r.payment_status),
          Number(r.amount_received_ugx || 0).toLocaleString(),
        ]),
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
    selectedPerson,
    expandedPanel,
    journeyOption,
    journeyItems,
    progStackedOption,
    progStatusItems,
    paidRingOption,
    paidData,
    pyramidOption,
    pyramidItems,
    distData,
    failureItems,
    failureOption,
    listData.items,
    loading,
  ]);

  return (
    <DashboardShell
      config={DASHBOARD_CONFIGS.pbms}
      asOf={asOf}
      loading={loading}
      error={error}
      activeFilterCount={activeFilterCount}
      onClearFilters={() => {
        setFilters({});
        setSearchQ("");
      }}
      onRefresh={() => setRefreshTick((n) => n + 1)}
      kpiCards={kpiCards}
      expandedPanel={expandedModalConfig}
      onCloseExpanded={() => {
        setExpandedPanel(null);
        setSelectedPerson(null);
      }}
      returnFocusRef={lastExpandBtnRef}
      filterControls={(dispatchSide) =>
        DASHBOARD_CONFIGS.pbms.filterDefs.map((fd) => {
          const opts =
            fd.key === "cycle_name"
              ? pbmsCycles
              : fd.key === "settlement"
                ? settlementOptions
                : filtersMeta?.[fd.metaKey] || [];
          const needsLabel = fd.key !== "programme" && fd.key !== "cycle_name" && fd.key !== "age_group";
          return (
            <SidebarSelect
              key={fd.key}
              id={fd.id}
              label={fd.label}
              value={filters[fd.key] || ""}
              options={opts}
              formatOption={needsLabel ? formatCodeLabel : undefined}
              onChange={(v) => setFilter(fd.key, v)}
              onSelectOpen={() => dispatchSide({ type: "SELECT_OPEN" })}
              onSelectClose={() => dispatchSide({ type: "SELECT_CLOSE" })}
            />
          );
        })
      }
      panelsContent={
        <>
          {/* 1. Beneficiary journey (funnel) */}
          <EChartCard
            title="Beneficiary journey"
            loading={loading}
            isEmpty={!journeyItems.length}
            option={journeyOption}
            headerAction={<ExpandBtn title="Beneficiary journey" onClick={(e) => openPanel("journey", e)} />}
          />

          {/* 2. Status by programme (stacked columns) */}
          <EChartCard
            title="Status by programme"
            subtitle="Exclusive per programme; can sum > Beneficiaries"
            loading={loading}
            isEmpty={!progStatusItems.length}
            option={progStackedOption}
            headerAction={<ExpandBtn title="Status by programme" onClick={(e) => openPanel("statusProg", e)} />}
          />

          {/* 3. Paid vs not yet paid (ring gauge) */}
          <ChartPanel title="Paid vs not yet paid" onExpand={(e) => openPanel("paid", e)}>
            {loading ? (
              <div className="empty-state" role="status">Loading…</div>
            ) : !paidTot ? (
              <div className="empty-state">No beneficiaries match filters.</div>
            ) : (
              <div className="ov-legal-wrap">
                <div className="ov-legal-gauge">
                  <EChartCard title="" loading={false} isEmpty={false} option={paidRingOption} />
                </div>
                <div className="ov-pill-legend">
                  <span className="ov-pill">
                    <span className="ov-pill-dot" style={{ backgroundColor: SEMANTIC_COLORS.reconciled }} />
                    <span>Received payment</span>
                    <strong>{fmtCell(paidData.received)}</strong>
                  </span>
                  <span className="ov-pill">
                    <span className="ov-pill-dot" style={{ backgroundColor: SEMANTIC_COLORS.unknown }} />
                    <span>Not yet paid</span>
                    <strong>{fmtCell(paidData.not_paid)}</strong>
                  </span>
                </div>
              </div>
            )}
          </ChartPanel>

          {/* Tall Right Panel (29%): Beneficiaries list */}
          <ChartPanel
            title="Beneficiaries"
            subtitle={listEnabled ? `${listData.total ?? 0} masked records` : "List disabled"}
            className="ov-map-card"
            onExpand={(e) => openPanel("list", e)}
          >
            {!listEnabled ? (
              <div className="empty-state">Beneficiary list is disabled by configuration.</div>
            ) : (
              <>
                <input
                  type="search"
                  className="ov-ben-search"
                  placeholder="Search ID suffix, settlement, programme…"
                  aria-label="Search beneficiaries"
                  value={searchQ}
                  onChange={(e) => setSearchQ(e.target.value)}
                />
                {loading ? (
                  <div className="empty-state" role="status">Loading…</div>
                ) : !(listData.items || []).length ? (
                  <div className="empty-state">No beneficiaries match filters.</div>
                ) : (
                  <div className="ov-cycles-list">
                    {(listData.items || []).slice(0, 12).map((r, idx) => (
                      <button
                        type="button"
                        className="ov-ben-row"
                        key={`${r.masked_id}-${idx}`}
                        onClick={(e) => {
                          lastExpandBtnRef.current = e.currentTarget;
                          setSelectedPerson(r);
                        }}
                      >
                        <div className="ov-cycle-top">
                          <span className="ov-cycle-name">{r.masked_id} · {formatCodeLabel(r.sex)} · {r.age_group}</span>
                          <span className="ov-cycle-amt">{Number(r.amount_received_ugx || 0).toLocaleString()} UGX</span>
                        </div>
                        <div className="ov-cycle-meta">
                          <span>{formatCodeLabel(r.settlement)} · {r.programme}</span>
                          <span className="ov-cycle-chip">{formatCodeLabel(r.payment_status)}</span>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </ChartPanel>

          {/* 4. Who is covered (population pyramid) */}
          <EChartCard
            title="Who is covered"
            loading={loading}
            isEmpty={!pyramidItems.length}
            option={pyramidOption}
            headerAction={<ExpandBtn title="Who is covered" onClick={(e) => openPanel("pyramid", e)} />}
          />

          {/* 5. Beneficiaries by district (Uganda choropleth map) */}
          <ChartPanel
            title="Beneficiaries by district"
            subtitle="Rhino Camp spans Madi-Okollo and Terego; shown under Madi-Okollo"
            onExpand={(e) => openPanel("map", e)}
          >
            <BeneficiariesMap districtsData={distData} loading={loading} />
          </ChartPanel>

          {/* 6. Why rejected or failed (thin progress bars) */}
          <EChartCard
            title="Why rejected or failed"
            subtitle="List entries (rejected / failed)"
            loading={loading}
            isEmpty={!failureItems.length}
            emptyText="No rejections or failures"
            option={failureOption}
            headerAction={<ExpandBtn title="Why rejected or failed" onClick={(e) => openPanel("failures", e)} />}
          />
        </>
      }
    />
  );
}
