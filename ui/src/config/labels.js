export const CODE_LABELS = {
  // Legal status
  RECOGNISED_REFUGEE: "Recognised refugee",
  ASYLUM_SEEKER_PENDING_INTERVIEW: "Pending interview",
  ASYLUM_SEEKER_LODGED: "Asylum claim lodged",
  ASYLUM_SEEKER_PENDING_APPEAL: "Pending appeal",
  REJECTED: "Rejected",
  EXCLUDED: "Excluded",
  HOST_COMMUNITY: "Host community",

  // Country of origin
  SSD: "South Sudan",
  COD: "DR Congo",
  SDN: "Sudan",
  ERI: "Eritrea",
  SOM: "Somalia",
  OTHER: "Other origins",

  // Gender
  FEMALE: "Female",
  MALE: "Male",

  // UASC status
  UNACCOMPANIED: "Unaccompanied",
  SEPARATED: "Separated",
  NO: "No",

  // Record status
  ACTIVE: "Active",
  INACTIVE: "Inactive",
  SUSPENDED: "Suspended",
  CLOSED: "Closed",

  // Household tri-state
  true: "Yes",
  false: "No",
  null: "Not answered",
  YES: "Yes",
  NOT_ANSWERED: "Not answered",

  // Washington Group answers
  NO_DIFFICULTY: "No difficulty",
  SOME_DIFFICULTY: "Some difficulty",
  A_LOT_OF_DIFFICULTY: "A lot of difficulty",
  CANNOT_DO_AT_ALL: "Cannot do at all",

  // Generic fallback
  UNKNOWN: "Unknown",
};

export function toTitleCase(raw) {
  return String(raw)
    .replace(/[_-]+/g, " ")
    .trim()
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function formatCodeLabel(code) {
  if (code === null || code === undefined || code === "") return "Unknown";
  const key = String(code).trim();
  if (Object.prototype.hasOwnProperty.call(CODE_LABELS, key)) {
    return CODE_LABELS[key];
  }
  const upper = key.toUpperCase();
  if (Object.prototype.hasOwnProperty.call(CODE_LABELS, upper)) {
    return CODE_LABELS[upper];
  }
  return toTitleCase(key);
}
