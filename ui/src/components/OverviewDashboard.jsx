import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import html2canvas from "html2canvas";
import EChartCard from "./EChartCard.jsx";
import UgandaMapCard from "./UgandaMapCard.jsx";
import { formatCodeLabel } from "../config/labels.js";
import { UGANDA_SILHOUETTE_PATH } from "../config/ugandaSilhouette.js";

export const CAT_PALETTE = [
  "#1F9D6B", // Emerald
  "#DC4C3E", // Coral
  "#D97706", // Amber
  "#7C5CD6", // Violet
  "#D1457F", // Rose
  "#B08B4F", // Sand
  "#6B7F2A", // Olive
  "#9E2A2B", // Crimson
];
export const NEUTRAL_SLATE = "#64748B";
const GRID_LINE = "#E5E7EB";
const AXIS_TEXT = "#4A607A";

const LEGAL_STATUS_COLORS = {
  RECOGNISED_REFUGEE: "#1F9D6B",
  ASYLUM_SEEKER_PENDING_INTERVIEW: "#D97706",
  ASYLUM_SEEKER_LODGED: "#7C5CD6",
  ASYLUM_SEEKER_PENDING_APPEAL: "#D1457F",
  UNKNOWN: NEUTRAL_SLATE,
};

function fmtCell(cell) {
  if (!cell) return "0";
  if (cell.suppressed) return `<${cell.threshold}`;
  const v = cell.value ?? 0;
  return typeof v === "number" ? v.toLocaleString() : String(v);
}

function fmtPct(cell, total) {
  if (!cell || cell.suppressed || !total) return "0.0%";
  const v = cell.value ?? 0;
  return `${((v / total) * 100).toFixed(1)}%`;
}

function pctNum(cell, total) {
  if (!cell || cell.suppressed || !total) return 0;
  return Number((((cell.value ?? 0) / total) * 100).toFixed(1));
}

function isSmallGroup(cell) {
  if (!cell) return false;
  if (cell.small_group) return true;
  const v = cell.value ?? 0;
  return v > 0 && v < 5;
}

function buildQuery(params) {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") qs.set(k, v);
  });
  const s = qs.toString();
  return s ? `?${s}` : "";
}

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} on ${url}`);
  return res.json();
}

function formatTimeHHMM(date) {
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

export default function OverviewDashboard() {
  const [filtersMeta, setFiltersMeta] = useState(null);
  const [filters, setFilters] = useState({});
  const [refreshTick, setRefreshTick] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [data, setData] = useState({});
  const [asOf, setAsOf] = useState(() => formatTimeHHMM(new Date()));
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const captureRef = useRef(null);

  useEffect(() => {
    document.title = "Registered Dashboard";
    fetchJson("/api/registry/filters")
      .then(setFiltersMeta)
      .catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    const qs = buildQuery(filters);
    const endpoints = {
      kpis: `/api/registry/kpis${qs}`,
      legalStatus: `/api/registry/charts/legal-status${qs}`,
      ageBands: `/api/registry/charts/age-bands${qs}`,
      gender: `/api/registry/charts/gender${qs}`,
      topCountries: `/api/registry/charts/top-countries${qs}`,
      districts: `/api/registry/charts/districts${qs}`,
      composition: `/api/registry/charts/composition${qs}`,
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

  const setFilter = useCallback((key, val) => {
    setFilters((prev) => ({ ...prev, [key]: val }));
  }, []);

  const toggleDistrict = useCallback((districtName) => {
    if (!districtName) {
      setFilters((prev) => ({ ...prev, district: "" }));
      return;
    }
    setFilters((prev) => ({
      ...prev,
      district: prev.district?.toLowerCase() === districtName.toLowerCase() ? "" : districtName,
    }));
  }, []);

  const activeFilterCount = useMemo(
    () => Object.values(filters).filter((v) => v !== undefined && v !== null && v !== "").length,
    [filters]
  );

  const handleBack = () => {
    if (window.history.length > 1) {
      window.history.back();
    } else {
      window.location.href = "/";
    }
  };

  const handleExportCsv = () => {
    const rows = [["Section", "Code", "Label", "Value"]];
    if (data.kpis) {
      Object.entries(data.kpis).forEach(([k, v]) => {
        rows.push(["Registry KPI", k, formatCodeLabel(k), fmtCell(v)]);
      });
    }
    ["legalStatus", "ageBands", "gender", "topCountries", "districts"].forEach((sec) => {
      (data[sec]?.items || []).forEach((it) => {
        const code = String(it.label || it.district || "");
        const label = sec === "ageBands" || sec === "districts" ? code : formatCodeLabel(code);
        rows.push([sec, code, label, fmtCell(it)]);
      });
    });
    if (data.composition) {
      const c = data.composition;
      rows.push(["Household", "hh_yes", "Part of household: Yes", fmtCell(c.hh_yes)]);
      rows.push(["Household", "hh_no", "Part of household: No", fmtCell(c.hh_no)]);
      rows.push(["Household", "hh_not_answered", "Part of household: Not answered", fmtCell(c.hh_not_answered)]);
      rows.push(["Household", "avg_hh_size", "Average household size", String(c.avg_hh_size ?? 0)]);
      rows.push(["Household", "total_hh_people", "Total people in households", fmtCell(c.total_hh_people)]);
    }
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "registered-dashboard.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleScreenshot = async () => {
    if (!captureRef.current) return;
    const canvas = await html2canvas(captureRef.current, { backgroundColor: "#f4f7fc", useCORS: true });
    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = "registered-dashboard.png";
    a.click();
  };

  const k = data.kpis || {};
  const comp = data.composition || {};
  const totalReg = k.total_registered?.value ?? 0;
  const legalItems = data.legalStatus?.items || [];
  const ageItems = data.ageBands?.items || [];
  const countryItems = data.topCountries?.items || [];
  const hhBuckets = comp.hh_size_buckets || [];
  const otherGenderCnt = k.gender_other_unknown?.value ?? 0;
  const genderRemainderTip =
    otherGenderCnt > 0
      ? `Other/unknown gender: ${otherGenderCnt} (${fmtPct(k.gender_other_unknown, totalReg)})`
      : "No other/unknown gender records";

  const kpiCards = useMemo(
    () => [
      {
        tone: "emerald",
        label: "Total Registered",
        value: fmtCell(k.total_registered),
        sub: "All registry records",
        small: isSmallGroup(k.total_registered),
      },
      {
        tone: "olive",
        label: "Active",
        value: fmtCell(k.active_count),
        sub: "Active status records",
        small: isSmallGroup(k.active_count),
      },
      {
        tone: "amber",
        label: "Men",
        value: `${k.pct_male?.value ?? 0}%`,
        sub: `${fmtCell(k.male_count)} of ${fmtCell(k.total_registered)}`,
        small: isSmallGroup(k.male_count),
        title: genderRemainderTip,
      },
      {
        tone: "violet",
        label: "Women",
        value: `${k.pct_female?.value ?? 0}%`,
        sub: `${fmtCell(k.female_count)} of ${fmtCell(k.total_registered)}`,
        small: isSmallGroup(k.female_count),
        title: genderRemainderTip,
      },
      {
        tone: "sand",
        label: "Children (<18)",
        value: fmtCell(k.children_u18),
        sub: `${fmtPct(k.children_u18, totalReg)} of registered`,
        small: isSmallGroup(k.children_u18),
      },
      {
        tone: "rose",
        label: "Persons with Disability (WG)",
        value: fmtCell(k.wg_disabilities),
        sub: `${fmtPct(k.wg_disabilities, totalReg)} of registered`,
        small: isSmallGroup(k.wg_disabilities),
      },
    ],
    [k, totalReg, genderRemainderTip]
  );

  const femaleCount = k.female_count?.value ?? 0;
  const maleCount = k.male_count?.value ?? 0;
  const genderTotal = femaleCount + maleCount;
  const femalePct = genderTotal > 0 ? ((femaleCount / genderTotal) * 100).toFixed(1) : "0.0";
  const malePct = genderTotal > 0 ? ((maleCount / genderTotal) * 100).toFixed(1) : "0.0";

  // Semantic consistency: Women = #7C5CD6 (Violet), Children = #B08B4F (Sand), Disability = #D1457F (Rose)
  const insightsData = [
    { label: "Women", cell: k.female_count, color: "#7C5CD6" },
    { label: "Children (<18)", cell: k.children_u18, color: "#B08B4F" },
    { label: "Youth (18–30)", cell: k.youth_18_30, color: "#D97706" },
    { label: "Elderly (60+)", cell: k.elderly_60_plus, color: "#6B7F2A" },
    { label: "UASC", cell: k.uasc_count, color: "#DC4C3E" },
    { label: "Disability (WG)", cell: k.wg_disabilities, color: "#D1457F" },
    { label: "Serious Medical", cell: k.medical_count, color: "#9E2A2B" },
  ];

  const hhAnswerData = [
    { name: "Yes", value: comp.hh_yes?.value ?? 0, itemStyle: { color: "#1F9D6B" } },
    { name: "No", value: comp.hh_no?.value ?? 0, itemStyle: { color: "#DC4C3E" } },
    { name: "Not answered", value: comp.hh_not_answered?.value ?? 0, itemStyle: { color: NEUTRAL_SLATE } },
  ].filter((d) => d.value > 0);

  return (
    <div className="ov-shell" ref={captureRef}>
      <aside className={`ov-sidebar ${mobileFiltersOpen ? "is-open" : ""}`} aria-label="Registry Filters Sidebar">
        <div className="ov-side-top">
          <div className="ov-side-brand">
            <img src="/uganda-flag.png" alt="Uganda flag mark" width="38" height="19" className="ov-side-flag" />
            <div>
              <div className="ov-side-title">Registry Uganda</div>
              <div className="ov-side-sub">Staff Analytics</div>
            </div>
          </div>
          <button
            type="button"
            className="ov-menu-toggle"
            aria-expanded={mobileFiltersOpen}
            aria-controls="ov-sidebar-filters"
            onClick={() => setMobileFiltersOpen((v) => !v)}
          >
            {mobileFiltersOpen ? "Close" : `Filters (${activeFilterCount})`}
          </button>
        </div>

        <section id="ov-sidebar-filters" className="ov-side-filters" aria-label="Registry Filters">
          <div className="ov-side-filters-head">
            <h2 className="ov-side-filters-title">Filters</h2>
            <span className="ov-active-chip">{activeFilterCount} filters active</span>
          </div>

          <div className="ov-side-filter-stack">
            <OvSelect id="ov-legal" label="Legal status" value={filters.legal_status || ""} options={filtersMeta?.legal_status || []} onChange={(v) => setFilter("legal_status", v)} />
            <OvSelect id="ov-origin" label="Country of origin" value={filters.country_of_origin || ""} options={filtersMeta?.country_of_origin || []} onChange={(v) => setFilter("country_of_origin", v)} />
            <OvSelect id="ov-gender" label="Gender" value={filters.gender || ""} options={filtersMeta?.gender || []} onChange={(v) => setFilter("gender", v)} />
            <OvSelect id="ov-uasc" label="UASC status" value={filters.uasc_status || ""} options={filtersMeta?.uasc_status || []} onChange={(v) => setFilter("uasc_status", v)} />
            <OvSelect id="ov-hh" label="Part of household" value={filters.has_household || ""} options={filtersMeta?.has_household || []} onChange={(v) => setFilter("has_household", v)} />
            <OvSelect id="ov-rec" label="Record status" value={filters.record_status || ""} options={filtersMeta?.record_status || []} onChange={(v) => setFilter("record_status", v)} />
          </div>

          <div className="ov-side-filter-actions">
            <button type="button" className="ov-btn-side-clear" onClick={() => setFilters({})}>
              Clear
            </button>
            <button type="button" className="ov-btn-primary" onClick={() => setRefreshTick((n) => n + 1)}>
              Refresh
            </button>
          </div>
        </section>

        <div className="ov-side-bottom">
          <div className="ov-side-card">
            <svg viewBox="0 0 64 68" className="ov-uganda-svg" aria-hidden="true">
              <path d={UGANDA_SILHOUETTE_PATH} fill="currentColor" />
            </svg>
            <div className="ov-side-card-text">
              Uganda Refugee Registry · More data. Better decisions.
            </div>
          </div>
          <div className="ov-side-meta">Data as of {asOf} · Fictional demo data</div>
          <span className="ov-role-chip">Staff Registrar</span>
        </div>
      </aside>

      <div className="ov-main-wrap">
        <header className="ov-header">
          <img
            src="/uganda-flag-ribbon.png"
            alt="Waving Uganda flag ribbon"
            width="654"
            height="192"
            className="ov-header-ribbon"
          />
          <div className="ov-header-row">
            <div className="ov-header-left">
              <h1 className="ov-header-title">Registered Dashboard</h1>
              <p className="ov-header-sub">
                Uganda Refugee Registry &amp; Protection Analytics
              </p>
            </div>
            <div className="ov-header-actions">
              <button type="button" className="ov-btn" onClick={handleBack} aria-label="Back">
                ← Back
              </button>
              <button type="button" className="ov-btn" onClick={handleExportCsv} aria-label="Export CSV">
                Export CSV
              </button>
              <button type="button" className="ov-btn" onClick={handleScreenshot} aria-label="Take Screenshot">
                Screenshot
              </button>
            </div>
          </div>
        </header>
        <div className="ov-uganda-stripe" aria-hidden="true">
          <span className="s-black" />
          <span className="s-gold" />
          <span className="s-red" />
        </div>

        <main className="ov-content">
          {error && (
            <div className="ov-error" role="alert">
              {error}
            </div>
          )}

          <section className="ov-kpi-grid" aria-label="Key Performance Indicators">
            {kpiCards.map((c) => (
              <article className={`ov-kpi ov-kpi--${c.tone}`} key={c.label} title={c.title || undefined}>
                <div className="ov-kpi-top">
                  <span className="ov-kpi-label">{c.label}</span>
                  {c.small && <span className="ov-small-flag" title="Small group under 5">&lt;5</span>}
                </div>
                <div className="ov-kpi-value">{loading ? "…" : c.value}</div>
                <div className="ov-kpi-sub">{c.sub}</div>
              </article>
            ))}
          </section>

          <div className="ov-rows-grid">
            {/* Column 1-3, Row 1 */}
            <EChartCard
              title="Legal Status"
              loading={loading}
              isEmpty={!legalItems.length}
              option={{
                tooltip: { trigger: "item", formatter: "{b}: {c} ({d}%)" },
                legend: {
                  bottom: 0,
                  left: "center",
                  itemWidth: 10,
                  itemHeight: 10,
                  itemGap: 10,
                  textStyle: { fontSize: 12, color: "#173456" },
                },
                series: [
                  {
                    type: "pie",
                    center: ["50%", "36%"],
                    radius: ["36%", "58%"],
                    label: { show: false },
                    labelLine: { show: false },
                    data: legalItems.map((i, idx) => ({
                      name: formatCodeLabel(i.label),
                      value: i.value ?? 0,
                      itemStyle: {
                        color: LEGAL_STATUS_COLORS[i.label] || CAT_PALETTE[idx % CAT_PALETTE.length],
                      },
                    })),
                  },
                ],
              }}
            />

            <EChartCard
              title="Age Distribution"
              loading={loading}
              isEmpty={!ageItems.length}
              option={{
                color: ["#DC4C3E"],
                tooltip: { trigger: "axis" },
                grid: { left: 36, right: 12, top: 24, bottom: 26 },
                xAxis: {
                  type: "category",
                  data: ageItems.map((i) => i.label),
                  axisLine: { lineStyle: { color: GRID_LINE } },
                  axisTick: { show: false },
                  axisLabel: { interval: 0, fontSize: 12, color: AXIS_TEXT },
                },
                yAxis: {
                  type: "value",
                  minInterval: 1,
                  splitLine: { lineStyle: { color: GRID_LINE } },
                  axisLabel: { fontSize: 12, color: AXIS_TEXT },
                },
                series: [
                  {
                    type: "bar",
                    barMaxWidth: 22,
                    itemStyle: { borderRadius: [4, 4, 0, 0] },
                    data: ageItems.map((i) => i.value ?? 0),
                    label: { show: true, position: "top", color: "#173456", fontSize: 12, fontWeight: 700 },
                  },
                ],
              }}
            />

            <EChartCard
              title="Registry insights, % of registered"
              loading={loading}
              isEmpty={!totalReg}
              option={{
                tooltip: {
                  trigger: "axis",
                  axisPointer: { type: "shadow" },
                  formatter: (params) => {
                    const p = params?.[0];
                    if (!p) return "";
                    const row = insightsData[p.dataIndex];
                    const cnt = fmtCell(row?.cell);
                    const flag = isSmallGroup(row?.cell) ? " (<5)" : "";
                    return `${p.name}: ${p.value}% (${cnt}${flag})`;
                  },
                },
                grid: { left: 102, right: 48, top: 8, bottom: 22 },
                xAxis: {
                  type: "value",
                  max: 100,
                  interval: 50,
                  splitLine: { lineStyle: { color: GRID_LINE } },
                  axisLabel: { formatter: "{value}%", fontSize: 12, color: AXIS_TEXT },
                },
                yAxis: {
                  type: "category",
                  inverse: true,
                  axisLine: { show: false },
                  axisTick: { show: false },
                  data: insightsData.map((r) => r.label),
                  axisLabel: { fontSize: 12, color: "#173456" },
                },
                series: [
                  {
                    type: "bar",
                    barMaxWidth: 16,
                    itemStyle: { borderRadius: [0, 4, 4, 0] },
                    data: insightsData.map((r) => ({
                      value: pctNum(r.cell, totalReg),
                      itemStyle: { color: r.color },
                    })),
                    label: {
                      show: true,
                      position: "right",
                      color: "#173456",
                      fontSize: 12,
                      fontWeight: 700,
                      formatter: (p) => {
                        const row = insightsData[p.dataIndex];
                        return isSmallGroup(row?.cell) ? `${p.value}% (<5)` : `${p.value}%`;
                      },
                    },
                  },
                ],
              }}
            />

            {/* Column 4, Rows 1-2: 29% Wide Uganda Map */}
            <UgandaMapCard
              districtsData={data.districts}
              selectedDistrict={filters.district || ""}
              onSelectDistrict={toggleDistrict}
              loading={loading}
            />

            {/* Column 1-3, Row 2 */}
            <section className="ov-card ov-hh-panel" aria-label="Household Composition">
              <div className="ov-card-head">
                <h3>Household Composition</h3>
                <div className="ov-hh-chips">
                  <span className="ov-hh-chip">Avg {comp.avg_hh_size ? Number(comp.avg_hh_size).toFixed(1) : "—"}</span>
                  <span className="ov-hh-chip">People {fmtCell(comp.total_hh_people)}</span>
                </div>
              </div>
              <div className="ov-hh-charts">
                <EChartCard
                  title=""
                  loading={loading}
                  isEmpty={!hhAnswerData.length}
                  option={{
                    tooltip: { trigger: "item", formatter: "{b}: {c} ({d}%)" },
                    legend: {
                      bottom: 0,
                      left: "center",
                      itemWidth: 9,
                      itemHeight: 9,
                      itemGap: 8,
                      textStyle: { fontSize: 12, color: "#173456" },
                    },
                    series: [
                      {
                        type: "pie",
                        center: ["50%", "36%"],
                        radius: ["36%", "58%"],
                        label: { show: false },
                        data: hhAnswerData,
                      },
                    ],
                  }}
                />
                <EChartCard
                  title=""
                  loading={loading}
                  isEmpty={!hhBuckets.length}
                  option={{
                    color: ["#7C5CD6"],
                    tooltip: {
                      trigger: "axis",
                      formatter: (params) => {
                        const p = params?.[0];
                        if (!p) return "";
                        const b = hhBuckets[p.dataIndex];
                        return `Size ${p.name}: ${p.value}${isSmallGroup(b) ? " (<5)" : ""}`;
                      },
                    },
                    grid: { left: 28, right: 6, top: 20, bottom: 22 },
                    xAxis: {
                      type: "category",
                      axisLine: { lineStyle: { color: GRID_LINE } },
                      axisTick: { show: false },
                      data: hhBuckets.map((b) => b.label),
                      axisLabel: { interval: 0, fontSize: 12, color: AXIS_TEXT },
                    },
                    yAxis: {
                      type: "value",
                      minInterval: 1,
                      splitLine: { lineStyle: { color: GRID_LINE } },
                      axisLabel: { fontSize: 12, color: AXIS_TEXT },
                    },
                    series: [
                      {
                        type: "bar",
                        barMaxWidth: 16,
                        itemStyle: { borderRadius: [4, 4, 0, 0] },
                        data: hhBuckets.map((b) => b.value ?? 0),
                        label: {
                          show: true,
                          position: "top",
                          color: "#173456",
                          fontSize: 12,
                          fontWeight: 700,
                          formatter: (p) => {
                            const b = hhBuckets[p.dataIndex];
                            return isSmallGroup(b) ? `${p.value}*` : `${p.value}`;
                          },
                        },
                      },
                    ],
                  }}
                />
              </div>
            </section>

            <EChartCard
              title="Country of Origin"
              loading={loading}
              isEmpty={!countryItems.length}
              option={{
                tooltip: { trigger: "axis" },
                grid: { left: 96, right: 32, top: 8, bottom: 20 },
                xAxis: {
                  type: "value",
                  minInterval: 1,
                  splitLine: { lineStyle: { color: GRID_LINE } },
                  axisLabel: { fontSize: 12, color: AXIS_TEXT },
                },
                yAxis: {
                  type: "category",
                  inverse: true,
                  axisLine: { show: false },
                  axisTick: { show: false },
                  data: countryItems.map((i) => formatCodeLabel(i.label)),
                  axisLabel: { fontSize: 12, color: "#173456" },
                },
                series: [
                  {
                    type: "bar",
                    barMaxWidth: 16,
                    itemStyle: { borderRadius: [0, 4, 4, 0] },
                    data: countryItems.map((i) => ({
                      value: i.value ?? 0,
                      itemStyle: { color: i.label === "UNKNOWN" ? NEUTRAL_SLATE : "#B08B4F" },
                    })),
                    label: { show: true, position: "right", color: "#173456", fontSize: 12, fontWeight: 700 },
                  },
                ],
              }}
            />

            <section className="ov-card" aria-label="Gender and Age Profile">
              <h3>Gender &amp; Age Profile</h3>
              <div className="ov-split-wrap">
                <div className="ov-split-labels">
                  <span>Women {femalePct}% ({fmtCell(k.female_count)})</span>
                  <span>Men {malePct}% ({fmtCell(k.male_count)})</span>
                </div>
                <div className="ov-split-bar" role="img" aria-label={`Women ${femalePct} percent, Men ${malePct} percent`}>
                  <div className="ov-split-f" style={{ width: `${femalePct}%` }} />
                  <div className="ov-split-m" style={{ width: `${malePct}%` }} />
                </div>
              </div>
              <table className="ov-age-table">
                <thead>
                  <tr>
                    <th>Age</th>
                    <th>F</th>
                    <th>M</th>
                    <th>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {ageItems.map((b) => (
                    <tr key={b.label}>
                      <td>{b.label}</td>
                      <td>{fmtCell(b.female)}</td>
                      <td>{fmtCell(b.male)}</td>
                      <td><strong>{fmtCell(b)}</strong></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </div>

          <footer className="ov-footer">
            Goal: Aggregates only (no names, internal/functional IDs, or account numbers) · Groups under 5 flagged (&lt;5) · Fictional demo data · Boundaries: geoBoundaries gbOpen UGA (CC BY 4.0) · Data as of {asOf}
          </footer>
        </main>
      </div>
    </div>
  );
}

function OvSelect({ id, label, value, options, onChange }) {
  return (
    <div className="ov-filter-field">
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">All</option>
        {options.map((opt) => (
          <option key={opt} value={opt}>
            {formatCodeLabel(opt)}
          </option>
        ))}
      </select>
    </div>
  );
}
