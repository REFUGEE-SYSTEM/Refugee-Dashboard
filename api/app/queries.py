from dataclasses import dataclass
from typing import Any, Dict, List, Optional, Tuple


from .location_mapping import district_filter_keys


FORBIDDEN_PII_KEYS = frozenset(
    {
        "given_name",
        "first_name",
        "middle_name",
        "last_name",
        "record_name",
        "fathers_name",
        "mothers_name",
        "functional_record_id",
        "internal_record_id",
        "foundational_id",
        "record_image_document_id",
        "consent_document_id",
        "household_phone",
        "household_address",
        "place_of_birth",
        "beneficiary_id",
        "disbursement_id",
        "registrant_id",
        "bank_account",
        "bank_account_number",
        "financial_address",
        "fa_value",
    }
)


def suppress_count(value: Optional[int], small_count_threshold: int) -> Dict[str, Any]:
    """Optionally suppress small non-zero aggregate counts (< small_count_threshold)."""
    if value is None:
        return {"value": 0, "suppressed": False, "small_group": False}
    v = int(value)
    if small_count_threshold > 0 and 0 < v < small_count_threshold:
        return {
            "value": None,
            "suppressed": True,
            "threshold": small_count_threshold,
            "small_group": True,
        }
    return {"value": v, "suppressed": False, "small_group": False}


@dataclass(frozen=True)
class RegistryFilters:
    record_status: Optional[str] = None
    legal_status: Optional[str] = None
    gender: Optional[str] = None
    country_of_origin: Optional[str] = None
    has_household: Optional[str] = None  # "true" | "false" | None
    uasc_status: Optional[str] = None
    district: Optional[str] = None


DISTRICT_EXPR = "NULLIF(TRIM(current_settlement), '')"
NORMALIZED_SETTLEMENT_SQL = "REGEXP_REPLACE(UPPER(TRIM(COALESCE(current_settlement, ''))), '[\\s_-]+', ' ', 'g')"


def build_registry_where(f: RegistryFilters) -> Tuple[str, List[Any]]:
    clauses = ["1=1"]
    params: List[Any] = []
    if f.record_status:
        clauses.append("record_status = %s")
        params.append(f.record_status)
    if f.legal_status:
        clauses.append("legal_status = %s")
        params.append(f.legal_status)
    if f.gender:
        clauses.append("gender = %s")
        params.append(f.gender)
    if f.country_of_origin:
        clauses.append("country_of_origin = %s")
        params.append(f.country_of_origin)
    if f.has_household == "true":
        clauses.append("has_household = true")
    elif f.has_household == "false":
        clauses.append("has_household = false")
    elif f.has_household == "null":
        clauses.append("has_household IS NULL")
    if f.uasc_status:
        clauses.append("unaccompanied_separated_status = %s")
        params.append(f.uasc_status)
    if f.district:
        keys = district_filter_keys(f.district)
        clauses.append(f"{NORMALIZED_SETTLEMENT_SQL} = ANY(%s)")
        params.append(keys)
    return " AND ".join(clauses), params


def build_registry_kpi_sql(f: RegistryFilters) -> Tuple[str, List[Any]]:
    where, params = build_registry_where(f)
    sql = f"""
    SELECT
      COUNT(*) AS total_registered,
      COUNT(*) FILTER (WHERE record_status = 'ACTIVE') AS active_count,
      COUNT(*) FILTER (WHERE gender = 'FEMALE') AS female_count,
      COUNT(*) FILTER (WHERE gender = 'MALE') AS male_count,
      COUNT(*) FILTER (WHERE COALESCE(gender, '') NOT IN ('MALE', 'FEMALE')) AS gender_other_unknown,
      ROUND(100.0 * COUNT(*) FILTER (WHERE gender = 'FEMALE') / NULLIF(COUNT(*), 0), 1) AS pct_female,
      ROUND(100.0 * COUNT(*) FILTER (WHERE gender = 'MALE') / NULLIF(COUNT(*), 0), 1) AS pct_male,
      COUNT(*) FILTER (WHERE birth_date IS NOT NULL AND AGE(CURRENT_DATE, birth_date) < INTERVAL '18 years') AS children_u18,
      COUNT(*) FILTER (
        WHERE birth_date IS NOT NULL
          AND AGE(CURRENT_DATE, birth_date) >= INTERVAL '18 years'
          AND AGE(CURRENT_DATE, birth_date) < INTERVAL '31 years'
      ) AS youth_18_30,
      COUNT(*) FILTER (WHERE birth_date IS NOT NULL AND AGE(CURRENT_DATE, birth_date) >= INTERVAL '60 years') AS elderly_60_plus,
      COUNT(*) FILTER (WHERE unaccompanied_separated_status IN ('UNACCOMPANIED', 'SEPARATED') OR has_serious_medical_condition = true) AS uasc_or_medical,
      COUNT(*) FILTER (WHERE unaccompanied_separated_status IN ('UNACCOMPANIED', 'SEPARATED')) AS uasc_count,
      COUNT(*) FILTER (WHERE has_serious_medical_condition = true) AS medical_count,
      COUNT(*) FILTER (
        WHERE legal_status IN ('ASYLUM_SEEKER_LODGED', 'ASYLUM_SEEKER_PENDING_INTERVIEW', 'ASYLUM_SEEKER_PENDING_APPEAL')
      ) AS asylum_awaiting,
      COUNT(*) FILTER (
        WHERE COALESCE(wg_seeing, 'NO_DIFFICULTY') <> 'NO_DIFFICULTY'
           OR COALESCE(wg_hearing, 'NO_DIFFICULTY') <> 'NO_DIFFICULTY'
           OR COALESCE(wg_walking, 'NO_DIFFICULTY') <> 'NO_DIFFICULTY'
           OR COALESCE(wg_remembering, 'NO_DIFFICULTY') <> 'NO_DIFFICULTY'
           OR COALESCE(wg_self_care, 'NO_DIFFICULTY') <> 'NO_DIFFICULTY'
           OR COALESCE(wg_communicating, 'NO_DIFFICULTY') <> 'NO_DIFFICULTY'
      ) AS wg_disabilities
    FROM g2p_register_refugees
    WHERE {where}
    """.strip()
    return sql, params


def build_registry_grouped_sql(f: RegistryFilters, column: str, empty_label: str = "UNKNOWN") -> Tuple[str, List[Any]]:
    allowed = {"legal_status", "gender", "country_of_origin"}
    if column not in allowed:
        raise ValueError(f"Unsupported grouping column: {column}")
    where, params = build_registry_where(f)
    sql = f"""
    SELECT COALESCE(NULLIF({column}, ''), %s) AS label, COUNT(*) AS cnt
    FROM g2p_register_refugees
    WHERE {where}
    GROUP BY 1
    ORDER BY cnt DESC, label ASC
    """.strip()
    return sql, [empty_label, *params]


def build_registry_age_bands_sql(f: RegistryFilters) -> Tuple[str, List[Any]]:
    where, params = build_registry_where(f)
    sql = f"""
    SELECT
      CASE
        WHEN birth_date IS NULL THEN 'Unknown'
        WHEN AGE(CURRENT_DATE, birth_date) < INTERVAL '5 years' THEN '0-4'
        WHEN AGE(CURRENT_DATE, birth_date) < INTERVAL '12 years' THEN '5-11'
        WHEN AGE(CURRENT_DATE, birth_date) < INTERVAL '18 years' THEN '12-17'
        WHEN AGE(CURRENT_DATE, birth_date) < INTERVAL '31 years' THEN '18-30'
        WHEN AGE(CURRENT_DATE, birth_date) < INTERVAL '60 years' THEN '31-59'
        ELSE '60+'
      END AS age_band,
      COUNT(*) AS cnt,
      COUNT(*) FILTER (WHERE gender = 'FEMALE') AS female_cnt,
      COUNT(*) FILTER (WHERE gender = 'MALE') AS male_cnt
    FROM g2p_register_refugees
    WHERE {where}
    GROUP BY 1
    """.strip()
    return sql, params


def build_registry_districts_sql(f: RegistryFilters) -> Tuple[str, List[Any]]:
    where, params = build_registry_where(f)
    sql = f"""
    SELECT COALESCE(NULLIF({DISTRICT_EXPR}, ''), 'UNSPECIFIED') AS district,
           COUNT(*) AS cnt
    FROM g2p_register_refugees
    WHERE {where}
    GROUP BY 1
    ORDER BY cnt DESC, district ASC
    """.strip()
    return sql, params


def build_registry_composition_sql(f: RegistryFilters) -> Tuple[str, List[Any]]:
    where, params = build_registry_where(f)
    sql = f"""
    SELECT
      COUNT(*) AS total_count,
      COUNT(*) FILTER (WHERE has_household = true) AS hh_yes,
      COUNT(*) FILTER (WHERE has_household = false) AS hh_no,
      COUNT(*) FILTER (WHERE has_household IS NULL) AS hh_not_answered,
      ROUND(AVG(household_size) FILTER (WHERE has_household = true AND household_size IS NOT NULL), 1) AS avg_hh_size,
      COALESCE(SUM(household_size) FILTER (WHERE has_household = true AND household_size IS NOT NULL), 0) AS total_hh_people,
      COUNT(*) FILTER (WHERE unaccompanied_separated_status = 'UNACCOMPANIED') AS unaccompanied,
      COUNT(*) FILTER (WHERE unaccompanied_separated_status = 'SEPARATED') AS separated,
      COUNT(*) FILTER (WHERE has_serious_medical_condition = true) AS serious_medical,
      COUNT(*) FILTER (
        WHERE legal_status IN ('ASYLUM_SEEKER_LODGED', 'ASYLUM_SEEKER_PENDING_INTERVIEW', 'ASYLUM_SEEKER_PENDING_APPEAL')
      ) AS asylum_awaiting
    FROM g2p_register_refugees
    WHERE {where}
    """.strip()
    return sql, params


def build_registry_hh_size_buckets_sql(f: RegistryFilters) -> Tuple[str, List[Any]]:
    where, params = build_registry_where(f)
    sql = f"""
    SELECT
      CASE
        WHEN household_size <= 1 THEN '1'
        WHEN household_size = 2 THEN '2'
        WHEN household_size = 3 THEN '3'
        WHEN household_size = 4 THEN '4'
        WHEN household_size = 5 THEN '5'
        ELSE '6+'
      END AS bucket,
      COUNT(*) AS cnt
    FROM g2p_register_refugees
    WHERE {where} AND has_household = true AND household_size IS NOT NULL
    GROUP BY 1
    """.strip()
    return sql, params


@dataclass(frozen=True)
class PbmsFilters:
    programme: Optional[str] = None
    cycle_name: Optional[str] = None
    list_stage: Optional[str] = None
    approval_status: Optional[str] = None


def build_bgtask_where(f: PbmsFilters) -> Tuple[str, List[Any]]:
    clauses = ["1=1"]
    params: List[Any] = []
    if f.programme:
        clauses.append("e.benefit_program_mnemonic = %s")
        params.append(f.programme)
    if f.cycle_name:
        clauses.append("e.cycle_code_mnemonic = %s")
        params.append(f.cycle_name)
    return " AND ".join(clauses), params


def build_pbms_list_where(f: PbmsFilters) -> Tuple[str, List[Any]]:
    clauses = ["1=1"]
    params: List[Any] = []
    if f.programme:
        clauses.append("p.program_mnemonic = %s")
        params.append(f.programme)
    if f.cycle_name:
        clauses.append("COALESCE(dc.cycle_mnemonic, ec.cycle_name) = %s")
        params.append(f.cycle_name)
    if f.list_stage:
        clauses.append("bl.list_stage = %s")
        params.append(f.list_stage)
    if f.approval_status:
        clauses.append("bl.workflow_approval_status = %s")
        params.append(f.approval_status)
    return " AND ".join(clauses), params


@dataclass(frozen=True)
class BridgeFilters:
    programme: Optional[str] = None
    benefit_code: Optional[str] = None
    envelope_id: Optional[str] = None
    date_from: Optional[str] = None
    date_to: Optional[str] = None
    payment_stage: Optional[str] = None
    envelope_source: str = "pbms"  # "pbms" | "test" | "all"


BRIDGE_STAGE_CASE = """
CASE
  WHEN d.cancellation_status = 'CANCELLED' THEN 'CANCELLED'
  WHEN r.disbursement_id IS NOT NULL AND r.reversal_found = true THEN 'REVERSED'
  WHEN r.disbursement_id IS NOT NULL THEN 'RECONCILED'
  WHEN bc.sponsor_bank_dispatch_status = 'PROCESSED' THEN 'SENT_TO_BANK'
  WHEN fa.bank_account_number IS NOT NULL AND fa.bank_account_number <> '' THEN 'FA_RESOLVED'
  ELSE 'UNRESOLVED_OR_PENDING'
END
""".strip()


def build_bridge_envelope_where(
    f: BridgeFilters,
    pbms_programmes: Optional[List[str]] = None,
) -> Tuple[str, List[Any]]:
    clauses = ["COALESCE(e.benefit_type, 'CASH_DIGITAL') <> 'COMMODITY'"]
    params: List[Any] = []
    progs = list(pbms_programmes or [])
    if f.envelope_source == "pbms":
        clauses.append("e.benefit_program_mnemonic = ANY(%s)")
        params.append(progs if progs else ["__NONE__"])
    elif f.envelope_source == "test" and progs:
        clauses.append("NOT (e.benefit_program_mnemonic = ANY(%s))")
        params.append(progs)
    if f.programme:
        clauses.append("e.benefit_program_mnemonic = %s")
        params.append(f.programme)
    if f.benefit_code:
        clauses.append("e.benefit_code_mnemonic = %s")
        params.append(f.benefit_code)
    if f.envelope_id:
        clauses.append("e.id = %s")
        params.append(f.envelope_id)
    if f.date_from:
        clauses.append("e.created_at::date >= %s::date")
        params.append(f.date_from)
    if f.date_to:
        clauses.append("e.created_at::date <= %s::date")
        params.append(f.date_to)
    return " AND ".join(clauses), params


def build_bridge_disb_where(
    f: BridgeFilters,
    pbms_programmes: Optional[List[str]] = None,
) -> Tuple[str, List[Any]]:
    env_where, params = build_bridge_envelope_where(f, pbms_programmes)
    clauses = [env_where]
    if f.payment_stage:
        clauses.append(f"({BRIDGE_STAGE_CASE}) = %s")
        params.append(f.payment_stage)
    return " AND ".join(clauses), params


def build_bridge_funnel_sql(
    f: BridgeFilters,
    pbms_programmes: Optional[List[str]] = None,
) -> Tuple[str, List[Any]]:
    where, params = build_bridge_envelope_where(f, pbms_programmes)
    sql = f"""
    SELECT
      COUNT(DISTINCT e.id) AS envelopes,
      COALESCE(SUM(e.number_of_disbursements), 0) AS declared_disbursements,
      COALESCE(SUM(e.total_disbursement_quantity), 0) AS declared_amount,
      COUNT(DISTINCT CASE WHEN ec.funds_available_with_bank = 'FUNDS_AVAILABLE' THEN e.id END) AS funds_checked_envelopes,
      COUNT(DISTINCT CASE WHEN ec.funds_blocked_with_bank = 'FUNDS_BLOCK_SUCCESS' THEN e.id END) AS funds_blocked_envelopes,
      COALESCE(SUM(e.number_of_disbursements), 0) AS received_disbursements,
      COALESCE(SUM(ec.number_of_disbursements_shipped), 0) AS shipped_disbursements,
      COALESCE(SUM(ec.number_of_disbursements_reconciled), 0) AS reconciled_disbursements,
      COALESCE(SUM(ec.number_of_disbursements_reversed), 0) AS reversed_disbursements
    FROM disbursement_envelopes e
    LEFT JOIN envelope_batch_status_for_cash ec ON ec.disbursement_envelope_id = e.id
    WHERE {where}
    """.strip()
    return sql, params


def build_bridge_disbursement_stages_sql(
    f: BridgeFilters,
    pbms_programmes: Optional[List[str]] = None,
) -> Tuple[str, List[Any]]:
    where, params = build_bridge_disb_where(f, pbms_programmes)
    sql = f"""
    SELECT
      ({BRIDGE_STAGE_CASE}) AS payment_stage,
      COUNT(*) AS disbursement_count,
      COALESCE(SUM(d.disbursement_quantity), 0) AS total_amount,
      ROUND(AVG(EXTRACT(EPOCH FROM (r.created_at - e.created_at)))::numeric, 2) AS avg_sec_to_reconcile
    FROM disbursements d
    JOIN disbursement_envelopes e ON e.id = d.disbursement_envelope_id
    LEFT JOIN disbursement_batch_control bc ON bc.id = d.disbursement_batch_control_id
    LEFT JOIN disbursement_resolution_financial_address fa ON fa.disbursement_id = d.id
    LEFT JOIN disbursement_recons r ON r.disbursement_id = d.id
    WHERE {where}
    GROUP BY 1
    ORDER BY disbursement_count DESC, payment_stage ASC
    """.strip()
    return sql, params


def build_bridge_daily_disbursed_sql(
    f: BridgeFilters,
    pbms_programmes: Optional[List[str]] = None,
) -> Tuple[str, List[Any]]:
    where, params = build_bridge_disb_where(f, pbms_programmes)
    sql = f"""
    SELECT
      DATE_TRUNC('day', d.created_at)::date::text AS day,
      COUNT(*) AS disbursement_count,
      COALESCE(SUM(d.disbursement_quantity), 0)::float AS total_amount
    FROM disbursements d
    JOIN disbursement_envelopes e ON e.id = d.disbursement_envelope_id
    LEFT JOIN disbursement_batch_control bc ON bc.id = d.disbursement_batch_control_id
    LEFT JOIN disbursement_resolution_financial_address fa ON fa.disbursement_id = d.id
    LEFT JOIN disbursement_recons r ON r.disbursement_id = d.id
    WHERE {where}
    GROUP BY 1
    ORDER BY 1 ASC
    """.strip()
    return sql, params


def build_bridge_recon_errors_sql() -> str:
    return """
    SELECT COALESCE(error_reason, 'UNKNOWN') AS error_code, COUNT(*) AS error_count
    FROM disbursement_error_recons
    GROUP BY 1
    ORDER BY error_count DESC, error_code ASC
    """.strip()


def _format_cycle_short(cycle_name: str, fallback_idx: int) -> str:
    import re
    m = re.search(r"(\d+)\s*$", (cycle_name or "").strip())
    if m:
        return f"C{m.group(1)}"
    return f"C{fallback_idx}"


def build_bridge_ledger_envelopes_sql(
    f: BridgeFilters,
    pbms_programmes: Optional[List[str]] = None,
) -> Tuple[str, List[Any]]:
    where, params = build_bridge_envelope_where(f, pbms_programmes)
    extra = ""
    if f.payment_stage:
        extra = f"""
        AND EXISTS (
          SELECT 1
          FROM disbursements d
          LEFT JOIN disbursement_batch_control bc ON bc.id = d.disbursement_batch_control_id
          LEFT JOIN disbursement_resolution_financial_address fa ON fa.disbursement_id = d.id
          LEFT JOIN disbursement_recons r ON r.disbursement_id = d.id
          WHERE d.disbursement_envelope_id = e.id AND ({BRIDGE_STAGE_CASE}) = %s
        )
        """
        params.append(f.payment_stage)
    sql = f"""
    SELECT
      e.id AS envelope_id,
      e.benefit_program_mnemonic AS programme,
      e.cycle_code_mnemonic AS cycle_name,
      e.created_at,
      s.funds_blocked_reference_number AS block_ref
    FROM disbursement_envelopes e
    LEFT JOIN envelope_batch_status_for_cash s ON s.disbursement_envelope_id = e.id
    WHERE {where} {extra}
    ORDER BY e.created_at ASC, e.id ASC
    """.strip()
    return sql, params


def build_bridge_accounting_logs_sql() -> str:
    return """
    SELECT
      corresponding_block_reference_no AS blk,
      customer_reference_no AS cust_ref,
      debit_credit::text AS dc,
      COALESCE(transaction_amount, 0)::float AS amt,
      DATE_TRUNC('day', created_at)::date::text AS day_ts,
      TO_CHAR(DATE_TRUNC('hour', created_at), 'YYYY-MM-DD HH24:00') AS hour_ts
    FROM accounting_logs
    ORDER BY created_at ASC, id ASC
    """.strip()


def build_ledger_layers_payload(
    env_rows: List[Dict[str, Any]],
    log_rows: List[Dict[str, Any]],
    min_cell_size: int = 0,
) -> Dict[str, Any]:
    """Attribute bank ledger debits & credits to cash-only PBMS envelopes and time steps (aggregates only)."""
    by_block_ref: Dict[str, str] = {}
    env_meta: Dict[str, Dict[str, Any]] = {}
    for idx, e in enumerate(env_rows, start=1):
        eid = str(e["envelope_id"])
        prog = e.get("programme") or "Programme"
        cyc = e.get("cycle_name") or ""
        short_c = _format_cycle_short(cyc, idx)
        env_meta[eid] = {
            "label": f"{short_c} · {prog}",
            "debit_by_day": {},
            "credit_by_day": {},
            "debit_by_hour": {},
            "credit_by_hour": {},
            "total_debit": 0.0,
            "total_credit": 0.0,
            "tx_debit": 0,
            "tx_credit": 0,
        }
        ref = e.get("block_ref")
        if ref:
            by_block_ref[ref] = eid

    # Attribute DEBIT rows via block_ref; attribute CREDIT rows via paired DEBIT customer_reference_no
    cust_to_env: Dict[str, str] = {}
    attributed_logs: List[Tuple[str, str, float, str, str]] = []
    for row in log_rows:
        if (row.get("dc") or "").upper() != "DEBIT":
            continue
        eid = by_block_ref.get(row.get("blk") or "")
        if eid is None:
            continue
        if row.get("cust_ref"):
            cust_to_env[row["cust_ref"]] = eid
        amt = float(row.get("amt") or 0.0)
        attributed_logs.append((eid, "DEBIT", amt, row.get("day_ts") or "", row.get("hour_ts") or ""))

    for row in log_rows:
        if (row.get("dc") or "").upper() != "CREDIT":
            continue
        eid = cust_to_env.get(row.get("cust_ref") or "")
        if eid is None:
            eid = by_block_ref.get(row.get("blk") or "")
        if eid is None:
            continue
        amt = float(row.get("amt") or 0.0)
        attributed_logs.append((eid, "CREDIT", amt, row.get("day_ts") or "", row.get("hour_ts") or ""))

    days_set = {d for _, _, _, d, _ in attributed_logs if d}
    hours_set = {h for _, _, _, _, h in attributed_logs if h}
    step_unit = "day" if len(days_set) >= 6 else "hour"
    time_steps = sorted(days_set if step_unit == "day" else hours_set)

    for eid, dc, amt, day_ts, hour_ts in attributed_logs:
        meta = env_meta[eid]
        t_key = day_ts if step_unit == "day" else hour_ts
        if dc == "DEBIT":
            meta["total_debit"] += amt
            meta["tx_debit"] += 1
            if t_key:
                meta["debit_by_day" if step_unit == "day" else "debit_by_hour"][t_key] = (
                    meta["debit_by_day" if step_unit == "day" else "debit_by_hour"].get(t_key, 0.0) + amt
                )
        else:
            meta["total_credit"] += amt
            meta["tx_credit"] += 1
            if t_key:
                meta["credit_by_day" if step_unit == "day" else "credit_by_hour"][t_key] = (
                    meta["credit_by_day" if step_unit == "day" else "credit_by_hour"].get(t_key, 0.0) + amt
                )

    non_zero = [
        (eid, m)
        for eid, m in env_meta.items()
        if m["total_debit"] > 0 or m["total_credit"] > 0
    ]
    zero_envelopes = [
        {"id": f"env-z{idx}", "label": m["label"]}
        for idx, (_, m) in enumerate(
            [(eid, m) for eid, m in env_meta.items() if m["total_debit"] == 0 and m["total_credit"] == 0],
            start=1,
        )
    ]

    # Sort descending by total posted amount (largest at back)
    non_zero.sort(key=lambda x: (-(x[1]["total_debit"] + x[1]["total_credit"]), x[1]["label"]))

    d_map_key = "debit_by_day" if step_unit == "day" else "debit_by_hour"
    c_map_key = "credit_by_day" if step_unit == "day" else "credit_by_hour"

    layers: List[Dict[str, Any]] = []
    if len(non_zero) > 6:
        top_5 = non_zero[:5]
        rest = non_zero[5:]
        for idx, (_, m) in enumerate(top_5, start=1):
            layers.append({
                "id": f"env-{idx}",
                "label": m["label"],
                "total_debit": round(m["total_debit"], 2),
                "total_credit": round(m["total_credit"], 2),
                "tx_debit": suppress_count(m["tx_debit"], min_cell_size),
                "tx_credit": suppress_count(m["tx_credit"], min_cell_size),
                "debits": [round(m[d_map_key].get(t, 0.0), 2) for t in time_steps],
                "credits": [round(m[c_map_key].get(t, 0.0), 2) for t in time_steps],
            })
        other_deb = sum(m["total_debit"] for _, m in rest)
        other_cred = sum(m["total_credit"] for _, m in rest)
        other_tx_deb = sum(m["tx_debit"] for _, m in rest)
        other_tx_cred = sum(m["tx_credit"] for _, m in rest)
        layers.append({
            "id": "env-other",
            "label": f"Other envelopes ({len(rest)})",
            "total_debit": round(other_deb, 2),
            "total_credit": round(other_cred, 2),
            "tx_debit": suppress_count(other_tx_deb, min_cell_size),
            "tx_credit": suppress_count(other_tx_cred, min_cell_size),
            "debits": [round(sum(m[d_map_key].get(t, 0.0) for _, m in rest), 2) for t in time_steps],
            "credits": [round(sum(m[c_map_key].get(t, 0.0) for _, m in rest), 2) for t in time_steps],
        })
    else:
        for idx, (_, m) in enumerate(non_zero, start=1):
            layers.append({
                "id": f"env-{idx}",
                "label": m["label"],
                "total_debit": round(m["total_debit"], 2),
                "total_credit": round(m["total_credit"], 2),
                "tx_debit": suppress_count(m["tx_debit"], min_cell_size),
                "tx_credit": suppress_count(m["tx_credit"], min_cell_size),
                "debits": [round(m[d_map_key].get(t, 0.0), 2) for t in time_steps],
                "credits": [round(m[c_map_key].get(t, 0.0), 2) for t in time_steps],
            })

    tot_deb = round(sum(l["total_debit"] for l in layers), 2)
    tot_cred = round(sum(l["total_credit"] for l in layers), 2)
    # Order final layers BACK to FRONT by total descending (largest at back and lightest)
    layers.sort(key=lambda l: (-(l["total_debit"] + l["total_credit"]), l["label"]))
    diff = round(abs(tot_deb - tot_cred), 2)

    return {
        "step_unit": step_unit,
        "time_steps": time_steps,
        "layers": layers,
        "zero_envelopes": zero_envelopes,
        "balance": {
            "total_debit": tot_deb,
            "total_credit": tot_cred,
            "diff": diff,
            "balanced": diff < 0.01,
        },
        "small_count_threshold": min_cell_size,
    }


def build_bridge_envelopes_overview_sql(
    f: BridgeFilters,
    pbms_programmes: Optional[List[str]] = None,
) -> Tuple[str, List[Any]]:
    where, params = build_bridge_envelope_where(f, pbms_programmes)
    sql = f"""
    SELECT
      e.created_at::date::text AS envelope_date,
      e.benefit_program_mnemonic AS programme,
      e.benefit_code_mnemonic AS benefit_code,
      COALESCE(e.number_of_disbursements, 0) AS declared_count,
      COALESCE(e.total_disbursement_quantity, 0)::float AS declared_amount,
      COALESCE(ec.funds_available_with_bank, 'PENDING_CHECK') AS funds_available,
      COALESCE(ec.funds_blocked_with_bank, 'PENDING_CHECK') AS funds_blocked,
      COALESCE(ec.number_of_disbursements_shipped, 0) AS shipped_count,
      COALESCE(ec.number_of_disbursements_reconciled, 0) AS reconciled_count,
      COALESCE(ec.number_of_disbursements_reversed, 0) AS reversed_count
    FROM disbursement_envelopes e
    LEFT JOIN envelope_batch_status_for_cash ec ON ec.disbursement_envelope_id = e.id
    WHERE {where}
    ORDER BY e.created_at DESC, e.benefit_program_mnemonic ASC
    """.strip()
    return sql, params


AGE_GROUP_ORDER = ("0-4", "5-11", "12-17", "18-59", "60+")


def classify_person_status(entries: List[Dict[str, Any]]) -> str:
    """Assign exactly one exclusive person-level status.

    Priority:
      1. RECEIVED: at least one reconciled disbursement (amount > 0, no reversal).
      2. APPROVED: most recent list entry is APPROVED and not failed.
      3. PENDING: most recent list entry is PENDING and not failed.
      4. REJECTED: most recent list entry is REJECTED, eligibility failed, or envelope creation failed.
    """
    if not entries:
        return "REJECTED"
    if any(e.get("payment_status") == "RECEIVED" for e in entries):
        return "RECEIVED"
    latest = max(entries, key=lambda e: int(e.get("list_pk") or 0))
    if latest.get("is_failed") or latest.get("approval_status") == "REJECTED":
        return "REJECTED"
    if latest.get("approval_status") == "APPROVED":
        return "APPROVED"
    if latest.get("approval_status") == "PENDING":
        return "PENDING"
    return "REJECTED"


FAILURE_CATEGORY_DESCRIPTIONS: Dict[str, str] = {
    "Rejected at approval": "A reviewer rejected this beneficiary list during approval.",
    "Temporary system connection problem": "The registry or database connection was temporarily unavailable.",
    "Eligibility check could not be completed": "The automated eligibility rule check failed for this list.",
    "Payment envelope could not be created": "The payment envelope could not be generated for disbursement.",
    "Other issue (technical)": "An unexpected technical issue prevented list processing.",
}

_CONN_ERR_TOKENS = ("password", "connection", "psycopg", "operationalerror", "timeout", "could not connect")


def classify_list_failure_reason(
    approval_status: Optional[str],
    elig_status: Optional[str],
    elig_err: Optional[str],
    env_status: Optional[str],
    env_err: Optional[str],
    dbc_status: Optional[str],
    dbc_err: Optional[str],
) -> List[str]:
    """Classify a PBMS beneficiary list's failures into plain-language categories (never raw errors)."""
    cats: List[str] = []
    if (approval_status or "").upper() == "REJECTED":
        cats.append("Rejected at approval")
    if elig_status == "failed":
        low = (elig_err or "").lower()
        if any(tok in low for tok in _CONN_ERR_TOKENS):
            cats.append("Temporary system connection problem")
        else:
            cats.append("Eligibility check could not be completed")
    if env_status == "failed":
        low = (env_err or "").lower()
        if any(tok in low for tok in _CONN_ERR_TOKENS):
            cats.append("Temporary system connection problem")
        else:
            cats.append("Payment envelope could not be created")
    if dbc_status == "failed":
        low = (dbc_err or "").lower()
        if any(tok in low for tok in _CONN_ERR_TOKENS):
            cats.append("Temporary system connection problem")
        else:
            cats.append("Other issue (technical)")
    return cats


GEOJSON_DISTRICT_ALIASES: Dict[str, str] = {
    "Kalanga": "Kalangala",
    "Kitagwenga": "Kitagwenda",
    "Rubirzi": "Rubirizi",
    "Madi Okollo": "Madi-Okollo",
}
GEOJSON_IGNORED_FEATURES = ("Lake Victoria",)


def resolve_geojson_district_alias(name: Optional[str]) -> Optional[str]:
    """Map GeoJSON spelling variants to canonical district names; ignore non-district features."""
    if not name:
        return None
    cleaned = name.strip()
    if cleaned in GEOJSON_IGNORED_FEATURES:
        return None
    return GEOJSON_DISTRICT_ALIASES.get(cleaned, cleaned)


def age_group_from_birth_date(birth_date: Any, today: Any = None) -> str:
    """Map a birth_date to an aggregate age band without exposing exact age or DOB."""
    if birth_date is None:
        return "Unknown"
    from datetime import date

    ref = today or date.today()
    years = ref.year - birth_date.year - ((ref.month, ref.day) < (birth_date.month, birth_date.day))
    if years < 5:
        return "0-4"
    if years < 12:
        return "5-11"
    if years < 18:
        return "12-17"
    if years < 60:
        return "18-59"
    return "60+"
