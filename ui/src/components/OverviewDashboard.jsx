import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import html2canvas from "html2canvas";
import EChartCard from "./EChartCard.jsx";
import UgandaMapCard from "./UgandaMapCard.jsx";
import { NAV_URLS } from "../config/nav.js";
import { formatCodeLabel } from "../config/labels.js";
import { UGANDA_SILHOUETTE_PATH } from "../config/ugandaSilhouette.js";

const CAT_PALETTE = ["#1764c0", "#059669", "#d97706", "#6d28d9", "#0891b2", "#dc2626", "#ca8a04"];

function fmtCell(cell) {
  if (!cell) return "0";
  if (cell.suppressed) return `<${cell.threshold}`;
  const v = cell.value ?? 0;
  return typeof v === "number" ? v.toLocaleString() : String(v);
}

function fmtPct(cell, total) {
  if (!cell || cell.suppressed || !total) return "0%";
  const v = cell.value ?? 0;
  return `${((v / total) * 100).toFixed(1)}%`;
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
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const captureRef = useRef(null);

  useEffect(() => {
    document.title = "Refugee Management System";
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

  const handleBack = () => {
    if (window.history.length > 1) {
      window.history.back();
    } else {
      window.location.href = NAV_URLS.portal;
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
    a.download = "refugee-registry-overview.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleScreenshot = async () => {
    if (!captureRef.current) return;
    const canvas = await html2canvas(captureRef.current, { backgroundColor: "#f4f7fc", useCORS: true });
    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = "refugee-registry-overview.png";
    a.click();
  };

  const k = data.kpis || {};
  const comp = data.composition || {};
  const totalReg = k.total_registered?.value ?? 0;
  const legalItems = data.legalStatus?.items || [];
  const ageItems = data.ageBands?.items || [];
  const genderItems = data.gender?.items || [];
  const countryItems = data.topCountries?.items || [];

  const kpiCards = useMemo(
    () => [
      {
        tone: "blue",
        label: "Total Registered",
        value: fmtCell(k.total_registered),
        sub: "All registry records",
        small: isSmallGroup(k.total_registered),
      },
      {
        tone: "cyan",
        label: "Active",
        value: fmtCell(k.active_count),
        sub: "Active status records",
        small: isSmallGroup(k.active_count),
      },
      {
        tone: "green",
        label: "Women",
        value: `${k.pct_female?.value ?? 0}%`,
        sub: `${fmtCell(k.female_count)} of ${fmtCell(k.total_registered)}`,
        small: isSmallGroup(k.female_count),
      },
      {
        tone: "purple",
        label: "Children (<18)",
        value: fmtCell(k.children_u18),
        sub: `${fmtPct(k.children_u18, totalReg)} of registered`,
        small: isSmallGroup(k.children_u18),
      },
      {
        tone: "orange",
        label: "UASC / Serious Medical",
        value: fmtCell(k.uasc_or_medical),
        sub: `${fmtCell(k.uasc_count)} UASC · ${fmtCell(k.medical_count)} medical`,
        small: isSmallGroup(k.uasc_or_medical) || isSmallGroup(k.medical_count),
      },
      {
        tone: "red",
        label: "Persons with Disability (WG)",
        value: fmtCell(k.wg_disabilities),
        sub: "Washington Group difficulty",
        small: isSmallGroup(k.wg_disabilities),
      },
    ],
    [k, totalReg]
  );

  const femaleCount = k.female_count?.value ?? 0;
  const maleCount = k.male_count?.value ?? 0;
  const genderTotal = femaleCount + maleCount;
  const femalePct = genderTotal > 0 ? Math.round((femaleCount / genderTotal) * 100) : 0;
  const malePct = genderTotal > 0 ? 100 - femalePct : 0;

  const insightsRows = [
    { label: "Women", cell: k.female_count },
    { label: "Children (<18)", cell: k.children_u18 },
    { label: "Youth (18–30)", cell: k.youth_18_30 },
    { label: "Elderly (60+)", cell: k.elderly_60_plus },
    { label: "Unaccompanied / Separated", cell: k.uasc_count },
    { label: "With Disability (WG)", cell: k.wg_disabilities },
    { label: "Serious Medical", cell: k.medical_count },
  ];

  return (
    <div className="ov-shell" ref={captureRef}>
      <aside className={`ov-sidebar ${mobileMenuOpen ? "is-open" : ""}`} aria-label="Primary Navigation">
        <div className="ov-side-top">
          <div className="ov-side-brand">
            <img src="/uganda-flag.png" alt="Uganda flag mark" width="38" height="19" className="ov-side-flag" />
            <div>
              <div className="ov-side-title">RMS Uganda</div>
              <div className="ov-side-sub">Staff Analytics</div>
            </div>
          </div>
          <button
            type="button"
            className="ov-menu-toggle"
            aria-expanded={mobileMenuOpen}
            aria-controls="ov-primary-nav"
            onClick={() => setMobileMenuOpen((v) => !v)}
          >
            {mobileMenuOpen ? "Close" : "Menu"}
          </button>
        </div>

        <nav id="ov-primary-nav" className="ov-nav">
          <a className="ov-nav-item is-active" href={NAV_URLS.home} aria-current="page">
            Home
          </a>
          <a className="ov-nav-item" href={NAV_URLS.registry} target="_blank" rel="noopener">
            Registry
          </a>
          <a className="ov-nav-item" href={NAV_URLS.newRegistration} target="_blank" rel="noopener">
            New registration
          </a>
          <a className="ov-nav-item" href={NAV_URLS.pbms} target="_blank" rel="noopener">
            PBMS dashboard
          </a>
          <a className="ov-nav-item" href={NAV_URLS.portal} target="_blank" rel="noopener">
            Staff Portal
          </a>
          <button type="button" className="ov-nav-item is-disabled" disabled aria-disabled="true">
            <span>Reports</span>
            <span className="ov-soon-badge">Coming soon</span>
          </button>
        </nav>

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
            src="/uganda-flag-banner.png"
            alt="Waving Uganda flag banner"
            width="677"
            height="220"
            className="ov-header-ribbon"
          />
          <div className="ov-header-row">
            <div className="ov-header-left">
              <h1 className="ov-header-title">Refugee Management System</h1>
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

          <section className="ov-filter-bar" aria-label="Registry Filters">
            <div className="ov-filter-grid">
              <OvSelect id="ov-legal" label="Legal status" value={filters.legal_status || ""} options={filtersMeta?.legal_status || []} onChange={(v) => setFilter("legal_status", v)} />
              <OvSelect id="ov-origin" label="Country of origin" value={filters.country_of_origin || ""} options={filtersMeta?.country_of_origin || []} onChange={(v) => setFilter("country_of_origin", v)} />
              <OvSelect id="ov-gender" label="Gender" value={filters.gender || ""} options={filtersMeta?.gender || []} onChange={(v) => setFilter("gender", v)} />
              <OvSelect id="ov-uasc" label="UASC status" value={filters.uasc_status || ""} options={filtersMeta?.uasc_status || []} onChange={(v) => setFilter("uasc_status", v)} />
              <OvSelect id="ov-hh" label="Part of household" value={filters.has_household || ""} options={filtersMeta?.has_household || []} onChange={(v) => setFilter("has_household", v)} />
              <OvSelect id="ov-rec" label="Record status" value={filters.record_status || ""} options={filtersMeta?.record_status || []} onChange={(v) => setFilter("record_status", v)} />
            </div>
            <div className="ov-filter-actions">
              <button type="button" className="ov-btn-secondary" onClick={() => setFilters({})}>
                Clear
              </button>
              <button type="button" className="ov-btn-primary" onClick={() => setRefreshTick((n) => n + 1)}>
                Refresh
              </button>
            </div>
          </section>

          <section className="ov-kpi-grid" aria-label="Key Performance Indicators">
            {kpiCards.map((c) => (
              <article className={`ov-kpi ov-kpi--${c.tone}`} key={c.label}>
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
            {/* ROW 2: Legal Status | Age Distribution | Uganda Map | Registry Insights */}
            <EChartCard
              title="Legal Status"
              loading={loading}
              isEmpty={!legalItems.length}
              option={{
                color: CAT_PALETTE,
                tooltip: { trigger: "item", formatter: "{b}: {c} ({d}%)" },
                legend: {
                  bottom: 0,
                  left: "center",
                  itemWidth: 10,
                  itemHeight: 10,
                  textStyle: { fontSize: 12, color: "#173456" },
                },
                series: [
                  {
                    type: "pie",
                    center: ["50%", "40%"],
                    radius: ["38%", "64%"],
                    label: { show: false },
                    labelLine: { show: false },
                    data: legalItems.map((i) => ({
                      name: formatCodeLabel(i.label),
                      value: i.value ?? 0,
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
                color: [CAT_PALETTE[0]],
                tooltip: { trigger: "axis" },
                grid: { left: 34, right: 12, top: 22, bottom: 24 },
                xAxis: {
                  type: "category",
                  data: ageItems.map((i) => i.label),
                  axisLabel: { interval: 0, fontSize: 12, color: "#173456" },
                },
                yAxis: {
                  type: "value",
                  minInterval: 1,
                  axisLabel: { fontSize: 12, color: "#4a607a" },
                },
                series: [
                  {
                    type: "bar",
                    barMaxWidth: 28,
                    data: ageItems.map((i) => i.value ?? 0),
                    label: { show: true, position: "top", color: "#173456", fontSize: 12, fontWeight: 700 },
                  },
                ],
              }}
            />

            <UgandaMapCard
              districtsData={data.districts}
              selectedDistrict={filters.district || ""}
              onSelectDistrict={toggleDistrict}
              loading={loading}
            />

            <section className="ov-card" aria-label="Registry Insights">
              <h3>Registry Insights</h3>
              <ul className="ov-kv-list">
                {insightsRows.map((row) => (
                  <li className="ov-kv-row" key={row.label}>
                    <span>{row.label}</span>
                    <strong>
                      {fmtCell(row.cell)}{" "}
                      <span className="ov-pct">({fmtPct(row.cell, totalReg)})</span>
                      {isSmallGroup(row.cell) && <span className="ov-small-flag">&lt;5</span>}
                    </strong>
                  </li>
                ))}
              </ul>
            </section>

            {/* ROW 3: Household Composition | Alerts & Follow-up | Country of Origin | Gender & Age Profile */}
            <section className="ov-card" aria-label="Household Composition">
              <h3>Household Composition</h3>
              <ul className="ov-kv-list">
                <li className="ov-kv-row">
                  <span>Part of household: Yes</span>
                  <strong>
                    {fmtCell(comp.hh_yes)}
                    {isSmallGroup(comp.hh_yes) && <span className="ov-small-flag">&lt;5</span>}
                  </strong>
                </li>
                <li className="ov-kv-row">
                  <span>Part of household: No</span>
                  <strong>
                    {fmtCell(comp.hh_no)}
                    {isSmallGroup(comp.hh_no) && <span className="ov-small-flag">&lt;5</span>}
                  </strong>
                </li>
                <li className="ov-kv-row">
                  <span>Part of household: Not answered</span>
                  <strong>{fmtCell(comp.hh_not_answered)}</strong>
                </li>
                <li className="ov-kv-row ov-kv-divider">
                  <span>Avg household size (Yes)</span>
                  <strong>{comp.avg_hh_size ? Number(comp.avg_hh_size).toFixed(1) : "—"}</strong>
                </li>
                <li className="ov-kv-row">
                  <span>Total people in households</span>
                  <strong>
                    {fmtCell(comp.total_hh_people)}
                    {isSmallGroup(comp.total_hh_people) && <span className="ov-small-flag">&lt;5</span>}
                  </strong>
                </li>
              </ul>
            </section>

            <section className="ov-card" aria-label="Alerts and Follow-up">
              <h3>Alerts &amp; Follow-up</h3>
              <ul className="ov-kv-list">
                <li className="ov-kv-row">
                  <span>UASC (Unaccompanied / Separated)</span>
                  <strong>
                    {fmtCell(k.uasc_count)}
                    {isSmallGroup(k.uasc_count) && <span className="ov-small-flag">&lt;5</span>}
                  </strong>
                </li>
                <li className="ov-kv-row">
                  <span>Asylum claims awaiting decision</span>
                  <strong>
                    {fmtCell(comp.asylum_awaiting)}
                    {isSmallGroup(comp.asylum_awaiting) && <span className="ov-small-flag">&lt;5</span>}
                  </strong>
                </li>
                <li className="ov-kv-row">
                  <span>Washington Group difficulty</span>
                  <strong>
                    {fmtCell(k.wg_disabilities)}
                    {isSmallGroup(k.wg_disabilities) && <span className="ov-small-flag">&lt;5</span>}
                  </strong>
                </li>
                <li className="ov-kv-row">
                  <span>Serious medical condition</span>
                  <strong>
                    {fmtCell(comp.serious_medical)}
                    {isSmallGroup(comp.serious_medical) && <span className="ov-small-flag">&lt;5</span>}
                  </strong>
                </li>
              </ul>
            </section>

            <EChartCard
              title="Country of Origin"
              loading={loading}
              isEmpty={!countryItems.length}
              option={{
                color: [CAT_PALETTE[0]],
                tooltip: { trigger: "axis" },
                grid: { left: 96, right: 28, top: 8, bottom: 18 },
                xAxis: {
                  type: "value",
                  minInterval: 1,
                  axisLabel: { fontSize: 12, color: "#4a607a" },
                },
                yAxis: {
                  type: "category",
                  inverse: true,
                  data: countryItems.map((i) => formatCodeLabel(i.label)),
                  axisLabel: { fontSize: 12, color: "#173456" },
                },
                series: [
                  {
                    type: "bar",
                    barMaxWidth: 16,
                    data: countryItems.map((i) => i.value ?? 0),
                    label: { show: true, position: "right", color: "#173456", fontSize: 12, fontWeight: 700 },
                  },
                ],
              }}
            />

            <section className="ov-card" aria-label="Gender and Age Profile">
              <h3>Gender &amp; Age Profile</h3>
              <div className="ov-split-wrap">
                <div className="ov-split-labels">
                  <span>Female {femalePct}% ({fmtCell(k.female_count)})</span>
                  <span>Male {malePct}% ({fmtCell(k.male_count)})</span>
                </div>
                <div className="ov-split-bar" role="img" aria-label={`Female ${femalePct} percent, Male ${malePct} percent`}>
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
