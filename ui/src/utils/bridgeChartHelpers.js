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

export const VIEW_COLOUR_FAMILIES = {
  inkind: {
    dotPlot: "multi-agency (emerald/coral-red/cyan-teal/olive-lime)",
    warehouseDonut: "blue",
    agencyBoxes: "violet",
    campsBar: "magenta",
    cyclesArea: "amber",
  },
  cash: {
    dropoutFunnel: "violet",
    dailyArea: "teal",
    cycleDonuts: "amber",
    bankCards: "blue",
    regionBars: "green-indigo",
    accountsGauge: "amber-green-gauge",
  },
};
