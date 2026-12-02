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
