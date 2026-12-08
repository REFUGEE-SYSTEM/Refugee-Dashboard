// Pure helpers for Bridge Dashboard charts (shared by UI and unit tests)

export const DOT_PLOT_SHAPES = [
  "circle",
  "diamond",
  "triangle",
  "rect",
  "pin",
  "roundRect",
  "arrow",
];

// Multi-colour agency palette for Dot Plot: emerald, coral-red, cyan-teal, olive-lime, then fixed colours
// Intentionally excludes blue, violet, magenta, and amber (reserved for other charts)
export const DOT_PLOT_COLORS = [
  "#059669", // emerald
  "#E11D48", // coral-red
  "#0891B2", // cyan-teal
  "#65A30D", // olive-lime
  "#0F766E", // deep teal
  "#DC2626", // crimson
  "#15803D", // forest green
  "#0E7490", // dark cyan
];

// Violet monochrome shades (darkest -> lightest) for Kit Boxes pictogram
export const VIOLET_SHADES = [
  "#4C1D95",
  "#5B21B6",
  "#6D28D9",
  "#7C3AED",
  "#8B5CF6",
  "#A78BFA",
  "#C4B5FD",
  "#DDD6FE",
];

export function shortenLabel(text, maxLen = 14) {
  const s = String(text || "");
  if (s.length <= maxLen) return s;
  return `${s.slice(0, maxLen - 1)}…`;
}

/**
 * Build dodged x-y dot-plot series data for "Kits by warehouse and agency".
 * Warehouses are sorted by total kits descending; agencies keep their input/stable order
 * so adding a new agency never changes existing agencies' shapes or colours.
 */
export function buildAgencyDotPlotData(warehouses = [], agencies = [], sankeyLinks = []) {
  const sortedWh = [...warehouses].sort((a, b) => Number(b.kits || 0) - Number(a.kits || 0) || String(a.label).localeCompare(String(b.label)));
  const whNames = sortedWh.map((w) => w.label);
  const whTotals = sortedWh.map((w) => Number(w.kits || 0));
  const agNames = agencies.map((a) => a.label);

  const matrix = {};
  (sankeyLinks || []).forEach((l) => {
    const src = String(l.source || "");
    const tgt = String(l.target || "");
    if (src.startsWith("Warehouse: ") && tgt.startsWith("Agency: ")) {
      const wh = src.slice("Warehouse: ".length);
      const ag = tgt.slice("Agency: ".length);
      matrix[`${wh}|||${ag}`] = (matrix[`${wh}|||${ag}`] || 0) + Number(l.value || 0);
    }
  });

  const m = Math.max(1, agNames.length);
  const series = agNames.map((ag, agIdx) => {
    const offset = m === 1 ? 0 : ((agIdx + 0.5) / m - 0.5) * 0.62;
    const points = [];
    whNames.forEach((wh, whIdx) => {
      const val = matrix[`${wh}|||${ag}`] || 0;
      if (val > 0) {
        points.push({
          value: [Number((whIdx + offset).toFixed(4)), val],
          warehouse: wh,
          agency: ag,
          kits: val,
        });
      }
    });
    return {
      name: ag,
      shape: DOT_PLOT_SHAPES[agIdx % DOT_PLOT_SHAPES.length],
      color: DOT_PLOT_COLORS[agIdx % DOT_PLOT_COLORS.length],
      points,
    };
  });

  return { whNames, whTotals, agNames, series };
}

/**
 * Compute Kit Boxes pictogram rows: sorted descending by kits, scale <= 20 boxes on longest row,
 * and violet shades from darkest (largest) to lightest.
 */
export function buildKitBoxRows(agencies = []) {
  const sorted = [...agencies]
    .map((a) => ({ label: a.label, kits: Number(a.kits || 0) }))
    .filter((a) => a.kits > 0)
    .sort((a, b) => b.kits - a.kits || String(a.label).localeCompare(String(b.label)));

  const maxKits = sorted.length ? Math.max(...sorted.map((r) => r.kits)) : 0;
  const kitsPerBox = Math.max(1, Math.ceil(maxKits / 20));

  const rows = sorted.map((r, idx) => {
    const fullBoxes = Math.floor(r.kits / kitsPerBox);
    const remainder = r.kits % kitsPerBox;
    const hasPartial = remainder > 0;
    const color = VIOLET_SHADES[Math.min(idx, VIOLET_SHADES.length - 1)];
    return {
      ...r,
      fullBoxes,
      hasPartial,
      remainder,
      color,
    };
  });

  return { kitsPerBox, rows };
}

// Dashboard Theme Palette (from ui/src/styles/palette.css & overview.css)
export const DASHBOARD_THEME_COLORS = {
  blue900: "#0f2f63", // Sidebar navy / header start
  blue800: "#123f83", // Sidebar/header mid
  blue700: "#1764c0", // Primary button blue / header end
  blue600: "#1d72d6", // Royal blue highlight
  blue100: "#dce8f6", // Pale blue tint
  blue50: "#eff6ff",  // Softest blue tint
  ugBlack: "#000000", // Uganda flag black
  ugGold: "#fcdc04",  // Uganda flag gold
  ugRed: "#d90000",   // Uganda flag red
  skyAccent: "#0284c7", // Sky KPI tile accent
  textPrimary: "#173456", // Card primary dark navy ink
  textMuted: "#4a607a",   // Card muted text
  bgCard: "#ffffff",      // Card background
  charcoalFill: "#f1f5f9", // Lighter charcoal tint for dropped group
  redTintBg: "#fef2f2",    // Lighter flag-red tint for dropped group
  redDarkInk: "#991b1b",   // High-contrast dark red ink
};

export const ARROW_BAR_RAMP = [
  { top: "#1764c0", bottom: "#0f2f63", pill: "#0f2f63" }, // dashboard royal blue -> navy
];

/**
 * Build 6-hexagon Honeycomb data for "Where people drop out".
 * Uses ONLY dashboard-theme colours (navy, royal blue, sky blue, flag gold, charcoal, flag red).
 * Dropped groups use a lighter/outlined version of their colour.
 */
export function buildPeopleHoneycombData(onListTot = 0, entitledTot = 0, withAcctTot = 0, paidConfirmedTot = 0) {
  const onList = Math.max(0, Number(onListTot || 0));
  const entitled = Math.max(0, Number(entitledTot || 0));
  const withAcct = Math.max(0, Number(withAcctTot || 0));
  const paid = Math.max(0, Number(paidConfirmedTot || 0));
  const notEntitled = Math.max(0, onList - entitled);
  const noAccount = Math.max(0, entitled - withAcct);

  const pctOfList = (n) => (onList > 0 ? Math.round((1000 * n) / onList) / 10 : 0);

  const hexagons = [
    {
      key: "on_list",
      label: "On the list",
      shortLabel: "On the list",
      count: onList,
      pct: pctOfList(onList),
      dropped: false,
      fill: DASHBOARD_THEME_COLORS.blue900,
      stroke: DASHBOARD_THEME_COLORS.blue900,
      textColor: "#ffffff",
      col: 0,
      row: 0,
    },
    {
      key: "not_entitled",
      label: "Not entitled",
      shortLabel: "Not entitled",
      count: notEntitled,
      pct: pctOfList(notEntitled),
      dropped: true,
      fill: DASHBOARD_THEME_COLORS.charcoalFill,
      stroke: DASHBOARD_THEME_COLORS.textMuted,
      textColor: DASHBOARD_THEME_COLORS.textPrimary,
      col: 0,
      row: 1,
    },
    {
      key: "entitled",
      label: "Entitled",
      shortLabel: "Entitled",
      count: entitled,
      pct: pctOfList(entitled),
      dropped: false,
      fill: DASHBOARD_THEME_COLORS.blue700,
      stroke: DASHBOARD_THEME_COLORS.blue700,
      textColor: "#ffffff",
      col: 1,
      row: 0.5,
    },
    {
      key: "with_account",
      label: "With a bank account",
      shortLabel: "With account",
      count: withAcct,
      pct: pctOfList(withAcct),
      dropped: false,
      fill: DASHBOARD_THEME_COLORS.skyAccent,
      stroke: DASHBOARD_THEME_COLORS.skyAccent,
      textColor: "#ffffff",
      col: 2,
      row: 0,
    },
    {
      key: "no_account",
      label: "No registered bank account",
      shortLabel: "No account",
      count: noAccount,
      pct: pctOfList(noAccount),
      dropped: true,
      fill: DASHBOARD_THEME_COLORS.redTintBg,
      stroke: DASHBOARD_THEME_COLORS.ugRed,
      textColor: DASHBOARD_THEME_COLORS.redDarkInk,
      col: 2,
      row: 1,
    },
    {
      key: "paid",
      label: "Paid and confirmed",
      shortLabel: "Paid & conf.",
      count: paid,
      pct: pctOfList(paid),
      dropped: false,
      fill: DASHBOARD_THEME_COLORS.ugGold,
      stroke: "#ca8a04",
      textColor: DASHBOARD_THEME_COLORS.textPrimary,
      col: 3,
      row: 0.5,
    },
  ];

  return { onList, hexagons };
}

export function honeycombNumberFontSize(count) {
  const digits = Number(count || 0).toLocaleString().length;
  if (digits <= 4) return 18;
  if (digits <= 7) return 15;
  if (digits <= 10) return 12.5;
  return 11;
}

function cycleSortKey(c, idx) {
  const m = String(c.cycle_name || "").match(/(\d+)/);
  return m ? Number(m[1]) : idx;
}

/**
 * Build 3D-style Cylinder data for "Amount by programme and cycle".
 * Sorted oldest to newest; tracks whether multiple programmes are present;
 * default visible slice is the most recent 8 cycles.
 */
export function buildCycleCylinderData(cycleRows = []) {
  const progs = new Set(cycleRows.map((c) => c.programme).filter(Boolean));
  const multiProgramme = progs.size > 1;
  const sorted = [...cycleRows]
    .map((c, idx) => ({ ...c, _sort: cycleSortKey(c, idx) }))
    .sort((a, b) => a._sort - b._sort || String(a.cycle_name || "").localeCompare(String(b.cycle_name || "")));

  const items = sorted.map((c) => {
    const paid = Number(c.paid_ugx || 0);
    const unpaid = Number(c.unpaid_ugx || 0);
    const entitled = paid + unpaid;
    const paidPct = entitled > 0 ? Math.round((100 * paid) / entitled) : 0;
    const shortCycle = String(c.cycle_name || "").replace("Disbursement ", "");
    const shortProg = String(c.programme || "").replace(/\s+Programme$/i, "");
    const displayLabel = multiProgramme && shortProg ? `${shortCycle} · ${shortProg}` : shortCycle;
    return {
      programme: c.programme || "",
      cycleName: c.cycle_name || shortCycle,
      shortCycle,
      displayLabel,
      paid,
      unpaid,
      entitled,
      paidPct,
    };
  });

  const defaultStart = Math.max(0, items.length - 8);
  return { items, multiProgramme, defaultStart, visibleCount: Math.min(8, items.length) };
}

function shortAgencyCode(name) {
  return String(name || "")
    .replace(/^AG\s+/i, "")
    .replace(/\s+UG\s+\d+$/i, "")
    .trim();
}

/**
 * Build infographic arrow-topped bar data for "Kits by warehouse and agency".
 * Warehouses sorted descending by total kits; agencies per warehouse sorted descending.
 */
export function buildWarehouseArrowData(warehouses = [], sankeyLinks = []) {
  const agByWh = {};
  (sankeyLinks || []).forEach((l) => {
    const src = String(l.source || "");
    const tgt = String(l.target || "");
    if (src.startsWith("Warehouse: ") && tgt.startsWith("Agency: ")) {
      const wh = src.slice("Warehouse: ".length);
      const ag = tgt.slice("Agency: ".length);
      if (!agByWh[wh]) agByWh[wh] = {};
      agByWh[wh][ag] = (agByWh[wh][ag] || 0) + Number(l.value || 0);
    }
  });

  const sorted = [...warehouses]
    .map((w) => ({ label: w.label, kits: Number(w.kits || 0) }))
    .sort((a, b) => b.kits - a.kits || String(a.label).localeCompare(String(b.label)));

  const items = sorted.map((w, idx) => {
    const agMap = agByWh[w.label] || {};
    const agencies = Object.entries(agMap)
      .map(([name, kits]) => ({ name, shortName: shortAgencyCode(name), kits }))
      .filter((a) => a.kits > 0)
      .sort((a, b) => b.kits - a.kits || a.name.localeCompare(b.name));
    const agencySummary = agencies.map((a) => `${a.shortName} ${a.kits}`).join(" · ");
    const ramp = ARROW_BAR_RAMP[Math.min(idx, ARROW_BAR_RAMP.length - 1)];
    return {
      warehouse: w.label,
      shortWarehouse: shortenLabel(w.label.replace(/^WH\s+/i, ""), 14),
      kits: w.kits,
      agencies,
      agencySummary,
      ramp,
    };
  });

  return { items, grandTotal: items.reduce((s, r) => s + r.kits, 0) };
}

export const VIEW_COLOUR_FAMILIES = {
  inkind: {
    arrowBars: "dashboard-navy-gold", // shared dashboard theme colours
    warehouseDonut: "blue",
    agencyBoxes: "violet",
    campsBar: "magenta",
    cyclesArea: "amber",
  },
  cash: {
    dropoutHoneycomb: "dashboard-theme", // shared dashboard theme colours
    dailyArea: "teal",
    cycleCylinders: "dashboard-blue", // shared dashboard theme colours
    bankCards: "blue",
    regionBars: "green-indigo",
    accountsGauge: "amber-green-gauge",
  },
};
