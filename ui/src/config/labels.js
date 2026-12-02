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

  // PBMS list stages & approval statuses
  enrollment: "Enrolment",
  disbursement: "Disbursement",
  APPROVED: "Approved",
  PENDING: "Pending",
  REJECTED: "Rejected",
  "enrolment:complete": "Enrolment complete",
  "enrolment:failed": "Enrolment failed",
  "enrolment:pending": "Enrolment pending",
  "env:complete / batch:complete": "Envelope & batch complete",
  "env:failed / batch:not_applicable": "Envelope failed",
  "env:pending / batch:not_applicable": "Envelope pending",
  "env:complete / batch:pending": "Batch pending",

  // Bridge payment stages & statuses
  RECONCILED: "Reconciled",
  SENT_TO_BANK: "Sent to bank",
  FA_RESOLVED: "Address resolved",
  REVERSED: "Reversed",
  CANCELLED: "Cancelled",
  UNRESOLVED_OR_PENDING: "Unresolved / pending",
  FUNDS_AVAILABLE: "Funds available",
  FUNDS_BLOCK_SUCCESS: "Funds blocked",
  PENDING_CHECK: "Pending check",
  NO_ERRORS: "No errors",
  CREDIT: "Credit",
  DEBIT: "Debit",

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
