export const CAT_PALETTE = [
  "#178559", // Emerald
  "#DC4C3E", // Coral
  "#C26504", // Amber
  "#7C5CD6", // Violet
  "#D1457F", // Rose
  "#8A6A2C", // Sand
  "#6B7F2A", // Olive
  "#9E2A2B", // Crimson
];

export const NEUTRAL_SLATE = "#64748B";
export const GRID_LINE = "#E5E7EB";
export const AXIS_TEXT = "#4A607A";
export const PRIMARY_INK = "#173456";

/**
 * Same-meaning -> same-colour map across Registry, PBMS, and Bridge dashboards.
 */
export const SEMANTIC_COLORS = {
  // Positive / completed / active / reconciled / entitled
  active: "#178559",
  entitled: "#178559",
  reconciled: "#178559",
  recognised: "#178559",
  credit: "#178559",

  // Declared / total / baseline / available
  declared: "#8A6A2C",
  available: "#6B7F2A",
  received: "#6B7F2A",

  // In-flight / pending / shipped / address-resolved
  pending: "#C26504",
  shipped: "#7C5CD6",
  resolved: "#D1457F",
  blocked: "#C26504",
  debit: "#C26504",

  // Exceptions / reversed / failed / medical / disability
  reversed: "#DC4C3E",
  failed: "#9E2A2B",
  error: "#9E2A2B",

  // Unanswered / neutral / unknown
  unknown: NEUTRAL_SLATE,
};

export const LEGAL_STATUS_COLORS = {
  RECOGNISED_REFUGEE: SEMANTIC_COLORS.recognised,
  ASYLUM_SEEKER_PENDING_INTERVIEW: SEMANTIC_COLORS.pending,
  ASYLUM_SEEKER_LODGED: "#7C5CD6",
  ASYLUM_SEEKER_PENDING_APPEAL: "#D1457F",
  UNKNOWN: NEUTRAL_SLATE,
};

/**
 * Per-panel primary hue families for Payments (:8483) and Beneficiaries (:8482).
 * Rule: every panel on a page gets its own primary hue family so no two charts
 * on one page look alike (except failure/rejection/reversal = red family, no-data = #EDF4F6).
 */
export const PANEL_HUES = {
  payments: {
    paymentStatus: {
      family: "Teal",
      reconciled: "#0F766E",
      sentToBank: "#0284C7",
      pending: "#D97706",
      reversed: "#DC2626",
    },
    dailyDisbursed: {
      family: "Cobalt Blue",
      primary: "#1D4ED8",
      accent: "#2563EB",
      areaTop: "rgba(29, 78, 216, 0.30)",
      areaBottom: "rgba(29, 78, 216, 0.03)",
    },
    programmeCycle: {
      family: "Violet / Plum",
      shades: ["#6D28D9", "#7C3AED", "#5B21B6", "#8B5CF6", "#4C1D95"],
    },
    bankLedger: {
      family: "Terracotta Copper & Deep Slate",
      debit: "#C2410C",
      debitEdge: "#EA580C",
      debitAreaTop: "rgba(194, 65, 12, 0.42)",
      debitAreaBottom: "rgba(194, 65, 12, 0.05)",
      credit: "#334155",
      creditEdge: "#64748B",
      creditAreaTop: "rgba(51, 65, 85, 0.36)",
      creditAreaBottom: "rgba(51, 65, 85, 0.05)",
    },
    byRegion: {
      family: "Emerald Green",
      primary: "#15803D",
      accent: "#059669",
    },
    sparDetails: {
      family: "Magenta / Rose",
      coverage: "#BE185D",
      resolution: "#DB2777",
      chip: "#9D174D",
    },
  },
  beneficiaries: {
    statusByProgramme: {
      family: "Indigo",
      programme: "#4338CA",
      programmeAlt: "#6366F1",
      received: "#0D9488",
      approved: "#2563EB",
      pending: "#D97706",
      rejected: "#DC2626",
    },
    paidVsUnpaid: {
      family: "Cyan / Teal",
      paid: "#0E7490",
      unpaidFill: "#E2E8F0",
      unpaidStroke: "#64748B",
    },
    ageGenderHeatmap: {
      family: "Violet / Purple",
      scale: ["#F5F3FF", "#EDE9FE", "#DDD6FE", "#C4B5FD", "#A78BFA"],
      primary: "#6D28D9",
    },
    whyRejected: {
      family: "Crimson / Rose-Red",
      shades: ["#B91C1C", "#DC2626", "#9F1239", "#E11D48"],
    },
    inKind: {
      family: "Forest Green",
      delivered: "#15803D",
      entitled: "#1E293B",
      track: "#DCFCE7",
    },
    mapDistricts: {
      family: "Multi-hue Top-N + Neutral",
      topHues: ["#0F766E", "#1D4ED8", "#7C3AED", "#B45309", "#BE185D"],
      otherTint: "#94A3B8",
      noData: "#EDF4F6",
      waterFill: "#D6ECF8",
      waterStroke: "#93C5FD",
    },
  },
};
