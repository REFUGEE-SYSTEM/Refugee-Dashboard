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

export const ARROW_BAR_RAMP = [
  { top: "#84CC16", bottom: "#4D7C0F", pill: "#4D7C0F" }, // lime-green
  { top: "#22C55E", bottom: "#15803D", pill: "#15803D" }, // emerald-green
  { top: "#10B981", bottom: "#047857", pill: "#047857" }, // emerald
  { top: "#14B8A6", bottom: "#0F766E", pill: "#0F766E" }, // teal
  { top: "#0D9488", bottom: "#115E59", pill: "#115E59" }, // deep teal
];

/**
 * Build People Grid (waffle) squares for "Where people drop out".
 * Order: Paid and confirmed, Entitled but no registered bank account, Not entitled.
 * Automatic round scale so total squares <= 400; partial last square at 45% opacity.
 */
export function buildPeopleWaffleData(onListTot = 0, entitledTot = 0, withAcctTot = 0, paidConfirmedTot = 0) {
  const onList = Math.max(0, Number(onListTot || 0));
  const entitled = Math.max(0, Number(entitledTot || 0));
  const withAcct = Math.max(0, Number(withAcctTot || 0));
  const paid = Math.max(0, Number(paidConfirmedTot || 0));

  const noAccount = Math.max(0, entitled - withAcct);
  const notEntitled = Math.max(0, onList - entitled);
  // Any intermediate in-flight people (withAcct - paid) stay grouped if > 0, else 0
  const inFlight = Math.max(0, withAcct - paid);

  const rawGroups = [
    { key: "paid", label: "Paid and confirmed", count: paid, color: "#BE123C" },
    ...(inFlight > 0 ? [{ key: "inflight", label: "Payment sent (awaiting confirmation)", count: inFlight, color: "#E11D48" }] : []),
    { key: "no_account", label: "No registered bank account", count: noAccount, color: "#FB7185" },
    { key: "not_entitled", label: "Not entitled", count: notEntitled, color: "#CBD5E1" },
  ];

  const niceScales = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000];
  let peoplePerSquare = 1;
  for (const s of niceScales) {
    const estSquares = rawGroups.reduce((sum, g) => sum + Math.ceil(g.count / s), 0);
    if (estSquares <= 400) {
      peoplePerSquare = s;
      break;
    }
    peoplePerSquare = s;
  }

  const squares = [];
  const groups = rawGroups.map((g) => {
    const full = Math.floor(g.count / peoplePerSquare);
    const rem = g.count % peoplePerSquare;
    const hasPartial = rem > 0;
    const pct = onList > 0 ? Math.round((1000 * g.count) / onList) / 10 : 0;
    for (let i = 0; i < full; i++) {
      squares.push({ group: g.key, label: g.label, color: g.color, partial: false, count: g.count, pct });
    }
    if (hasPartial) {
      squares.push({ group: g.key, label: g.label, color: g.color, partial: true, count: g.count, pct, rem });
    }
    return { ...g, pct, fullSquares: full, hasPartial };
  });

  return { onList, peoplePerSquare, groups, squares };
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
    arrowBars: "green-teal",
    warehouseDonut: "blue",
    agencyBoxes: "violet",
    campsBar: "magenta",
    cyclesArea: "amber",
  },
  cash: {
    dropoutWaffle: "rose-coral",
    dailyArea: "teal",
    cycleCylinders: "amber",
    bankCards: "blue",
    regionBars: "green-indigo",
    accountsGauge: "amber-green-gauge",
  },
};
