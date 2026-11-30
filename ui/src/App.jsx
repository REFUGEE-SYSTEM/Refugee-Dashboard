import React, { useEffect, useMemo, useRef, useState } from "react";
import html2canvas from "html2canvas";
import EChartCard from "./components/EChartCard.jsx";
import OverviewDashboard from "./components/OverviewDashboard.jsx";

const PALETTE = ["#0d7a6f", "#1c6ea4", "#d97706", "#4f46e5", "#dc2626", "#059669"];
const HEADER_LOGO = { height: 32, width: 63, gap: 12, titleSize: 22 };

function formatCell(cell) {
  if (!cell) return "0";
  if (cell.suppressed) return `<${cell.threshold}`;
  const v = cell.value ?? 0;
  return typeof v === "number" ? v.toLocaleString() : String(v);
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

export default function App() {
  const [mode, setMode] = useState(null);
  const [filtersMeta, setFiltersMeta] = useState(null);
  const [filters, setFilters] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [data, setData] = useState({});
  const captureRef = useRef(null);

  useEffect(() => {
    if (window.location.pathname.startsWith("/overview")) {
      setMode("overview");
      document.title = "Refugee Management Overview";
      return;
    }
    fetch("/config.json")
      .then((r) => (r.ok ? r.json() : { mode: "registry" }))
      .then((cfg) => {
        const m = cfg.mode === "pbms" ? "pbms" : cfg.mode === "overview" ? "overview" : "registry";
        setMode(m);
        document.title =
          m === "pbms"
            ? "PBMS Programme Dashboard"
            : m === "overview"
              ? "Refugee Management Overview"
              : "Refugee Registry Dashboard";
      })
      .catch(() => setMode("registry"));
  }, []);

  useEffect(() => {
    if (!mode || mode === "overview") return;
    fetchJson(`/api/${mode}/filters`)
      .then(setFiltersMeta)
      .catch((e) => setError(e.message));
  }, [mode]);

  useEffect(() => {
    if (!mode || mode === "overview") return;
    let cancelled = false;
    setLoading(true);
    setError("");
    const qs = buildQuery(filters);
    const endpoints =
      mode === "registry"
        ? {
            kpis: `/api/registry/kpis${qs}`,
            legalStatus: `/api/registry/charts/legal-status${qs}`,
            ageBands: `/api/registry/charts/age-bands${qs}`,
            gender: `/api/registry/charts/gender${qs}`,
            topCountries: `/api/registry/charts/top-countries${qs}`,
            trend: `/api/registry/charts/trend${qs}`,
          }
        : {
            kpis: `/api/pbms/kpis${qs}`,
            cycleBreakdown: `/api/pbms/charts/cycle-breakdown${qs}`,
            statusDonut: `/api/pbms/charts/status-donut${qs}`,
            entitlementBands: `/api/pbms/charts/entitlement-bands${qs}`,
            topProgrammes: `/api/pbms/charts/top-programmes${qs}`,
            trend: `/api/pbms/charts/trend${qs}`,
          };

    Promise.all(
      Object.entries(endpoints).map(async ([k, url]) => [k, await fetchJson(url)])
    )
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
  }, [mode, filters]);

  const setFilter = (key, value) => {
    setFilters((prev) => {
      const next = { ...prev, [key]: value };
      if (key === "programme") next.cycle_name = "";
      return next;
    });
  };

  const handleExportCsv = () => {
    const rows = [["Section", "Label", "Value"]];
    if (data.kpis) {
      Object.entries(data.kpis).forEach(([k, v]) => {
        rows.push(["KPI", k, formatCell(v)]);
      });
    }
    Object.entries(data).forEach(([sec, payload]) => {
      if (sec === "kpis" || !payload?.items) return;
      payload.items.forEach((it) => {
        const lbl = it.label || it.programme || it.date || "";
        const val = it.value ?? it.total_fund_ugx ?? it.cumulative_amount ?? it.cumulative?.value ?? "";
        rows.push([sec, String(lbl), String(val)]);
      });
    });
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${mode}-aggregates.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleScreenshot = async () => {
    if (!captureRef.current) return;
    const canvas = await html2canvas(captureRef.current, { backgroundColor: "#f3f6f8" });
    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = `${mode}-dashboard.png`;
    a.click();
  };

  const title = mode === "pbms" ? "PBMS Programme" : "Refugee Registry";
  const pbmsCycles = useMemo(() => {
    if (!filtersMeta?.cycles) return [];
    const list = filters.programme
      ? filtersMeta.cycles.filter((c) => c.programme === filters.programme)
      : filtersMeta.cycles;
    return Array.from(new Set(list.map((c) => c.cycle_name)));
  }, [filtersMeta, filters.programme]);

  const kpiCards = useMemo(() => {
    const k = data.kpis || {};
    if (mode === "registry") {
      return [
        { label: "Total Registered", value: formatCell(k.total_registered), sub: "All records in registry" },
        { label: "Active", value: formatCell(k.active_count), sub: "Status = ACTIVE" },
        { label: "% Female", value: `${k.pct_female?.value ?? 0}%`, sub: `${formatCell(k.female_count)} female` },
        { label: "Children <18", value: formatCell(k.children_u18), sub: "Derived from birth_date" },
        { label: "UASC / Serious Medical", value: formatCell(k.uasc_or_medical), sub: `${formatCell(k.uasc_count)} UASC, ${formatCell(k.medical_count)} medical` },
        { label: "WG Disabilities", value: formatCell(k.wg_disabilities), sub: "Any Washington Group difficulty" },
      ];
    }
    return [
      { label: "Programmes", value: formatCell(k.programmes), sub: "Defined in PBMS" },
      { label: "Disbursement Cycles", value: formatCell(k.disbursement_cycles), sub: "Configured cycles" },
      { label: "Distinct People Entitled", value: formatCell(k.distinct_people_entitled), sub: "Unique beneficiaries (>0)" },
      { label: "Total Fund (UGX)", value: formatCell(k.total_fund_ugx), sub: "Declared envelope total" },
      { label: "Funds Blocked (UGX)", value: formatCell(k.funds_blocked_ugx), sub: "Bridge FUNDS_BLOCK_SUCCESS" },
      { label: "Active SPAR Mappings", value: formatCell(k.active_spar_mappings), sub: "ID-to-FA mappings" },
    ];
  }, [data.kpis, mode]);

  if (!mode) return null;
  if (mode === "overview") return <OverviewDashboard />;

  return (
    <div ref={captureRef}>
      <header className="topbar">
        <div className="topbar-title-group">
          <img
            src="/uganda-flag.png"
            alt="Uganda flag"
            width={HEADER_LOGO.width}
            height={HEADER_LOGO.height}
            className="header-flag"
            onError={(e) => {
              e.currentTarget.style.display = "none";
            }}
          />
          <h1 className="topbar-title">{title}</h1>
        </div>
        <div className="topbar-actions">
          <button type="button" className="btn" onClick={() => window.history.back()} aria-label="Back">
            ← Back
          </button>
          <button type="button" className="btn" onClick={handleExportCsv} aria-label="Export CSV">
            Export CSV
          </button>
          <button type="button" className="btn" onClick={handleScreenshot} aria-label="Take Screenshot">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
              <circle cx="12" cy="13" r="4" />
            </svg>
            Screenshot
          </button>
        </div>
      </header>

      <main className="shell">
        <aside className="sidebar" aria-label="Dashboard Filters">
          <h2>Filters</h2>
          {mode === "registry" ? (
            <>
              <FilterSelect id="f-rec" label="Record Status" value={filters.record_status || ""} options={filtersMeta?.record_status || []} onChange={(v) => setFilter("record_status", v)} />
              <FilterSelect id="f-leg" label="Legal Status" value={filters.legal_status || ""} options={filtersMeta?.legal_status || []} onChange={(v) => setFilter("legal_status", v)} />
              <FilterSelect id="f-gen" label="Gender" value={filters.gender || ""} options={filtersMeta?.gender || []} onChange={(v) => setFilter("gender", v)} />
              <FilterSelect id="f-orig" label="Country of Origin" value={filters.country_of_origin || ""} options={filtersMeta?.country_of_origin || []} onChange={(v) => setFilter("country_of_origin", v)} />
              <FilterSelect id="f-hh" label="Part of Household" value={filters.has_household || ""} options={filtersMeta?.has_household || []} onChange={(v) => setFilter("has_household", v)} />
              <FilterSelect id="f-uasc" label="UASC Status" value={filters.uasc_status || ""} options={filtersMeta?.uasc_status || []} onChange={(v) => setFilter("uasc_status", v)} />
            </>
          ) : (
            <>
              <FilterSelect id="f-prog" label="Programme" value={filters.programme || ""} options={filtersMeta?.programmes || []} onChange={(v) => setFilter("programme", v)} />
              <FilterSelect id="f-cyc" label="Disbursement Cycle" value={filters.cycle_name || ""} options={pbmsCycles} onChange={(v) => setFilter("cycle_name", v)} />
              <FilterSelect id="f-stg" label="List Stage" value={filters.list_stage || ""} options={filtersMeta?.list_stages || []} onChange={(v) => setFilter("list_stage", v)} />
              <FilterSelect id="f-app" label="Approval Status" value={filters.approval_status || ""} options={filtersMeta?.approval_statuses || []} onChange={(v) => setFilter("approval_status", v)} />
            </>
          )}
          <button type="button" className="btn btn-clear" onClick={() => setFilters({})}>
            Clear All
          </button>
        </aside>

        <div className="main-col">
          {error && <div className="error-banner" role="alert">{error}</div>}

          <section className="kpi-grid" aria-label="Key Performance Indicators">
            {kpiCards.map((c) => (
              <div className="kpi-card" key={c.label}>
                <div className="kpi-label">{c.label}</div>
                <div className="kpi-value">{loading ? "…" : c.value}</div>
                <div className="kpi-sub">{c.sub}</div>
              </div>
            ))}
          </section>

          {mode === "registry" ? (
            <RegistryCharts data={data} loading={loading} />
          ) : (
            <PbmsCharts data={data} loading={loading} />
          )}

          <footer className="footnote">
            Source: Refugee Registry / PBMS / SPAR / G2P-Bridge read-only aggregates — Fictional demo data (aggregates only, no personal data).
          </footer>
        </div>
      </main>
    </div>
  );
}

function FilterSelect({ id, label, value, options, onChange }) {
  return (
    <div className="filter-field">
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

function RegistryCharts({ data, loading }) {
  const legalItems = data.legalStatus?.items || [];
  const ageItems = data.ageBands?.items || [];
  const genderItems = data.gender?.items || [];
  const countryItems = data.topCountries?.items || [];
  const trendItems = data.trend?.items || [];

  return (
    <div className="charts-grid">
      <EChartCard
        title="Registrations by Legal Status"
        loading={loading}
        isEmpty={!legalItems.length}
        option={{
          color: [PALETTE[0]],
          tooltip: { trigger: "axis" },
          grid: { left: 160, right: 24, top: 16, bottom: 28 },
          xAxis: { type: "value" },
          yAxis: { type: "category", data: legalItems.map((i) => i.label) },
          series: [{ type: "bar", data: legalItems.map((i) => i.value ?? 0) }],
        }}
      />
      <EChartCard
        title="Age Distribution (from birth_date)"
        loading={loading}
        isEmpty={!ageItems.length}
        option={{
          color: [PALETTE[1]],
          tooltip: { trigger: "axis" },
          grid: { left: 44, right: 16, top: 16, bottom: 32 },
          xAxis: { type: "category", data: ageItems.map((i) => i.label) },
          yAxis: { type: "value" },
          series: [{ type: "bar", data: ageItems.map((i) => i.value ?? 0) }],
        }}
      />
      <EChartCard
        title="Gender Breakdown"
        loading={loading}
        isEmpty={!genderItems.length}
        option={{
          color: PALETTE,
          tooltip: { trigger: "item", formatter: "{b}: {c} ({d}%)" },
          legend: { bottom: 0 },
          series: [
            {
              type: "pie",
              radius: ["45%", "70%"],
              data: genderItems.map((i) => ({ name: i.label, value: i.value ?? 0 })),
            },
          ],
        }}
      />
      <section className="card">
        <h3>Top Countries of Origin</h3>
        {loading ? (
          <div className="empty-state">Loading...</div>
        ) : !countryItems.length ? (
          <div className="empty-state">No records match filters</div>
        ) : (
          <ul className="ranked-list">
            {countryItems.map((c, idx) => (
              <li className="ranked-item" key={c.label}>
                <div className="ranked-left">
                  <span className="ranked-name">#{idx + 1} {c.label}</span>
                </div>
                <span className="ranked-val">{formatCell(c)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <EChartCard
        title="Cumulative Registrations Over Time"
        wide
        loading={loading}
        isEmpty={!trendItems.length}
        option={{
          color: [PALETTE[0]],
          tooltip: { trigger: "axis" },
          grid: { left: 48, right: 20, top: 20, bottom: 32 },
          xAxis: { type: "category", data: trendItems.map((i) => i.date) },
          yAxis: { type: "value" },
          series: [{ name: "Cumulative", type: "line", smooth: true, areaStyle: { opacity: 0.12 }, data: trendItems.map((i) => i.cumulative?.value ?? 0) }],
        }}
      />
    </div>
  );
}

function PbmsCharts({ data, loading }) {
  const cycItems = data.cycleBreakdown?.items || [];
  const statusItems = data.statusDonut?.items || [];
  const bandItems = data.entitlementBands?.items || [];
  const topProgs = data.topProgrammes?.items || [];
  const trendItems = data.trend?.items || [];

  return (
    <div className="charts-grid">
      <EChartCard
        title="Cycle Breakdown: Entitled vs Declared"
        loading={loading}
        isEmpty={!cycItems.length}
        emptyText="No disbursement envelopes for current filters"
        option={{
          color: [PALETTE[0], PALETTE[1]],
          tooltip: { trigger: "axis" },
          legend: { bottom: 0 },
          grid: { left: 44, right: 16, top: 20, bottom: 48 },
          xAxis: { type: "category", data: cycItems.map((i) => i.cycle_name) },
          yAxis: { type: "value" },
          series: [
            { name: "Declared", type: "bar", data: cycItems.map((i) => i.declared?.value ?? 0) },
            { name: "Entitled (>0)", type: "bar", data: cycItems.map((i) => i.entitled?.value ?? 0) },
          ],
        }}
      />
      <EChartCard
        title="Envelope & Batch Statuses"
        loading={loading}
        isEmpty={!statusItems.length}
        option={{
          color: PALETTE,
          tooltip: { trigger: "item", formatter: "{b}: {c} ({d}%)" },
          legend: { bottom: 0, type: "scroll" },
          series: [
            {
              type: "pie",
              radius: ["42%", "68%"],
              data: statusItems.map((i) => ({ name: i.label, value: i.value ?? 0 })),
            },
          ],
        }}
      />
      <EChartCard
        title="Entitlement Distribution Bands (UGX)"
        loading={loading}
        isEmpty={!bandItems.length}
        emptyText="No entitlement rows for current filters"
        option={{
          color: [PALETTE[2]],
          tooltip: { trigger: "axis" },
          grid: { left: 115, right: 24, top: 16, bottom: 28 },
          xAxis: { type: "value" },
          yAxis: { type: "category", data: bandItems.map((i) => i.label) },
          series: [{ type: "bar", data: bandItems.map((i) => i.value ?? 0) }],
        }}
      />
      <section className="card">
        <h3>Programmes by Total Fund</h3>
        {loading ? (
          <div className="empty-state">Loading...</div>
        ) : !topProgs.length ? (
          <div className="empty-state">No programmes match filters</div>
        ) : (
          <ul className="ranked-list">
            {topProgs.map((p, idx) => (
              <li className="ranked-item" key={p.programme}>
                <div className="ranked-left">
                  <span className="ranked-name">#{idx + 1} {p.programme}</span>
                  <span className="ranked-note">{p.note}</span>
                </div>
                <span className="ranked-val">{Number(p.total_fund_ugx || 0).toLocaleString()} UGX</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <EChartCard
        title="Cumulative Disbursement Trend (UGX)"
        wide
        loading={loading}
        isEmpty={!trendItems.length}
        emptyText="No disbursement trend data for current filters"
        option={{
          color: [PALETTE[1]],
          tooltip: { trigger: "axis" },
          grid: { left: 56, right: 20, top: 20, bottom: 32 },
          xAxis: { type: "category", data: trendItems.map((i) => i.date) },
          yAxis: { type: "value" },
          series: [{ name: "Cumulative UGX", type: "line", smooth: true, areaStyle: { opacity: 0.12 }, data: trendItems.map((i) => i.cumulative_amount ?? 0) }],
        }}
      />
    </div>
  );
}
