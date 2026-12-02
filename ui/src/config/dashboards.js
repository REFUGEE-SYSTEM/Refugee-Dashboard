export const DASHBOARD_CONFIGS = {
  registry: {
    id: "registry",
    title: "Refugee Registered Dashboard",
    subtitle: "Uganda Refugee Registry & Protection Analytics",
    brandTitle: "Refugee Uganda",
    brandSub: "Staff Analytics",
    roleChip: "Staff Registrar",
    filtersAriaLabel: "Registry Filters",
    sideCardText: "Uganda Refugee Registry · More data. Better decisions.",
    footerGoal:
      "Goal: Aggregates only (no names, internal/functional IDs, or account numbers) · Fictional demo data · Boundaries: geoBoundaries gbOpen UGA (CC BY 4.0)",
    filterDefs: [
      { key: "legal_status", id: "ov-legal", label: "Legal status", metaKey: "legal_status" },
      { key: "country_of_origin", id: "ov-origin", label: "Country of origin", metaKey: "country_of_origin" },
      { key: "gender", id: "ov-gender", label: "Gender", metaKey: "gender" },
      { key: "uasc_status", id: "ov-uasc", label: "UASC status", metaKey: "uasc_status" },
      { key: "has_household", id: "ov-hh", label: "Part of household", metaKey: "has_household" },
      { key: "record_status", id: "ov-rec", label: "Record status", metaKey: "record_status" },
    ],
  },
  pbms: {
    id: "pbms",
    title: "Refugee Programme Dashboard",
    subtitle: "Programmes, entitlements and disbursement cycles",
    brandTitle: "Refugee Uganda",
    brandSub: "Staff Analytics",
    roleChip: "Programme Analyst",
    filtersAriaLabel: "Programme Filters",
    sideCardText: "Uganda Refugee Programmes · More data. Better decisions.",
    footerGoal:
      "Goal: Aggregates only (no names, internal/functional IDs, or account numbers) · Cash UGX totals exclude any commodity cycles · Fictional demo data",
    filterDefs: [
      { key: "programme", id: "pb-prog", label: "Programme", metaKey: "programmes" },
      { key: "cycle_name", id: "pb-cyc", label: "Disbursement cycle", metaKey: "cycles" },
      { key: "list_stage", id: "pb-stg", label: "List stage", metaKey: "list_stages" },
      { key: "approval_status", id: "pb-app", label: "Approval status", metaKey: "approval_statuses" },
    ],
  },
  bridge: {
    id: "bridge",
    title: "Refugee Payments Dashboard",
    subtitle: "G2P Bridge disbursements and bank reconciliation",
    brandTitle: "Refugee Uganda",
    brandSub: "Staff Analytics",
    roleChip: "Payments Analyst",
    filtersAriaLabel: "Payments Filters",
    sideCardText: "Uganda Refugee Payments · More data. Better decisions.",
    footerGoal:
      "Goal: Aggregates only (no beneficiary IDs, account numbers, or financial addresses) · Cash-only funnel · Fictional demo data",
    filterDefs: [
      { key: "programme", id: "br-prog", label: "Programme", metaKey: "programmes" },
      { key: "benefit_code", id: "br-code", label: "Benefit code", metaKey: "benefit_codes" },
      { key: "envelope_id", id: "br-env", label: "Envelope", metaKey: "envelopes" },
      { key: "payment_stage", id: "br-stg", label: "Payment stage", metaKey: "payment_stages" },
      { key: "envelope_source", id: "br-src", label: "Envelope source", metaKey: "envelope_sources", noAll: true },
    ],
  },
};
