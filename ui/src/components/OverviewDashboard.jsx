import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import html2canvas from "html2canvas";
import EChartCard from "./EChartCard.jsx";
import UgandaMapCard from "./UgandaMapCard.jsx";
import { NAV_URLS } from "../config/nav.js";

const CAT_PALETTE = ["#1764c0", "#059669", "#d97706", "#6d28d9", "#0891b2", "#dc2626", "#ca8a04"];

function fmtCell(cell) {
  if (!cell) return "0";
  if (cell.suppressed) return `<${cell.threshold}`;
  const v = cell.value ?? 0;
  return typeof v === "number" ? v.toLocaleString() : String(v);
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

export default function OverviewDashboard() {
  const [filtersMeta, setFiltersMeta] = useState(null);
  const [filters, setFilters] = useState({});
  const [refreshTick, setRefreshTick] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [data, setData] = useState({});
  const captureRef = useRef(null);

  useEffect(() => {
    document.title = "Refugee Management Overview";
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
      pbmsKpis: "/api/pbms/kpis",
      cycleBreakdown: "/api/pbms/charts/cycle-breakdown",
    };

    Promise.all(Object.entries(endpoints).map(async ([k, url]) => [k, await fetchJson(url)]))
      .then((entries) => {
        if (!cancelled) setData(Object.fromEntries(entries));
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
    const rows = [["Section", "Label", "Value"]];
    if (data.kpis) {
      Object.entries(data.kpis).forEach(([k, v]) => rows.push(["Registry KPI", k, fmtCell(v)]));
    }
    if (data.pbmsKpis) {
      Object.entries(data.pbmsKpis).forEach(([k, v]) => rows.push(["PBMS KPI", k, fmtCell(v)]));
    }
    ["legalStatus", "ageBands", "gender", "topCountries", "districts"].forEach((sec) => {
      (data[sec]?.items || []).forEach((it) => {
        rows.push([sec, String(it.label || it.district || ""), fmtCell(it)]);
      });
    });
    (data.cycleBreakdown?.items || []).forEach((it) => {
      rows.push(["PBMS Cycle", it.label, `${fmtCell(it.entitled)} entitled / ${it.total_fund} UGX`]);
    });
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "refugee-management-overview.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleScreenshot = async () => {
    if (!captureRef.current) return;
    const canvas = await html2canvas(captureRef.current, { backgroundColor: "#f4f7fc", useCORS: true });
    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = "refugee-management-overview.png";
    a.click();
  };

  const k = data.kpis || {};
  const pk = data.pbmsKpis || {};
  const comp = data.composition || {};
  const legalItems = data.legalStatus?.items || [];
  const ageItems = data.ageBands?.items || [];
  const genderItems = data.gender?.items || [];
  const countryItems = data.topCountries?.items || [];
  const cycleItems = data.cycleBreakdown?.items || [];

  const kpiCards = useMemo(
    () => [
      {
        tone: "blue",
        label: "Total Registered",
        value: fmtCell(k.total_registered),
        sub: `${fmtCell(k.active_count)} active in registry`,
        small: isSmallGroup(k.total_registered),
      },
      {
        tone: "green",
        label: "Female Refugees",
        value: `${k.pct_female?.value ?? 0}%`,
        sub: `${fmtCell(k.female_count)} female records`,
        small: isSmallGroup(k.female_count),
      },
      {
        tone: "purple",
        label: "Children (<18)",
        value: fmtCell(k.children_u18),
        sub: "Derived from birth_date",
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
        label: "WG Disabilities",
        value: fmtCell(k.wg_disabilities),
        sub: "Washington Group difficulty",
        small: isSmallGroup(k.wg_disabilities),
      },
      {
        tone: "cyan",
        label: "People Entitled (PBMS)",
        value: fmtCell(pk.distinct_people_entitled),
        sub: `${fmtCell(pk.programmes)} programmes · ${fmtCell(pk.total_fund_ugx)} UGX`,
        small: false,
      },
    ],
    [k, pk]
  );

  return (
    <div className="ov-shell" ref={captureRef}>
      <aside className="ov-sidebar" aria-label="Primary Navigation">
        <div className="ov-side-brand">
          <img src="/uganda-flag.png" alt="Uganda flag mark" width="38" height="19" className="ov-side-flag" />
          <div>
            <div className="ov-side-title">RMS Uganda</div>
            <div className="ov-side-sub">Staff Analytics</div>
          </div>
        </div>

        <nav className="ov-nav">
          <a className="ov-nav-item is-active" href={NAV_URLS.home} aria-current="page">
            Home
          </a>
          <a className="ov-nav-item" href={NAV_URLS.individuals}>
            Individuals
          </a>
          <a className="ov-nav-item" href={NAV_URLS.programmes}>
            Programmes
          </a>
          <a className="ov-nav-item" href={NAV_URLS.payments}>
            Payments
          </a>
          <button type="button" className="ov-nav-item is-disabled" disabled aria-disabled="true">
            <span>Reports</span>
            <span className="ov-soon-badge">Coming soon</span>
          </button>
        </nav>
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
          <div className="ov-header-left">
            <h1 className="ov-header-title">Refugee Management System</h1>
            <p className="ov-header-sub">
              Uganda Refugee Registry, Protection &amp; Programme Disbursements Overview
            </p>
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
              <OvSelect id="ov-legal" label="Legal Status" value={filters.legal_status || ""} options={filtersMeta?.legal_status || []} onChange={(v) => setFilter("legal_status", v)} />
              <OvSelect id="ov-origin" label="Country of Origin" value={filters.country_of_origin || ""} options={filtersMeta?.country_of_origin || []} onChange={(v) => setFilter("country_of_origin", v)} />
              <OvSelect id="ov-gender" label="Gender" value={filters.gender || ""} options={filtersMeta?.gender || []} onChange={(v) => setFilter("gender", v)} />
              <OvSelect id="ov-uasc" label="UASC Status" value={filters.uasc_status || ""} options={filtersMeta?.uasc_status || []} onChange={(v) => setFilter("uasc_status", v)} />
              <OvSelect id="ov-hh" label="Part of Household" value={filters.has_household || ""} options={filtersMeta?.has_household || []} onChange={(v) => setFilter("has_household", v)} />
              <OvSelect id="ov-rec" label="Record Status" value={filters.record_status || ""} options={filtersMeta?.record_status || []} onChange={(v) => setFilter("record_status", v)} />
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

          <div className="ov-panels-grid">
            <EChartCard
              title="Legal Status Breakdown"
              loading={loading}
              isEmpty={!legalItems.length}
              option={{
                color: CAT_PALETTE,
                tooltip: { trigger: "item", formatter: "{b}: {c} ({d}%)" },
                legend: { bottom: 0, type: "scroll" },
                series: [
                  {
                    type: "pie",
                    radius: ["42%", "66%"],
                    label: { show: true, formatter: "{b}: {c} ({d}%)", fontSize: 11 },
                    data: legalItems.map((i) => ({ name: i.label, value: i.value ?? 0 })),
                  },
                ],
              }}
            />

            <EChartCard
              title="Age Distribution (from birth_date)"
              loading={loading}
              isEmpty={!ageItems.length}
              option={{
                color: [CAT_PALETTE[0]],
                tooltip: { trigger: "axis" },
                grid: { left: 42, right: 20, top: 24, bottom: 32 },
                xAxis: { type: "category", data: ageItems.map((i) => i.label) },
                yAxis: { type: "value" },
                series: [
                  {
                    type: "bar",
                    data: ageItems.map((i) => i.value ?? 0),
                    label: { show: true, position: "top", color: "#173456", fontWeight: 700 },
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

            <section className="ov-card" aria-label="Countries of Origin">
              <h3>Country of Origin</h3>
              {loading ? (
                <div className="ov-empty">Loading...</div>
              ) : !countryItems.length ? (
                <div className="ov-empty">No records match filters</div>
              ) : (
                <ul className="ov-ranked-list">
                  {countryItems.map((c, idx) => (
                    <li className="ov-ranked-item" key={c.label}>
                      <span className="ov-ranked-name">
                        <span className="ov-rank-dot" style={{ background: CAT_PALETTE[idx % CAT_PALETTE.length] }} />
                        #{idx + 1} {c.label}
                      </span>
                      <span className="ov-ranked-val">
                        {fmtCell(c)}
                        {isSmallGroup(c) && <span className="ov-small-flag">&lt;5</span>}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <EChartCard
              title="Gender Breakdown"
              loading={loading}
              isEmpty={!genderItems.length}
              option={{
                color: [CAT_PALETTE[0], CAT_PALETTE[3], CAT_PALETTE[2]],
                tooltip: { trigger: "item", formatter: "{b}: {c} ({d}%)" },
                legend: { bottom: 0 },
                series: [
                  {
                    type: "pie",
                    radius: ["44%", "68%"],
                    label: { show: true, formatter: "{b}: {c} ({d}%)", fontSize: 11 },
                    data: genderItems.map((i) => ({ name: i.label, value: i.value ?? 0 })),
                  },
                ],
              }}
            />

            <section className="ov-card" aria-label="Alerts and Key Indicators">
              <h3>Alerts &amp; Key Indicators</h3>
              <ul className="ov-alerts-list">
                <li className="ov-alert-row">
                  <span>Unaccompanied Minors</span>
                  <strong>
                    {fmtCell(comp.unaccompanied)}
                    {isSmallGroup(comp.unaccompanied) && <span className="ov-small-flag">&lt;5</span>}
                  </strong>
                </li>
                <li className="ov-alert-row">
                  <span>Separated Children</span>
                  <strong>
                    {fmtCell(comp.separated)}
                    {isSmallGroup(comp.separated) && <span className="ov-small-flag">&lt;5</span>}
                  </strong>
                </li>
                <li className="ov-alert-row">
                  <span>Serious Medical Conditions</span>
                  <strong>
                    {fmtCell(comp.serious_medical)}
                    {isSmallGroup(comp.serious_medical) && <span className="ov-small-flag">&lt;5</span>}
                  </strong>
                </li>
                <li className="ov-alert-row">
                  <span>In Household vs Individual</span>
                  <strong>
                    {fmtCell(comp.in_household)} HH / {fmtCell(comp.individual_only)} Ind
                  </strong>
                </li>
                <li className="ov-alert-row">
                  <span>Washington Group Disabilities</span>
                  <strong>
                    {fmtCell(k.wg_disabilities)}
                    {isSmallGroup(k.wg_disabilities) && <span className="ov-small-flag">&lt;5</span>}
                  </strong>
                </li>
              </ul>
            </section>
          </div>

          <section className="ov-card ov-payments-section" aria-label="Programmes and Payments Summary">
            <div className="ov-card-head">
              <h3>Programmes &amp; Payments Summary (PBMS / Bridge / SPAR)</h3>
              <span className="ov-note-pill">
                Payments panels show overall totals and are not affected by registry person filters.
              </span>
            </div>

            <div className="ov-pay-tiles">
              <div className="ov-pay-tile">
                <span>Programmes</span>
                <strong>{fmtCell(pk.programmes)}</strong>
              </div>
              <div className="ov-pay-tile">
                <span>Disbursement Cycles</span>
                <strong>{fmtCell(pk.disbursement_cycles)}</strong>
              </div>
              <div className="ov-pay-tile">
                <span>Distinct Entitled</span>
                <strong>{fmtCell(pk.distinct_people_entitled)}</strong>
              </div>
              <div className="ov-pay-tile">
                <span>Total Fund (UGX)</span>
                <strong>{fmtCell(pk.total_fund_ugx)} UGX</strong>
              </div>
              <div className="ov-pay-tile">
                <span>Funds Blocked (UGX)</span>
                <strong>{fmtCell(pk.funds_blocked_ugx)} UGX</strong>
              </div>
              <div className="ov-pay-tile">
                <span>Active SPAR Mappings</span>
                <strong>{fmtCell(pk.active_spar_mappings)}</strong>
              </div>
            </div>

            <div className="ov-table-wrap">
              <table className="ov-table">
                <thead>
                  <tr>
                    <th>Programme</th>
                    <th>Cycle</th>
                    <th>Declared</th>
                    <th>Entitled (&gt;0)</th>
                    <th>Total Fund (UGX)</th>
                  </tr>
                </thead>
                <tbody>
                  {cycleItems.length === 0 ? (
                    <tr>
                      <td colSpan="5" className="ov-empty-cell">No disbursement cycles available</td>
                    </tr>
                  ) : (
                    cycleItems.map((row) => (
                      <tr key={row.label}>
                        <td>{row.programme}</td>
                        <td>{row.cycle_name}</td>
                        <td>{fmtCell(row.declared)}</td>
                        <td>{fmtCell(row.entitled)}</td>
                        <td>{Number(row.total_fund || 0).toLocaleString()} UGX</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <footer className="ov-footer">
            Goal: Aggregates only (no names, internal/functional IDs, or account numbers) · Groups under 5 flagged (&lt;5) · Fictional demo data · Boundaries: geoBoundaries gbOpen UGA (CC BY 4.0)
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
            {opt}
          </option>
        ))}
      </select>
    </div>
  );
}
