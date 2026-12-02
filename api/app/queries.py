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
        "registrant_id",
        "bank_account",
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
