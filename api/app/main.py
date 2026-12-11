from contextlib import contextmanager
from typing import Any, Dict, List, Optional

import psycopg2
import psycopg2.extras
from fastapi import Depends, FastAPI, HTTPException, Query

from .bridge_metrics import (
    compute_cash_bridge_metrics,
    compute_cash_cycles_and_attention,
    compute_inkind_bridge_metrics,
)
from .cache import TTLCache
from .config import Settings, get_settings
from .location_mapping import map_settlement_to_district, normalize_key
from .queries import (
    AGE_GROUP_ORDER,
    FAILURE_CATEGORY_DESCRIPTIONS,
    BridgeFilters,
    PbmsFilters,
    RegistryFilters,
    age_group_from_birth_date,
    build_bgtask_where,
    build_bridge_accounting_logs_sql,
    build_bridge_cash_rows_sql,
    build_bridge_daily_disbursed_sql,
    build_bridge_disb_where,
    build_bridge_disbursement_stages_sql,
    build_bridge_envelope_where,
    build_bridge_envelopes_overview_sql,
    build_bridge_funnel_sql,
    build_bridge_ledger_envelopes_sql,
    build_bridge_recon_errors_sql,
    build_ledger_layers_payload,
    build_pbms_list_where,
    build_registry_age_bands_sql,
    build_registry_composition_sql,
    build_registry_districts_sql,
    build_registry_grouped_sql,
    build_registry_hh_size_buckets_sql,
    build_registry_kpi_sql,
    classify_list_failure_reason,
    classify_person_status,
    resolve_geojson_district_alias,
    suppress_count,
)

app = FastAPI(title="Refugee Dashboard Aggregate API", version="1.0.0")
_cache_by_ttl: Dict[int, TTLCache] = {}


def _get_cache(settings: Settings) -> TTLCache:
    ttl = settings.cache_ttl_seconds
    if ttl not in _cache_by_ttl:
        _cache_by_ttl[ttl] = TTLCache(ttl_seconds=ttl)
    return _cache_by_ttl[ttl]


@contextmanager
def _connect(host: str, port: int, dbname: str, user: str, password: str):
    conn = psycopg2.connect(
        host=host,
        port=port,
        dbname=dbname,
        user=user,
        password=password,
        connect_timeout=5,
    )
    try:
        yield conn
    finally:
        conn.close()


def _fetchall(conn, sql: str, params: List[Any] = None) -> List[Dict[str, Any]]:
    with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
        cur.execute(sql, params or [])
        return [dict(row) for row in cur.fetchall()]


def _fetchone(conn, sql: str, params: List[Any] = None) -> Dict[str, Any]:
    rows = _fetchall(conn, sql, params)
    return rows[0] if rows else {}


def _reg_filters(
    record_status: Optional[str] = Query(None),
    legal_status: Optional[str] = Query(None),
    gender: Optional[str] = Query(None),
    country_of_origin: Optional[str] = Query(None),
    has_household: Optional[str] = Query(None),
    uasc_status: Optional[str] = Query(None),
    district: Optional[str] = Query(None),
) -> RegistryFilters:
    return RegistryFilters(
        record_status=record_status or None,
        legal_status=legal_status or None,
        gender=gender or None,
        country_of_origin=country_of_origin or None,
        has_household=has_household or None,
        uasc_status=uasc_status or None,
        district=district or None,
    )


def _pbms_filters(
    programme: Optional[str] = Query(None),
    cycle_name: Optional[str] = Query(None),
    list_stage: Optional[str] = Query(None),
    approval_status: Optional[str] = Query(None),
) -> PbmsFilters:
    return PbmsFilters(
        programme=programme or None,
        cycle_name=cycle_name or None,
        list_stage=list_stage or None,
        approval_status=approval_status or None,
    )


@app.get("/ping")
def ping():
    return {"status": "ok"}


# ---------------- Dashboard 1: Refugee Registry ----------------

@app.get("/api/registry/filters")
def registry_filters(settings: Settings = Depends(get_settings)):
    cache = _get_cache(settings)

    def _load():
        with _connect(settings.db_host, settings.registry_port, settings.registry_db, settings.ro_user, settings.ro_password) as conn:
            def distinct_vals(col: str) -> List[str]:
                rows = _fetchall(
                    conn,
                    f"SELECT DISTINCT {col} AS v FROM g2p_register_refugees WHERE {col} IS NOT NULL AND {col} <> '' ORDER BY 1",
                )
                return [r["v"] for r in rows]

            return {
                "record_status": distinct_vals("record_status"),
                "legal_status": distinct_vals("legal_status"),
                "gender": distinct_vals("gender"),
                "country_of_origin": distinct_vals("country_of_origin"),
                "uasc_status": distinct_vals("unaccompanied_separated_status"),
                "has_household": ["true", "false", "null"],
            }

    return cache.get_or_set("reg:filters", _load)


@app.get("/api/registry/kpis")
def registry_kpis(
    f: RegistryFilters = Depends(_reg_filters),
    settings: Settings = Depends(get_settings),
):
    cache = _get_cache(settings)
    key = f"reg:kpis:{f}"

    def _load():
        sql, params = build_registry_kpi_sql(f)
        with _connect(settings.db_host, settings.registry_port, settings.registry_db, settings.ro_user, settings.ro_password) as conn:
            row = _fetchone(conn, sql, params)
        m = settings.min_cell_size
        return {
            "small_count_threshold": m,
            "total_registered": suppress_count(row.get("total_registered"), m),
            "active_count": suppress_count(row.get("active_count"), m),
            "pct_female": {"value": float(row.get("pct_female") or 0.0), "suppressed": False},
            "pct_male": {"value": float(row.get("pct_male") or 0.0), "suppressed": False},
            "female_count": suppress_count(row.get("female_count"), m),
            "male_count": suppress_count(row.get("male_count"), m),
            "gender_other_unknown": suppress_count(row.get("gender_other_unknown"), m),
            "children_u18": suppress_count(row.get("children_u18"), m),
            "youth_18_30": suppress_count(row.get("youth_18_30"), m),
            "elderly_60_plus": suppress_count(row.get("elderly_60_plus"), m),
            "uasc_or_medical": suppress_count(row.get("uasc_or_medical"), m),
            "uasc_count": suppress_count(row.get("uasc_count"), m),
            "medical_count": suppress_count(row.get("medical_count"), m),
            "asylum_awaiting": suppress_count(row.get("asylum_awaiting"), m),
            "wg_disabilities": suppress_count(row.get("wg_disabilities"), m),
        }

    return cache.get_or_set(key, _load)


def _reg_grouped(f: RegistryFilters, settings: Settings, col: str, cache_prefix: str):
    cache = _get_cache(settings)
    key = f"{cache_prefix}:{f}"

    def _load():
        sql, params = build_registry_grouped_sql(f, col)
        with _connect(settings.db_host, settings.registry_port, settings.registry_db, settings.ro_user, settings.ro_password) as conn:
            rows = _fetchall(conn, sql, params)
        m = settings.min_cell_size
        return {
            "items": [
                {"label": r["label"], **suppress_count(r["cnt"], m)}
                for r in rows
            ]
        }

    return cache.get_or_set(key, _load)


@app.get("/api/registry/charts/legal-status")
def registry_legal_status(f: RegistryFilters = Depends(_reg_filters), settings: Settings = Depends(get_settings)):
    return _reg_grouped(f, settings, "legal_status", "reg:legal")


@app.get("/api/registry/charts/gender")
def registry_gender(f: RegistryFilters = Depends(_reg_filters), settings: Settings = Depends(get_settings)):
    return _reg_grouped(f, settings, "gender", "reg:gender")


@app.get("/api/registry/charts/top-countries")
def registry_top_countries(f: RegistryFilters = Depends(_reg_filters), settings: Settings = Depends(get_settings)):
    return _reg_grouped(f, settings, "country_of_origin", "reg:countries")


@app.get("/api/registry/charts/age-bands")
def registry_age_bands(f: RegistryFilters = Depends(_reg_filters), settings: Settings = Depends(get_settings)):
    cache = _get_cache(settings)
    key = f"reg:age:{f}"
    order = ["0-4", "5-11", "12-17", "18-30", "31-59", "60+", "Unknown"]

    def _load():
        sql, params = build_registry_age_bands_sql(f)
        with _connect(settings.db_host, settings.registry_port, settings.registry_db, settings.ro_user, settings.ro_password) as conn:
            rows = _fetchall(conn, sql, params)
        by_band = {r["age_band"]: r for r in rows}
        m = settings.min_cell_size
        return {
            "items": [
                {
                    "label": band,
                    **suppress_count(by_band.get(band, {}).get("cnt", 0), m),
                    "female": suppress_count(by_band.get(band, {}).get("female_cnt", 0), m),
                    "male": suppress_count(by_band.get(band, {}).get("male_cnt", 0), m),
                }
                for band in order
                if band in by_band or band != "Unknown"
            ]
        }

    return cache.get_or_set(key, _load)


@app.get("/api/registry/charts/districts")
def registry_districts(f: RegistryFilters = Depends(_reg_filters), settings: Settings = Depends(get_settings)):
    cache = _get_cache(settings)
    key = f"reg:districts:{f}"

    def _load():
        sql, params = build_registry_districts_sql(f)
        with _connect(settings.db_host, settings.registry_port, settings.registry_db, settings.ro_user, settings.ro_password) as conn:
            rows = _fetchall(conn, sql, params)
        m = settings.min_cell_size
        total_count = sum(int(r["cnt"]) for r in rows)
        by_district: Dict[str, int] = {}
        unmapped: List[Dict[str, Any]] = []
        for r in rows:
            raw_val = r["district"]
            cnt = int(r["cnt"])
            if raw_val == "UNSPECIFIED":
                continue
            mapped = map_settlement_to_district(raw_val)
            if mapped:
                by_district[mapped] = by_district.get(mapped, 0) + cnt
            else:
                unmapped.append({"label": raw_val, **suppress_count(cnt, m)})
        matched_count = sum(by_district.values())
        sorted_districts = sorted(by_district.items(), key=lambda x: (-x[1], x[0]))
        return {
            "total_count": suppress_count(total_count, m),
            "matched_count": suppress_count(matched_count, m),
            "items": [
                {"label": d_name, "district": d_name, **suppress_count(cnt, m)}
                for d_name, cnt in sorted_districts
            ],
            "unmapped": unmapped,
        }

    return cache.get_or_set(key, _load)


@app.get("/api/registry/charts/composition")
def registry_composition(f: RegistryFilters = Depends(_reg_filters), settings: Settings = Depends(get_settings)):
    cache = _get_cache(settings)
    key = f"reg:composition:{f}"

    def _load():
        sql, params = build_registry_composition_sql(f)
        b_sql, b_params = build_registry_hh_size_buckets_sql(f)
        with _connect(settings.db_host, settings.registry_port, settings.registry_db, settings.ro_user, settings.ro_password) as conn:
            row = _fetchone(conn, sql, params)
            bucket_rows = _fetchall(conn, b_sql, b_params)
        m = settings.min_cell_size
        bucket_map = {r["bucket"]: int(r["cnt"]) for r in bucket_rows}
        bucket_order = ["1", "2", "3", "4", "5", "6+"]
        return {
            "total_count": suppress_count(row.get("total_count"), m),
            "hh_yes": suppress_count(row.get("hh_yes"), m),
            "hh_no": suppress_count(row.get("hh_no"), m),
            "hh_not_answered": suppress_count(row.get("hh_not_answered"), m),
            "avg_hh_size": float(row.get("avg_hh_size") or 0.0),
            "total_hh_people": suppress_count(row.get("total_hh_people"), m),
            "hh_size_buckets": [
                {"label": b, **suppress_count(bucket_map.get(b, 0), m)}
                for b in bucket_order
            ],
            "unaccompanied": suppress_count(row.get("unaccompanied"), m),
            "separated": suppress_count(row.get("separated"), m),
            "serious_medical": suppress_count(row.get("serious_medical"), m),
            "asylum_awaiting": suppress_count(row.get("asylum_awaiting"), m),
        }

    return cache.get_or_set(key, _load)


# ---------------- Dashboard 2: PBMS Programme ----------------

@app.get("/api/pbms/filters")
def pbms_filters(settings: Settings = Depends(get_settings)):
    cache = _get_cache(settings)

    def _load():
        with _connect(settings.db_host, settings.pbms_port, settings.pbms_db, settings.ro_user, settings.ro_password) as conn:
            progs = _fetchall(conn, "SELECT program_mnemonic AS name FROM g2p_program_definition ORDER BY id")
            cycles = _fetchall(
                conn,
                """
                SELECT DISTINCT p.program_mnemonic AS programme, dc.cycle_mnemonic AS cycle_name
                FROM g2p_disbursement_cycle dc
                JOIN g2p_program_definition p ON p.id = dc.program_id
                ORDER BY 1, 2
                """,
            )
            stages = _fetchall(conn, "SELECT DISTINCT list_stage FROM g2p_beneficiary_list WHERE list_stage IS NOT NULL ORDER BY 1")
            approvals = _fetchall(conn, "SELECT DISTINCT workflow_approval_status FROM g2p_beneficiary_list WHERE workflow_approval_status IS NOT NULL ORDER BY 1")
        return {
            "programmes": [r["name"] for r in progs],
            "cycles": cycles,
            "list_stages": [r["list_stage"] for r in stages],
            "approval_statuses": [r["workflow_approval_status"] for r in approvals],
        }

    return cache.get_or_set("pbms:filters", _load)


def _get_pbms_program_names(settings: Settings, f: PbmsFilters) -> List[str]:
    with _connect(settings.db_host, settings.pbms_port, settings.pbms_db, settings.ro_user, settings.ro_password) as conn:
        if f.programme:
            rows = _fetchall(conn, "SELECT program_mnemonic FROM g2p_program_definition WHERE program_mnemonic = %s", [f.programme])
        else:
            rows = _fetchall(conn, "SELECT program_mnemonic FROM g2p_program_definition")
    return [r["program_mnemonic"] for r in rows]


@app.get("/api/pbms/kpis")
def pbms_kpis(
    f: PbmsFilters = Depends(_pbms_filters),
    settings: Settings = Depends(get_settings),
):
    cache = _get_cache(settings)
    key = f"pbms:kpis:{f}"

    def _load():
        m = settings.min_cell_size
        pbms_where = ["1=1"]
        pbms_params: List[Any] = []
        if f.programme:
            pbms_where.append("p.program_mnemonic = %s")
            pbms_params.append(f.programme)
        dc_where = list(pbms_where)
        dc_params = list(pbms_params)
        if f.cycle_name:
            dc_where.append("dc.cycle_mnemonic = %s")
            dc_params.append(f.cycle_name)

        with _connect(settings.db_host, settings.pbms_port, settings.pbms_db, settings.ro_user, settings.ro_password) as conn:
            p_cnt = _fetchone(
                conn,
                f"SELECT COUNT(DISTINCT p.id) AS cnt FROM g2p_program_definition p WHERE {' AND '.join(pbms_where)}",
                pbms_params,
            ).get("cnt", 0)
            dc_cnt = _fetchone(
                conn,
                f"""
                SELECT COUNT(DISTINCT dc.id) AS cnt
                FROM g2p_disbursement_cycle dc
                JOIN g2p_program_definition p ON p.id = dc.program_id
                WHERE {' AND '.join(dc_where)}
                """,
                dc_params,
            ).get("cnt", 0)
            prog_names = _fetchall(
                conn,
                f"SELECT program_mnemonic FROM g2p_program_definition p WHERE {' AND '.join(pbms_where)}",
                pbms_params,
            )
            allowed_progs = [r["program_mnemonic"] for r in prog_names]

        bg_where, bg_params = build_bgtask_where(f)
        # If list_stage == 'enrollment' or approval_status == 'REJECTED'/'PENDING' with no disbursement envelopes:
        with _connect(settings.db_host, settings.pbms_port, settings.bgtask_db, settings.ro_user, settings.ro_password) as conn:
            bg_row = _fetchone(
                conn,
                f"""
                SELECT
                  COUNT(DISTINCT CASE WHEN (elem->>'entitlement')::numeric > 0 THEN elem->>'beneficiary_id' END) AS distinct_entitled,
                  COALESCE(SUM(DISTINCT_ENV.total_qty), 0) AS total_fund
                FROM (
                  SELECT e.id, e.total_disbursement_quantity AS total_qty
                  FROM disbursement_envelope e
                  WHERE {bg_where} AND COALESCE(e.benefit_type, 'CASH_DIGITAL') <> 'COMMODITY'
                ) DISTINCT_ENV
                LEFT JOIN disbursement_batch db ON db.disbursement_envelope_id = DISTINCT_ENV.id
                LEFT JOIN LATERAL jsonb_array_elements(db.disbursements::jsonb) AS elem ON true
                """,
                bg_params,
            )
            env_sum_row = _fetchone(
                conn,
                f"""
                SELECT
                  COALESCE(SUM(e.total_disbursement_quantity) FILTER (WHERE COALESCE(e.benefit_type, 'CASH_DIGITAL') <> 'COMMODITY'), 0) AS total_fund
                FROM disbursement_envelope e
                WHERE {bg_where} AND COALESCE(e.benefit_type, 'CASH_DIGITAL') <> 'COMMODITY'
                """,
                bg_params,
            )
            commodity_rows = _fetchall(
                conn,
                f"""
                SELECT e.benefit_program_mnemonic AS programme,
                       COALESCE(NULLIF(e.measurement_unit, ''), 'UNITS') AS unit,
                       COUNT(DISTINCT e.id) AS cycles,
                       COALESCE(SUM(e.total_disbursement_quantity), 0) AS quantity
                FROM disbursement_envelope e
                WHERE {bg_where} AND COALESCE(e.benefit_type, 'CASH_DIGITAL') <> 'COMMODITY' AND e.benefit_type = 'COMMODITY'
                GROUP BY 1, 2
                ORDER BY 1, 2
                """,
                bg_params,
            )

        blocked_fund = 0.0
        if allowed_progs:
            br_clauses = ["ec.funds_blocked_with_bank = 'FUNDS_BLOCK_SUCCESS'", "e.benefit_program_mnemonic = ANY(%s)"]
            br_params: List[Any] = [allowed_progs]
            if f.cycle_name:
                br_clauses.append("e.cycle_code_mnemonic = %s")
                br_params.append(f.cycle_name)
            with _connect(settings.db_host, settings.bridge_port, settings.bridge_db, settings.ro_user, settings.ro_password) as conn:
                br_row = _fetchone(
                    conn,
                    f"""
                    SELECT COALESCE(SUM(e.total_disbursement_quantity), 0) AS blocked_fund
                    FROM disbursement_envelopes e
                    JOIN envelope_batch_status_for_cash ec ON ec.disbursement_envelope_id = e.id
                    WHERE {' AND '.join(br_clauses)}
                    """,
                    br_params,
                )
                blocked_fund = float(br_row.get("blocked_fund") or 0)

        with _connect(settings.db_host, settings.spar_port, settings.spar_db, settings.ro_user, settings.ro_password) as conn:
            spar_row = _fetchone(conn, "SELECT COUNT(*) FILTER (WHERE active = true) AS active_cnt FROM id_fa_mappings")

        return {
            "programmes": suppress_count(p_cnt, m),
            "disbursement_cycles": suppress_count(dc_cnt, m),
            "distinct_people_entitled": suppress_count(bg_row.get("distinct_entitled"), m),
            "total_fund_ugx": {"value": float(env_sum_row.get("total_fund") or 0), "suppressed": False},
            "funds_blocked_ugx": {"value": blocked_fund, "suppressed": False},
            "active_spar_mappings": suppress_count(spar_row.get("active_cnt"), m),
            "commodity_summary": [
                {
                    "programme": r["programme"],
                    "unit": r["unit"],
                    "cycles": int(r["cycles"] or 0),
                    "quantity": float(r["quantity"] or 0),
                }
                for r in commodity_rows
            ],
        }

    return cache.get_or_set(key, _load)


@app.get("/api/pbms/charts/cycle-breakdown")
def pbms_cycle_breakdown(f: PbmsFilters = Depends(_pbms_filters), settings: Settings = Depends(get_settings)):
    cache = _get_cache(settings)
    key = f"pbms:breakdown:{f}"

    def _load():
        m = settings.min_cell_size
        bg_where, bg_params = build_bgtask_where(f)
        with _connect(settings.db_host, settings.pbms_port, settings.bgtask_db, settings.ro_user, settings.ro_password) as conn:
            bg_rows = _fetchall(
                conn,
                f"""
                SELECT
                  e.benefit_program_mnemonic AS programme,
                  e.cycle_code_mnemonic AS cycle_name,
                  COALESCE(e.benefit_type, 'CASH_DIGITAL') AS benefit_type,
                  COALESCE(NULLIF(e.measurement_unit, ''), 'UGX') AS measurement_unit,
                  e.number_of_beneficiaries AS declared_count,
                  COUNT(*) FILTER (WHERE (elem->>'entitlement')::numeric > 0) AS entitled_count,
                  e.total_disbursement_quantity AS total_fund
                FROM disbursement_envelope e
                LEFT JOIN disbursement_batch db ON db.disbursement_envelope_id = e.id
                LEFT JOIN LATERAL jsonb_array_elements(db.disbursements::jsonb) AS elem ON true
                WHERE {bg_where} AND COALESCE(e.benefit_type, 'CASH_DIGITAL') <> 'COMMODITY'
                GROUP BY e.id, e.benefit_program_mnemonic, e.cycle_code_mnemonic, e.benefit_type, e.measurement_unit, e.number_of_beneficiaries, e.total_disbursement_quantity
                ORDER BY e.benefit_program_mnemonic, e.cycle_code_mnemonic
                """,
                bg_params,
            )
        return {
            "items": [
                {
                    "label": f"{r['programme']} — {r['cycle_name']}",
                    "programme": r["programme"],
                    "cycle_name": r["cycle_name"],
                    "benefit_type": r["benefit_type"],
                    "measurement_unit": r["measurement_unit"],
                    "declared": suppress_count(r["declared_count"], m),
                    "entitled": suppress_count(r["entitled_count"], m),
                    "total_fund": float(r["total_fund"] or 0),
                }
                for r in bg_rows
            ]
        }

    return cache.get_or_set(key, _load)


@app.get("/api/pbms/charts/status-donut")
def pbms_status_donut(f: PbmsFilters = Depends(_pbms_filters), settings: Settings = Depends(get_settings)):
    cache = _get_cache(settings)
    key = f"pbms:status_donut:{f}"

    def _load():
        m = settings.min_cell_size
        where, params = build_pbms_list_where(f)
        with _connect(settings.db_host, settings.pbms_port, settings.pbms_db, settings.ro_user, settings.ro_password) as conn:
            rows = _fetchall(
                conn,
                f"""
                SELECT
                  CASE
                    WHEN bl.list_stage = 'enrollment' THEN 'enrolment:' || COALESCE(bl.eligibility_process_status, 'unknown')
                    ELSE 'env:' || COALESCE(bl.envelope_creation_status, 'unknown') || ' / batch:' || COALESCE(bl.disbursement_batch_creation_status, 'unknown')
                  END AS status_label,
                  COUNT(*) AS cnt
                FROM g2p_beneficiary_list bl
                JOIN g2p_program_definition p ON p.id = bl.program_id
                LEFT JOIN g2p_disbursement_cycle dc ON dc.id = bl.disbursement_cycle_id
                LEFT JOIN g2p_enrollment_cycle ec ON ec.id = bl.enrollment_cycle_id
                WHERE {where}
                GROUP BY 1
                ORDER BY cnt DESC, 1 ASC
                """,
                params,
            )
        return {"items": [{"label": r["status_label"], **suppress_count(r["cnt"], m)} for r in rows]}

    return cache.get_or_set(key, _load)


@app.get("/api/pbms/charts/entitlement-bands")
def pbms_entitlement_bands(f: PbmsFilters = Depends(_pbms_filters), settings: Settings = Depends(get_settings)):
    cache = _get_cache(settings)
    key = f"pbms:bands:{f}"
    order = ["0 (Not entitled)", "1-49", "50", "51-99", "100+"]

    def _load():
        m = settings.min_cell_size
        bg_where, bg_params = build_bgtask_where(f)
        with _connect(settings.db_host, settings.pbms_port, settings.bgtask_db, settings.ro_user, settings.ro_password) as conn:
            rows = _fetchall(
                conn,
                f"""
                SELECT
                  CASE
                    WHEN COALESCE((elem->>'entitlement')::numeric, 0) <= 0 THEN '0 (Not entitled)'
                    WHEN (elem->>'entitlement')::numeric < 50 THEN '1-49'
                    WHEN (elem->>'entitlement')::numeric = 50 THEN '50'
                    WHEN (elem->>'entitlement')::numeric < 100 THEN '51-99'
                    ELSE '100+'
                  END AS band,
                  COUNT(*) AS cnt
                FROM disbursement_envelope e
                JOIN disbursement_batch db ON db.disbursement_envelope_id = e.id
                CROSS JOIN LATERAL jsonb_array_elements(db.disbursements::jsonb) AS elem
                WHERE {bg_where} AND COALESCE(e.benefit_type, 'CASH_DIGITAL') <> 'COMMODITY'
                GROUP BY 1
                """,
                bg_params,
            )
        by_band = {r["band"]: r["cnt"] for r in rows}
        return {"items": [{"label": b, **suppress_count(by_band.get(b, 0), m)} for b in order if by_band.get(b, 0) > 0 or not rows]}

    return cache.get_or_set(key, _load)


@app.get("/api/pbms/charts/top-programmes")
def pbms_top_programmes(f: PbmsFilters = Depends(_pbms_filters), settings: Settings = Depends(get_settings)):
    cache = _get_cache(settings)
    key = f"pbms:top_progs:{f}"

    def _load():
        m = settings.min_cell_size
        p_where = ["1=1"]
        p_params: List[Any] = []
        if f.programme:
            p_where.append("p.program_mnemonic = %s")
            p_params.append(f.programme)
        with _connect(settings.db_host, settings.pbms_port, settings.pbms_db, settings.ro_user, settings.ro_password) as conn:
            progs = _fetchall(
                conn,
                f"""
                SELECT p.program_mnemonic, p.target_registry,
                       COUNT(DISTINCT dc.id) AS disb_cycles,
                       COUNT(DISTINCT ec.id) AS enrol_cycles
                FROM g2p_program_definition p
                LEFT JOIN g2p_disbursement_cycle dc ON dc.program_id = p.id
                LEFT JOIN g2p_enrollment_cycle ec ON ec.program_id = p.id
                WHERE {' AND '.join(p_where)}
                GROUP BY p.id, p.program_mnemonic, p.target_registry
                ORDER BY p.id
                """,
                p_params,
            )
        bg_where, bg_params = build_bgtask_where(f)
        with _connect(settings.db_host, settings.pbms_port, settings.bgtask_db, settings.ro_user, settings.ro_password) as conn:
            totals = _fetchall(
                conn,
                f"""
                SELECT e.benefit_program_mnemonic AS programme,
                       COUNT(DISTINCT e.id) AS envelopes,
                       COALESCE(SUM(e.total_disbursement_quantity) FILTER (WHERE COALESCE(e.benefit_type, 'CASH_DIGITAL') <> 'COMMODITY'), 0) AS total_fund,
                       COALESCE(SUM(e.total_disbursement_quantity) FILTER (WHERE e.benefit_type = 'COMMODITY'), 0) AS commodity_qty,
                       MAX(e.measurement_unit) FILTER (WHERE e.benefit_type = 'COMMODITY') AS commodity_unit
                FROM disbursement_envelope e
                WHERE {bg_where}
                GROUP BY 1
                """,
                bg_params,
            )
        tot_map = {r["programme"]: r for r in totals}
        allowed_progs = [p["program_mnemonic"] for p in progs]
        blocked_map: Dict[str, float] = {}
        if allowed_progs:
            br_clauses = ["ec.funds_blocked_with_bank = 'FUNDS_BLOCK_SUCCESS'", "e.benefit_program_mnemonic = ANY(%s)"]
            br_params: List[Any] = [allowed_progs]
            if f.cycle_name:
                br_clauses.append("e.cycle_code_mnemonic = %s")
                br_params.append(f.cycle_name)
            with _connect(settings.db_host, settings.bridge_port, settings.bridge_db, settings.ro_user, settings.ro_password) as conn:
                br_rows = _fetchall(
                    conn,
                    f"""
                    SELECT e.benefit_program_mnemonic AS programme,
                           COALESCE(SUM(e.total_disbursement_quantity), 0) AS blocked_fund
                    FROM disbursement_envelopes e
                    JOIN envelope_batch_status_for_cash ec ON ec.disbursement_envelope_id = e.id
                    WHERE {' AND '.join(br_clauses)}
                    GROUP BY 1
                    """,
                    br_params,
                )
                blocked_map = {r["programme"]: float(r["blocked_fund"] or 0) for r in br_rows}
        items = []
        for p in progs:
            name = p["program_mnemonic"]
            t = tot_map.get(name, {})
            amt = float(t.get("total_fund") or 0)
            blocked_amt = blocked_map.get(name, 0.0)
            envs = int(t.get("envelopes") or 0)
            note = f"{envs} envelope(s)" if envs > 0 else "No envelopes created yet (pending/failed)"
            items.append(
                {
                    "programme": name,
                    "disbursement_cycles": suppress_count(p["disb_cycles"], m),
                    "enrolment_cycles": suppress_count(p["enrol_cycles"], m),
                    "total_fund_ugx": amt,
                    "blocked_fund_ugx": blocked_amt,
                    "commodity_qty": float(t.get("commodity_qty") or 0),
                    "commodity_unit": t.get("commodity_unit") or "",
                    "note": note,
                }
            )
        items.sort(key=lambda x: (-x["total_fund_ugx"], x["programme"]))
        return {"items": items}

    return cache.get_or_set(key, _load)


@app.get("/api/pbms/charts/stage-summary")
def pbms_stage_summary(f: PbmsFilters = Depends(_pbms_filters), settings: Settings = Depends(get_settings)):
    cache = _get_cache(settings)
    key = f"pbms:stage_summary:{f}"

    def _load():
        m = settings.min_cell_size
        where, params = build_pbms_list_where(f)
        with _connect(settings.db_host, settings.pbms_port, settings.pbms_db, settings.ro_user, settings.ro_password) as conn:
            rows = _fetchall(
                conn,
                f"""
                SELECT
                  COALESCE(bl.list_stage, 'unknown') AS list_stage,
                  COALESCE(bl.workflow_approval_status, 'UNKNOWN') AS approval_status,
                  COUNT(*) AS cnt
                FROM g2p_beneficiary_list bl
                JOIN g2p_program_definition p ON p.id = bl.program_id
                LEFT JOIN g2p_disbursement_cycle dc ON dc.id = bl.disbursement_cycle_id
                LEFT JOIN g2p_enrollment_cycle ec ON ec.id = bl.enrollment_cycle_id
                WHERE {where}
                GROUP BY 1, 2
                ORDER BY cnt DESC, 1 ASC, 2 ASC
                """,
                params,
            )
        return {
            "items": [
                {
                    "list_stage": r["list_stage"],
                    "approval_status": r["approval_status"],
                    "label": f"{r['list_stage']}:{r['approval_status']}",
                    **suppress_count(r["cnt"], m),
                }
                for r in rows
            ]
        }

    return cache.get_or_set(key, _load)


@app.get("/api/pbms/charts/trend")
def pbms_trend(f: PbmsFilters = Depends(_pbms_filters), settings: Settings = Depends(get_settings)):
    cache = _get_cache(settings)
    key = f"pbms:trend:{f}"

    def _load():
        bg_where, bg_params = build_bgtask_where(f)
        with _connect(settings.db_host, settings.pbms_port, settings.bgtask_db, settings.ro_user, settings.ro_password) as conn:
            rows = _fetchall(
                conn,
                f"""
                WITH daily AS (
                  SELECT COALESCE(e.disbursement_schedule_date, CURRENT_DATE)::date AS d,
                         SUM(e.total_disbursement_quantity) AS daily_qty
                  FROM disbursement_envelope e
                  WHERE {bg_where} AND COALESCE(e.benefit_type, 'CASH_DIGITAL') <> 'COMMODITY'
                  GROUP BY 1
                )
                SELECT d::text AS date,
                       daily_qty::float AS daily_amount,
                       SUM(daily_qty) OVER (ORDER BY d)::float AS cumulative_amount
                FROM daily
                ORDER BY d ASC
                """,
                bg_params,
            )
        return {"items": rows}

    return cache.get_or_set(key, _load)


def _ben_filters(
    programme: Optional[str] = Query(None),
    cycle_name: Optional[str] = Query(None),
    approval_status: Optional[str] = Query(None),
    payment_status: Optional[str] = Query(None),
    region: Optional[str] = Query(None),
    settlement: Optional[str] = Query(None),
    gender: Optional[str] = Query(None),
    age_group: Optional[str] = Query(None),
) -> Dict[str, Optional[str]]:
    return {
        "programme": programme or None,
        "cycle_name": cycle_name or None,
        "approval_status": approval_status or None,
        "payment_status": payment_status or None,
        "region": region or None,
        "settlement": settlement or None,
        "gender": gender or None,
        "age_group": age_group or None,
    }


def _load_beneficiary_dataset(settings: Settings) -> Dict[str, Any]:
    cache = _get_cache(settings)

    def _build():
        with _connect(settings.db_host, settings.registry_port, settings.registry_db, settings.ro_user, settings.ro_password) as conn:
            reg_rows = _fetchall(
                conn,
                """
                SELECT internal_record_id, functional_record_id, gender, birth_date,
                       current_region, current_settlement
                FROM g2p_register_refugees
                """,
            )
            loc_rows = []
            try:
                loc_rows = _fetchall(
                    conn,
                    "SELECT code, display, kind, district, region FROM ref_settlement_location ORDER BY region, display",
                )
            except psycopg2.Error:
                conn.rollback()
                loc_rows = []

        with _connect(settings.db_host, settings.pbms_port, settings.pbms_db, settings.ro_user, settings.ro_password) as conn:
            progs = _fetchall(conn, "SELECT program_mnemonic AS name FROM g2p_program_definition ORDER BY id")
            cycles = _fetchall(
                conn,
                """
                SELECT DISTINCT p.program_mnemonic AS programme, dc.cycle_mnemonic AS cycle_name
                FROM g2p_disbursement_cycle dc
                JOIN g2p_program_definition p ON p.id = dc.program_id
                ORDER BY 1, 2
                """,
            )
            lists = _fetchall(
                conn,
                """
                SELECT bl.id AS list_pk,
                       bl.beneficiary_list_id, p.program_mnemonic AS programme,
                       COALESCE(dc.cycle_mnemonic, ec.cycle_name, 'Cycle') AS cycle_name,
                       bl.list_stage,
                       COALESCE(bl.workflow_approval_status, 'PENDING') AS approval_status,
                       bl.eligibility_process_status,
                       bl.envelope_creation_status,
                       bl.disbursement_batch_creation_status,
                       bl.eligibility_latest_error_code,
                       bl.envelope_creation_latest_error_code,
                       bl.dbc_latest_error_code
                FROM g2p_beneficiary_list bl
                JOIN g2p_program_definition p ON p.id = bl.program_id
                LEFT JOIN g2p_disbursement_cycle dc ON dc.id = bl.disbursement_cycle_id
                LEFT JOIN g2p_enrollment_cycle ec ON ec.id = bl.enrollment_cycle_id
                """,
            )

        with _connect(settings.db_host, settings.pbms_port, settings.bgtask_db, settings.ro_user, settings.ro_password) as conn:
            details = _fetchall(
                conn,
                """
                SELECT bld.beneficiary_list_id,
                       elem->>'registrant_id' AS rid,
                       CASE
                         WHEN jsonb_typeof(elem->'entitlement') = 'number'
                           THEN (elem->>'entitlement')::numeric::float
                         ELSE 0.0
                       END AS entitlement
                FROM beneficiary_list_details bld
                CROSS JOIN LATERAL jsonb_array_elements(bld.registrant_details::jsonb) AS elem
                """,
            )
            bg_inkind = _fetchall(
                conn,
                """
                SELECT e.benefit_program_mnemonic AS programme,
                       e.cycle_code_mnemonic AS cycle_name,
                       COALESCE(NULLIF(e.measurement_unit, ''), 'UNITS') AS unit,
                       COALESCE(SUM(e.number_of_beneficiaries), 0)::int AS beneficiaries,
                       COALESCE(SUM(e.total_disbursement_quantity), 0)::float AS entitled_qty
                FROM disbursement_envelope e
                WHERE COALESCE(e.benefit_type, 'CASH_DIGITAL') <> 'CASH_DIGITAL'
                GROUP BY 1, 2, 3
                ORDER BY 1, 2, 3
                """,
            )

        with _connect(settings.db_host, settings.bridge_port, settings.bridge_db, settings.ro_user, settings.ro_password) as conn:
            recons = _fetchall(
                conn,
                """
                SELECT d.beneficiary_id AS rid,
                       e.benefit_program_mnemonic AS programme,
                       e.cycle_code_mnemonic AS cycle_name,
                       COALESCE(d.disbursement_quantity, 0)::float AS amt
                FROM disbursements d
                JOIN disbursement_envelopes e ON e.id = d.disbursement_envelope_id
                JOIN disbursement_recons r ON r.disbursement_id = d.id
                WHERE COALESCE(r.reversal_found, false) = false
                  AND COALESCE(d.disbursement_quantity, 0) > 0
                  AND COALESCE(e.benefit_type, 'CASH_DIGITAL') <> 'COMMODITY'
                  AND LEFT(e.id, 10) <> 'smoke-env-'
                """,
            )
            br_inkind_envs = _fetchall(
                conn,
                """
                SELECT e.id,
                       e.benefit_program_mnemonic AS programme,
                       e.cycle_code_mnemonic AS cycle_name,
                       COALESCE(NULLIF(e.benefit_code_mnemonic, ''), e.benefit_program_mnemonic) AS item_name,
                       COALESCE(NULLIF(e.measurement_unit, ''), 'UNITS') AS unit,
                       COALESCE(e.number_of_disbursements, 0)::int AS env_beneficiaries,
                       COALESCE(e.total_disbursement_quantity, 0)::float AS entitled_qty
                FROM disbursement_envelopes e
                WHERE COALESCE(e.benefit_type, 'CASH_DIGITAL') <> 'CASH_DIGITAL'
                  AND LEFT(e.id, 10) <> 'smoke-env-'
                ORDER BY 2, 3, 4, 5
                """,
            )
            try:
                deliv_sum_rows = _fetchall(
                    conn,
                    """
                    SELECT disbursement_envelope_id, kits_confirmed
                    FROM public.delivery_confirmations_summary
                    """,
                )
                deliv_by_env = {
                    str(r["disbursement_envelope_id"]): float(r.get("kits_confirmed") or 0.0)
                    for r in deliv_sum_rows
                }
            except psycopg2.Error:
                conn.rollback()
                deliv_by_env = {}

            br_inkind_agg: Dict[tuple, Dict[str, Any]] = {}
            for erow in br_inkind_envs:
                key_ik = (erow["programme"], erow["cycle_name"], erow["item_name"], erow["unit"])
                agg = br_inkind_agg.setdefault(
                    key_ik,
                    {
                        "programme": erow["programme"],
                        "cycle_name": erow["cycle_name"],
                        "item_name": erow["item_name"],
                        "unit": erow["unit"],
                        "env_beneficiaries": 0,
                        "entitled_qty": 0.0,
                        "delivered_qty": 0.0,
                    },
                )
                agg["env_beneficiaries"] += int(erow.get("env_beneficiaries") or 0)
                agg["entitled_qty"] += float(erow.get("entitled_qty") or 0.0)
                agg["delivered_qty"] += deliv_by_env.get(str(erow["id"]), 0.0)
            br_inkind = list(br_inkind_agg.values())

        reg_map = {r["internal_record_id"]: r for r in reg_rows if r.get("internal_record_id")}
        list_map = {l["beneficiary_list_id"]: l for l in lists if l.get("beneficiary_list_id")}
        loc_by_code = {normalize_key(l["code"]): l for l in loc_rows if l.get("code")}

        recon_by_key: Dict[tuple, float] = {}
        recon_by_rid: Dict[str, float] = {}
        for rc in recons:
            rid = rc.get("rid")
            if not rid:
                continue
            key = (rid, rc.get("programme"), rc.get("cycle_name"))
            recon_by_key[key] = recon_by_key.get(key, 0.0) + float(rc.get("amt") or 0.0)
            recon_by_rid[rid] = recon_by_rid.get(rid, 0.0) + float(rc.get("amt") or 0.0)

        people_map: Dict[str, Dict[str, Any]] = {}
        for d in details:
            rid = d.get("rid")
            if not rid:
                continue
            linfo = list_map.get(d.get("beneficiary_list_id"))
            if not linfo:
                continue
            reg = reg_map.get(rid, {})
            if rid not in people_map:
                sett_raw = (reg.get("current_settlement") or "").strip()
                reg_raw = (reg.get("current_region") or "").strip().upper()
                loc_row = loc_by_code.get(normalize_key(sett_raw)) if sett_raw else None
                district = map_settlement_to_district(sett_raw) if sett_raw else None
                if not district and loc_row and loc_row.get("district"):
                    district = map_settlement_to_district(loc_row["district"])
                district = resolve_geojson_district_alias(district)
                region = reg_raw or (loc_row["region"].upper() if loc_row and loc_row.get("region") else "NOT_RECORDED")
                settlement = sett_raw or "NOT_RECORDED"
                people_map[rid] = {
                    "sex": (reg.get("gender") or "UNKNOWN").upper(),
                    "age_group": age_group_from_birth_date(reg.get("birth_date")),
                    "region": region,
                    "settlement": settlement,
                    "district": district,
                    "entries": [],
                }
            prog = linfo["programme"]
            cyc = linfo["cycle_name"]
            app_st = linfo["approval_status"]
            is_failed = (
                app_st == "REJECTED"
                or linfo.get("eligibility_process_status") == "failed"
                or linfo.get("envelope_creation_status") == "failed"
            )
            paid_amt = recon_by_key.get((rid, prog, cyc))
            is_paid = paid_amt is not None and paid_amt > 0.0
            people_map[rid]["entries"].append(
                {
                    "list_pk": int(linfo.get("list_pk") or 0),
                    "programme": prog,
                    "cycle_name": cyc,
                    "approval_status": app_st,
                    "is_failed": is_failed,
                    "payment_status": "RECEIVED" if is_paid else "NOT_PAID",
                    "amount_ugx": float(paid_amt if is_paid else 0.0),
                }
            )

        return {
            "total_registered": len(reg_rows),
            "programmes": [p["name"] for p in progs],
            "cycles": cycles,
            "lists": lists,
            "loc_rows": loc_rows,
            "bg_inkind": bg_inkind,
            "br_inkind": br_inkind,
            "people": list(people_map.values()),
        }

    return cache.get_or_set("pbms:ben_dataset", _build)


def _filter_people(ds: Dict[str, Any], f: Dict[str, Optional[str]]) -> List[Dict[str, Any]]:
    out = []
    for p in ds["people"]:
        if f["region"] and p["region"] != f["region"]:
            continue
        if f["settlement"] and p["settlement"] != f["settlement"]:
            continue
        if f["gender"] and p["sex"] != f["gender"]:
            continue
        if f["age_group"] and p["age_group"] != f["age_group"]:
            continue
        prog_entries = []
        for e in p["entries"]:
            if f["programme"] and e["programme"] != f["programme"]:
                continue
            if f["cycle_name"] and e["cycle_name"] != f["cycle_name"]:
                continue
            prog_entries.append(e)
        if not prog_entries:
            continue
        current_status = classify_person_status(prog_entries)
        if f["approval_status"] and current_status != f["approval_status"]:
            continue
        if f["payment_status"] == "RECEIVED" and current_status != "RECEIVED":
            continue
        if f["payment_status"] == "NOT_PAID" and current_status == "RECEIVED":
            continue
        out.append({**p, "current_status": current_status, "matching_entries": prog_entries})
    return out


@app.get("/api/pbms/beneficiaries/filters")
def pbms_beneficiaries_filters(settings: Settings = Depends(get_settings)):
    ds = _load_beneficiary_dataset(settings)
    regions_set = sorted({p["region"] for p in ds["people"] if p["region"] != "NOT_RECORDED"})
    if any(p["region"] == "NOT_RECORDED" for p in ds["people"]):
        regions_set.append("NOT_RECORDED")

    sett_by_reg: Dict[str, List[str]] = {}
    for p in ds["people"]:
        sett_by_reg.setdefault(p["region"], [])
        if p["settlement"] not in sett_by_reg[p["region"]]:
            sett_by_reg[p["region"]].append(p["settlement"])
    for k in sett_by_reg:
        sett_by_reg[k].sort()

    return {
        "programmes": ds["programmes"],
        "cycles": ds["cycles"],
        "approval_statuses": ["RECEIVED", "APPROVED", "PENDING", "REJECTED"],
        "payment_statuses": ["RECEIVED", "NOT_PAID"],
        "regions": regions_set,
        "settlements_by_region": sett_by_reg,
        "genders": ["FEMALE", "MALE"],
        "age_groups": list(AGE_GROUP_ORDER),
    }


@app.get("/api/pbms/beneficiaries/summary")
def pbms_beneficiaries_summary(
    f: Dict[str, Optional[str]] = Depends(_ben_filters),
    settings: Settings = Depends(get_settings),
):
    m = settings.min_cell_size
    ds = _load_beneficiary_dataset(settings)
    filtered = _filter_people(ds, f)

    total_reg = ds["total_registered"]
    ben_cnt = len(filtered)
    rec_cnt = sum(1 for p in filtered if p["current_status"] == "RECEIVED")
    app_cnt = sum(1 for p in filtered if p["current_status"] == "APPROVED")
    pen_cnt = sum(1 for p in filtered if p["current_status"] == "PENDING")
    rej_cnt = sum(1 for p in filtered if p["current_status"] == "REJECTED")
    approved_or_paid_cnt = rec_cnt + app_cnt
    not_paid_cnt = max(0, ben_cnt - rec_cnt)

    rej_rate = round(100.0 * rej_cnt / ben_cnt, 1) if ben_cnt > 0 else 0.0
    cov_pct = round(100.0 * ben_cnt / total_reg, 1) if total_reg > 0 else 0.0

    # Status by programme: exclusive status per programme (a person on 2 programmes counts once in each)
    by_prog = []
    for prog in ds["programmes"]:
        if f["programme"] and prog != f["programme"]:
            continue
        p_rec = p_app = p_pen = p_rej = 0
        for p in filtered:
            pe = [e for e in p["matching_entries"] if e["programme"] == prog]
            if not pe:
                continue
            st = classify_person_status(pe)
            if st == "RECEIVED":
                p_rec += 1
            elif st == "APPROVED":
                p_app += 1
            elif st == "PENDING":
                p_pen += 1
            else:
                p_rej += 1
        p_tot = p_rec + p_app + p_pen + p_rej
        by_prog.append({
            "programme": prog,
            "received": suppress_count(p_rec, m),
            "approved": suppress_count(p_app, m),
            "pending": suppress_count(p_pen, m),
            "rejected": suppress_count(p_rej, m),
            "total": suppress_count(p_tot, m),
        })

    # Population pyramid: age_group x sex
    pyramid = []
    for ag in AGE_GROUP_ORDER:
        fem = sum(1 for p in filtered if p["age_group"] == ag and p["sex"] == "FEMALE")
        mal = sum(1 for p in filtered if p["age_group"] == ag and p["sex"] == "MALE")
        pyramid.append({
            "age_group": ag,
            "female": suppress_count(fem, m),
            "male": suppress_count(mal, m),
        })

    # District choropleth + unmapped + not recorded (with status breakdown)
    dist_agg: Dict[str, Dict[str, Any]] = {}
    unmapped_agg: Dict[str, Dict[str, Any]] = {}
    not_recorded_cnt = 0
    for p in filtered:
        st_key = {
            "RECEIVED": "received",
            "APPROVED": "approved",
            "PENDING": "pending",
        }.get(p["current_status"], "rejected")
        if p["settlement"] == "NOT_RECORDED":
            not_recorded_cnt += 1
        elif p["district"]:
            d = p["district"]
            entry = dist_agg.setdefault(
                d,
                {
                    "district": d,
                    "region": p["region"],
                    "settlements": set(),
                    "cnt": 0,
                    "received": 0,
                    "approved": 0,
                    "pending": 0,
                    "rejected": 0,
                },
            )
            entry["cnt"] += 1
            entry[st_key] += 1
            entry["settlements"].add(p["settlement"])
        else:
            s = p["settlement"]
            entry = unmapped_agg.setdefault(s, {"settlement": s, "region": p["region"], "cnt": 0})
            entry["cnt"] += 1

    dist_items = [
        {
            "district": v["district"],
            "region": v["region"],
            "settlements": sorted(v["settlements"]),
            "received": suppress_count(v["received"], m),
            "approved": suppress_count(v["approved"], m),
            "pending": suppress_count(v["pending"], m),
            "rejected": suppress_count(v["rejected"], m),
            **suppress_count(v["cnt"], m),
        }
        for v in sorted(dist_agg.values(), key=lambda x: (-x["cnt"], x["district"]))
    ]
    unmapped_items = [
        {
            "settlement": v["settlement"],
            "region": v["region"],
            **suppress_count(v["cnt"], m),
        }
        for v in sorted(unmapped_agg.values(), key=lambda x: (-x["cnt"], x["settlement"]))
    ]
    matched_cnt = sum(v["cnt"] for v in dist_agg.values())

    # Why rejected or failed (plain-language categories only; never raw error text)
    reasons_map: Dict[str, int] = {}
    for l in ds["lists"]:
        if f["programme"] and l["programme"] != f["programme"]:
            continue
        if f["cycle_name"] and l["cycle_name"] != f["cycle_name"]:
            continue
        for cat in classify_list_failure_reason(
            l.get("approval_status"),
            l.get("eligibility_process_status"),
            l.get("eligibility_latest_error_code"),
            l.get("envelope_creation_status"),
            l.get("envelope_creation_latest_error_code"),
            l.get("disbursement_batch_creation_status"),
            l.get("dbc_latest_error_code"),
        ):
            reasons_map[cat] = reasons_map.get(cat, 0) + 1

    failure_reasons = [
        {
            "reason": k,
            "what_it_means": FAILURE_CATEGORY_DESCRIPTIONS.get(k, FAILURE_CATEGORY_DESCRIPTIONS["Other issue (technical)"]),
            **suppress_count(v, m),
        }
        for k, v in sorted(reasons_map.items(), key=lambda x: (-x[1], x[0]))
    ]

    # In-kind distribution (never mix units or UGX)
    br_map = {(r["programme"], r["cycle_name"], r["unit"]): r for r in ds.get("br_inkind", [])}
    inkind_by_cycle = []
    seen_cycles = set()
    for bg in ds.get("bg_inkind", []):
        prog, cyc, unit = bg["programme"], bg["cycle_name"], bg["unit"]
        if f["programme"] and prog != f["programme"]:
            continue
        if f["cycle_name"] and cyc != f["cycle_name"]:
            continue
        seen_cycles.add((prog, cyc, unit))
        br = br_map.get((prog, cyc, unit), {})
        inkind_by_cycle.append({
            "programme": prog,
            "cycle_name": cyc,
            "item_name": br.get("item_name") or prog,
            "unit": unit,
            "entitled_qty": float(bg.get("entitled_qty") or br.get("entitled_qty") or 0.0),
            "delivered_qty": float(br.get("delivered_qty") or 0.0),
            "beneficiaries": suppress_count(int(bg.get("beneficiaries") or br.get("env_beneficiaries") or 0), m),
        })
    for (prog, cyc, unit), br in br_map.items():
        if (prog, cyc, unit) in seen_cycles:
            continue
        if f["programme"] and prog != f["programme"]:
            continue
        if f["cycle_name"] and cyc != f["cycle_name"]:
            continue
        inkind_by_cycle.append({
            "programme": prog,
            "cycle_name": cyc,
            "item_name": br.get("item_name") or prog,
            "unit": unit,
            "entitled_qty": float(br.get("entitled_qty") or 0.0),
            "delivered_qty": float(br.get("delivered_qty") or 0.0),
            "beneficiaries": suppress_count(int(br.get("env_beneficiaries") or 0), m),
        })

    inkind_item_agg: Dict[tuple, Dict[str, Any]] = {}
    for row in inkind_by_cycle:
        key = (row["item_name"], row["unit"])
        agg = inkind_item_agg.setdefault(
            key,
            {"item_name": row["item_name"], "unit": row["unit"], "entitled_qty": 0.0, "delivered_qty": 0.0, "ben_sum": 0},
        )
        agg["entitled_qty"] += row["entitled_qty"]
        agg["delivered_qty"] += row["delivered_qty"]
        agg["ben_sum"] += int(row["beneficiaries"]["value"] or 0)
    inkind_items = [
        {
            "item_name": v["item_name"],
            "unit": v["unit"],
            "entitled_qty": v["entitled_qty"],
            "delivered_qty": v["delivered_qty"],
            "beneficiaries": suppress_count(v["ben_sum"], m),
        }
        for v in sorted(inkind_item_agg.values(), key=lambda x: (-x["entitled_qty"], x["item_name"]))
    ]

    return {
        "kpis": {
            "total_registered": suppress_count(total_reg, m),
            "beneficiaries": suppress_count(ben_cnt, m),
            "approved": suppress_count(app_cnt, m),
            "received_payment": suppress_count(rec_cnt, m),
            "pending": suppress_count(pen_cnt, m),
            "rejected": suppress_count(rej_cnt, m),
            "rejection_rate_pct": {"value": rej_rate, "suppressed": False},
            "coverage_pct": {"value": cov_pct, "suppressed": False},
            "small_count_threshold": m,
        },
        "status_by_programme": by_prog,
        "paid_vs_unpaid": {
            "received": suppress_count(rec_cnt, m),
            "not_paid": suppress_count(not_paid_cnt, m),
        },
        "who_is_covered": pyramid,
        "districts": {
            "total_count": suppress_count(ben_cnt, m),
            "matched_count": suppress_count(matched_cnt, m),
            "not_recorded_count": suppress_count(not_recorded_cnt, m),
            "highlight_top_n": settings.map_highlight_top_n,
            "items": dist_items,
            "unmapped": unmapped_items,
        },
        "failure_reasons": failure_reasons,
        "in_kind": {
            "items": inkind_items,
            "by_cycle": inkind_by_cycle,
        },
    }


# ---------------- Dashboard 3: G2P Bridge Payments ----------------

def _bridge_filters(
    programme: Optional[str] = Query(None),
    cycle_name: Optional[str] = Query(None),
    benefit_code: Optional[str] = Query(None),
    envelope_id: Optional[str] = Query(None),
    date_from: Optional[str] = Query(None),
    date_to: Optional[str] = Query(None),
    payment_stage: Optional[str] = Query(None),
    envelope_source: Optional[str] = Query(None),
    settings: Settings = Depends(get_settings),
) -> BridgeFilters:
    default_src = settings.bridge_envelope_source if settings.bridge_envelope_source in ("pbms", "test", "all") else "pbms"
    src = envelope_source if envelope_source in ("pbms", "test", "all") else default_src
    return BridgeFilters(
        programme=programme or None,
        cycle_name=cycle_name or None,
        benefit_code=benefit_code or None,
        envelope_id=envelope_id or None,
        date_from=date_from or None,
        date_to=date_to or None,
        payment_stage=payment_stage or None,
        envelope_source=src,
    )


def _get_all_pbms_programmes(settings: Settings) -> List[str]:
    with _connect(settings.db_host, settings.pbms_port, settings.pbms_db, settings.ro_user, settings.ro_password) as conn:
        rows = _fetchall(conn, "SELECT program_mnemonic FROM g2p_program_definition ORDER BY id")
    return [r["program_mnemonic"] for r in rows]


@app.get("/api/bridge/filters")
def bridge_filters(settings: Settings = Depends(get_settings)):
    cache = _get_cache(settings)

    def _load():
        pbms_progs = _get_all_pbms_programmes(settings)
        where_pbms, params_pbms = build_bridge_envelope_where(BridgeFilters(envelope_source="pbms"), pbms_progs)
        with _connect(settings.db_host, settings.bridge_port, settings.bridge_db, settings.ro_user, settings.ro_password) as conn:
            progs = _fetchall(conn, f"SELECT DISTINCT benefit_program_mnemonic AS v FROM disbursement_envelopes e WHERE {where_pbms} ORDER BY 1", params_pbms)
            cycles = _fetchall(conn, f"SELECT DISTINCT COALESCE(NULLIF(cycle_code_mnemonic, ''), (created_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata')::date::text) AS v FROM disbursement_envelopes e WHERE {where_pbms} ORDER BY 1", params_pbms)
            codes = _fetchall(conn, f"SELECT DISTINCT benefit_code_mnemonic AS v FROM disbursement_envelopes e WHERE {where_pbms} ORDER BY 1", params_pbms)
            envs = _fetchall(
                conn,
                f"""
                SELECT id, (created_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata')::date::text AS envelope_date, benefit_program_mnemonic AS programme
                FROM disbursement_envelopes e
                WHERE {where_pbms}
                ORDER BY created_at DESC, benefit_program_mnemonic ASC
                """,
                params_pbms,
            )
        return {
            "programmes": [r["v"] for r in progs],
            "cycles": [r["v"] for r in cycles],
            "benefit_codes": [r["v"] for r in codes],
            "envelopes": [
                {"value": str(r["id"]), "label": f"{r['envelope_date']} · {r['programme']}"}
                for r in envs
            ],
            "payment_stages": [
                {"value": "PAID_CONFIRMED", "label": "Paid and confirmed by bank"},
                {"value": "SENT_WAITING", "label": "Sent, waiting for bank statement"},
                {"value": "READY_TO_SEND", "label": "Pending (has bank account)"},
                {"value": "NO_ACCOUNT", "label": "Not paid: no registered bank account"},
                {"value": "REVERSED_OR_FAILED", "label": "Reversed or failed"},
            ],
            "envelope_sources": [
                {"value": "pbms", "label": "PBMS programme cycles"},
                {"value": "test", "label": "Test envelopes"},
                {"value": "all", "label": "All"},
            ],
        }

    return cache.get_or_set("bridge:filters", _load)


@app.get("/api/bridge/kpis")
def bridge_kpis(f: BridgeFilters = Depends(_bridge_filters), settings: Settings = Depends(get_settings)):
    cache = _get_cache(settings)
    key = f"bridge:kpis:{f}"

    def _load():
        m = settings.min_cell_size
        pbms_progs = _get_all_pbms_programmes(settings)
        sql, params = build_bridge_cash_rows_sql(f, pbms_progs)
        with _connect(settings.db_host, settings.bridge_port, settings.bridge_db, settings.ro_user, settings.ro_password) as conn:
            rows = _fetchall(conn, sql, params)

        metrics = compute_cash_bridge_metrics(rows, min_cell_size=m)
        return {
            "on_list": metrics["on_list"],
            "entitled": metrics["entitled"],
            "with_account": metrics["with_account"],
            "payments_sent": metrics["payments_sent"],
            "paid_confirmed": metrics["paid_confirmed"],
            "total_paid_ugx": metrics["total_paid_ugx"],
            "not_paid": metrics["not_paid"],
            "no_account": metrics["no_account"],
            "reversal_or_failure_rate": metrics["reversal_or_failure_rate"],
            "small_count_threshold": m,
        }

    return cache.get_or_set(key, _load)


@app.get("/api/bridge/charts/cycles-summary")
def bridge_cycles_summary(f: BridgeFilters = Depends(_bridge_filters), settings: Settings = Depends(get_settings)):
    cache = _get_cache(settings)
    key = f"bridge:cycles_summary:{f}"

    def _load():
        m = settings.min_cell_size
        pbms_progs = _get_all_pbms_programmes(settings)
        disb_sql, disb_params = build_bridge_cash_rows_sql(f, pbms_progs)
        env_where, env_params = build_bridge_envelope_where(f, pbms_progs)
        env_sql = f"""
        SELECT
          e.id AS envelope_id,
          COALESCE(NULLIF(e.cycle_code_mnemonic, ''), (e.created_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata')::date::text) AS cycle_name,
          COALESCE(ec.funds_available_with_bank, '') AS funds_available,
          COALESCE(ec.funds_blocked_with_bank, '') AS funds_blocked
        FROM disbursement_envelopes e
        LEFT JOIN envelope_batch_status_for_cash ec ON ec.disbursement_envelope_id = e.id
        WHERE {env_where}
        """.strip()
        with _connect(settings.db_host, settings.bridge_port, settings.bridge_db, settings.ro_user, settings.ro_password) as conn:
            disb_rows = _fetchall(conn, disb_sql, disb_params)
            env_rows = _fetchall(conn, env_sql, env_params)
        return compute_cash_cycles_and_attention(disb_rows, env_rows, min_cell_size=m)

    return cache.get_or_set(key, _load)


@app.get("/api/bridge/charts/payment-stage")
def bridge_payment_stage(f: BridgeFilters = Depends(_bridge_filters), settings: Settings = Depends(get_settings)):
    cache = _get_cache(settings)
    key = f"bridge:stage:{f}"

    def _load():
        m = settings.min_cell_size
        pbms_progs = _get_all_pbms_programmes(settings)
        sql, params = build_bridge_cash_rows_sql(f, pbms_progs)
        with _connect(settings.db_host, settings.bridge_port, settings.bridge_db, settings.ro_user, settings.ro_password) as conn:
            rows = _fetchall(conn, sql, params)
        metrics = compute_cash_bridge_metrics(rows, min_cell_size=m)
        return {"items": metrics["stages"]}

    return cache.get_or_set(key, _load)


@app.get("/api/bridge/charts/daily-disbursed")
def bridge_daily_disbursed(f: BridgeFilters = Depends(_bridge_filters), settings: Settings = Depends(get_settings)):
    cache = _get_cache(settings)
    key = f"bridge:daily:{f}"

    def _load():
        m = settings.min_cell_size
        pbms_progs = _get_all_pbms_programmes(settings)
        sql, params = build_bridge_daily_disbursed_sql(f, pbms_progs)
        with _connect(settings.db_host, settings.bridge_port, settings.bridge_db, settings.ro_user, settings.ro_password) as conn:
            rows = _fetchall(conn, sql, params)
        return {
            "items": [
                {
                    "day": r["day"],
                    "disbursement_count": suppress_count(r["disbursement_count"], m),
                    "total_amount": float(r["total_amount"] or 0),
                }
                for r in rows
            ]
        }

    return cache.get_or_set(key, _load)


@app.get("/api/bridge/charts/recon-errors")
def bridge_recon_errors(settings: Settings = Depends(get_settings)):
    cache = _get_cache(settings)

    def _load():
        m = settings.min_cell_size
        sql = build_bridge_recon_errors_sql()
        with _connect(settings.db_host, settings.bridge_port, settings.bridge_db, settings.ro_user, settings.ro_password) as conn:
            rows = _fetchall(conn, sql)
        return {
            "items": [
                {"label": r["error_code"], **suppress_count(r["error_count"], m)}
                for r in rows
            ]
        }

    return cache.get_or_set("bridge:recon_errors", _load)


@app.get("/api/bridge/charts/ledger-layers")
def bridge_ledger_layers(f: BridgeFilters = Depends(_bridge_filters), settings: Settings = Depends(get_settings)):
    cache = _get_cache(settings)
    key = f"bridge:ledger_layers:{f}"

    def _load():
        m = settings.min_cell_size
        pbms_progs = _get_all_pbms_programmes(settings)
        env_sql, env_params = build_bridge_ledger_envelopes_sql(f, pbms_progs)
        log_sql = build_bridge_accounting_logs_sql()
        with _connect(settings.db_host, settings.bridge_port, settings.bridge_db, settings.ro_user, settings.ro_password) as conn:
            env_rows = _fetchall(conn, env_sql, env_params)
        with _connect(settings.db_host, settings.bridge_port, settings.examplebank_db, settings.ro_user, settings.ro_password) as conn:
            log_rows = _fetchall(conn, log_sql)
        return build_ledger_layers_payload(env_rows, log_rows, min_cell_size=m)

    return cache.get_or_set(key, _load)


@app.get("/api/bridge/charts/envelopes-overview")
def bridge_envelopes_overview(f: BridgeFilters = Depends(_bridge_filters), settings: Settings = Depends(get_settings)):
    cache = _get_cache(settings)
    key = f"bridge:envelopes_overview:{f}"

    def _load():
        m = settings.min_cell_size
        pbms_progs = _get_all_pbms_programmes(settings)
        sql, params = build_bridge_envelopes_overview_sql(f, pbms_progs)
        with _connect(settings.db_host, settings.bridge_port, settings.bridge_db, settings.ro_user, settings.ro_password) as conn:
            rows = _fetchall(conn, sql, params)
        return {
            "items": [
                {
                    "envelope_date": r["envelope_date"],
                    "programme": r["programme"],
                    "benefit_code": r["benefit_code"],
                    "declared": suppress_count(r["declared_count"], m),
                    "declared_amount": float(r["declared_amount"] or 0),
                    "funds_available": r["funds_available"],
                    "funds_blocked": r["funds_blocked"],
                    "shipped": suppress_count(r["shipped_count"], m),
                    "reconciled": suppress_count(r["reconciled_count"], m),
                    "reversed": suppress_count(r["reversed_count"], m),
                }
                for r in rows
            ]
        }

    return cache.get_or_set(key, _load)

@app.get("/api/bridge/charts/programme-cycle")
def bridge_programme_cycle(f: BridgeFilters = Depends(_bridge_filters), settings: Settings = Depends(get_settings)):
    cache = _get_cache(settings)
    key = f"bridge:prog_cyc:{f}"

    def _load():
        m = settings.min_cell_size
        pbms_progs = _get_all_pbms_programmes(settings)
        where, params = build_bridge_envelope_where(f, pbms_progs)
        with _connect(settings.db_host, settings.bridge_port, settings.bridge_db, settings.ro_user, settings.ro_password) as conn:
            rows = _fetchall(
                conn,
                f"""
                SELECT
                  e.benefit_program_mnemonic AS programme,
                  COALESCE(NULLIF(e.cycle_code_mnemonic, ''), e.created_at::date::text) AS cycle_name,
                  COALESCE(SUM(e.total_disbursement_quantity), 0)::float AS amount_ugx,
                  COALESCE(SUM(e.number_of_disbursements), 0) AS declared_count
                FROM disbursement_envelopes e
                WHERE {where}
                GROUP BY 1, 2
                ORDER BY amount_ugx DESC, 1, 2
                """,
                params,
            )
        return {
            "items": [
                {
                    "programme": r["programme"],
                    "cycle_name": r["cycle_name"],
                    "amount_ugx": float(r["amount_ugx"] or 0),
                    "declared": suppress_count(r["declared_count"], m),
                }
                for r in rows
            ]
        }

    return cache.get_or_set(key, _load)


@app.get("/api/bridge/charts/spar-details")
def bridge_spar_details(f: BridgeFilters = Depends(_bridge_filters), settings: Settings = Depends(get_settings)):
    cache = _get_cache(settings)
    key = f"bridge:spar_details:{f}"

    def _load():
        m = settings.min_cell_size
        pbms_progs = _get_all_pbms_programmes(settings)
        sql, params = build_bridge_cash_rows_sql(f, pbms_progs)

        with _connect(settings.db_host, settings.spar_port, settings.spar_db, settings.ro_user, settings.ro_password) as conn:
            spar_rows = _fetchall(
                conn,
                """
                SELECT id_value,
                       COALESCE(active, false) AS active,
                       COALESCE(NULLIF(SPLIT_PART(fa_value, ':', 1), ''), 'other') AS address_type,
                       (created_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata')::date::text AS day
                FROM id_fa_mappings
                """,
            )

        with _connect(settings.db_host, settings.bridge_port, settings.bridge_db, settings.ro_user, settings.ro_password) as conn:
            bridge_rows = _fetchall(conn, sql, params)

        type_labels = {
            "account_number": "Bank account",
            "phone": "Mobile wallet",
            "iban": "IBAN",
            "other": "Other",
        }

        spar_active_ids = {r["id_value"] for r in spar_rows if r.get("active") and r.get("id_value")}
        active_total = sum(1 for r in spar_rows if r.get("active"))
        metrics = compute_cash_bridge_metrics(bridge_rows, spar_active_ids=spar_active_ids, min_cell_size=m)

        type_status_agg: Dict[tuple, int] = {}
        date_agg: Dict[str, int] = {}
        for r in spar_rows:
            t_raw = (r.get("address_type") or "other").lower()
            t_lbl = type_labels.get(t_raw, t_raw.replace("_", " ").title())
            st_lbl = "Active" if r.get("active") else "Inactive"
            type_status_agg[(t_lbl, st_lbl)] = type_status_agg.get((t_lbl, st_lbl), 0) + 1
            if r.get("day"):
                date_agg[r["day"]] = date_agg.get(r["day"], 0) + 1

        return {
            "active_mappings": suppress_count(active_total, m),
            "entitled_beneficiaries": metrics["entitled_beneficiaries"],
            "mapped_beneficiaries": metrics["mapped_beneficiaries"],
            "mapping_coverage_pct": metrics["mapping_coverage_pct"],
            "total_disbursements": metrics["entitled"],
            "resolved_disbursements": metrics["with_account"],
            "unresolved_disbursements": metrics["no_account"],
            "resolution_success_pct": metrics["resolution_success_pct"],
            "by_type_status": [
                {"address_type": t, "status": s, **suppress_count(cnt, m)}
                for (t, s), cnt in sorted(type_status_agg.items(), key=lambda x: (-x[1], x[0][0], x[0][1]))
            ],
            "by_date": [
                {"day": d, **suppress_count(cnt, m)}
                for d, cnt in sorted(date_agg.items())
            ],
        }

    return cache.get_or_set(key, _load)


@app.get("/api/bridge/charts/by-region")
def bridge_by_region(f: BridgeFilters = Depends(_bridge_filters), settings: Settings = Depends(get_settings)):
    cache = _get_cache(settings)
    key = f"bridge:by_region:{f}"

    def _load():
        m = settings.min_cell_size
        pbms_progs = _get_all_pbms_programmes(settings)
        where, params = build_bridge_disb_where(f, pbms_progs)
        with _connect(settings.db_host, settings.registry_port, settings.registry_db, settings.ro_user, settings.ro_password) as conn:
            reg_rows = _fetchall(
                conn,
                "SELECT internal_record_id, current_region, current_settlement FROM g2p_register_refugees",
            )
        reg_map = {r["internal_record_id"]: r for r in reg_rows if r.get("internal_record_id")}
        with _connect(settings.db_host, settings.bridge_port, settings.bridge_db, settings.ro_user, settings.ro_password) as conn:
            disb_rows = _fetchall(
                conn,
                f"""
                SELECT
                  d.beneficiary_id AS rid,
                  COUNT(*) FILTER (WHERE COALESCE(d.disbursement_quantity, 0) > 0 AND r.disbursement_id IS NOT NULL AND COALESCE(r.reversal_found, false) = false) AS paid_cnt,
                  COALESCE(SUM(d.disbursement_quantity) FILTER (WHERE COALESCE(d.disbursement_quantity, 0) > 0 AND r.disbursement_id IS NOT NULL AND COALESCE(r.reversal_found, false) = false), 0)::float AS paid_amt,
                  COUNT(*) FILTER (WHERE COALESCE(d.disbursement_quantity, 0) > 0 AND (r.disbursement_id IS NULL OR COALESCE(r.reversal_found, false) = true)) AS unpaid_cnt
                FROM disbursements d
                JOIN disbursement_envelopes e ON e.id = d.disbursement_envelope_id
                LEFT JOIN disbursement_batch_control bc ON bc.id = d.disbursement_batch_control_id
                LEFT JOIN disbursement_resolution_financial_address fa ON fa.disbursement_id = d.id
                LEFT JOIN disbursement_recons r ON r.disbursement_id = d.id
                WHERE {where}
                GROUP BY 1
                """,
                params,
            )
        agg: Dict[tuple, Dict[str, Any]] = {}
        for row in disb_rows:
            paid_cnt = int(row.get("paid_cnt") or 0)
            unpaid_cnt = int(row.get("unpaid_cnt") or 0)
            if paid_cnt == 0 and unpaid_cnt == 0:
                continue
            reg = reg_map.get(row.get("rid"), {})
            region = (reg.get("current_region") or "").strip().upper() or "NOT_RECORDED"
            settlement = (reg.get("current_settlement") or "").strip() or "NOT_RECORDED"
            k_tup = (region, settlement)
            cur_v = agg.setdefault(k_tup, {"region": region, "settlement": settlement, "paid_cnt": 0, "unpaid_cnt": 0, "amt": 0.0})
            cur_v["paid_cnt"] += paid_cnt
            cur_v["unpaid_cnt"] += unpaid_cnt
            cur_v["amt"] += float(row.get("paid_amt") or 0.0)

        items = [
            {
                "region": v["region"],
                "settlement": v["settlement"],
                "amount_ugx": v["amt"],
                "unpaid": suppress_count(v["unpaid_cnt"], m),
                **suppress_count(v["paid_cnt"], m),
            }
            for v in sorted(agg.values(), key=lambda x: (-x["paid_cnt"], -x["unpaid_cnt"], -x["amt"], x["settlement"]))
        ]
        return {"items": items}

    return cache.get_or_set(key, _load)


@app.get("/api/bridge/inkind/filters")
def bridge_inkind_filters(settings: Settings = Depends(get_settings)):
    cache = _get_cache(settings)

    def _load():
        pbms_progs = _get_all_pbms_programmes(settings)
        where_ik, params_ik = build_bridge_envelope_where(BridgeFilters(envelope_source="pbms"), pbms_progs, benefit_type_mode="inkind")
        with _connect(settings.db_host, settings.bridge_port, settings.bridge_db, settings.ro_user, settings.ro_password) as conn:
            progs = _fetchall(conn, f"SELECT DISTINCT benefit_program_mnemonic AS v FROM disbursement_envelopes e WHERE {where_ik} ORDER BY 1", params_ik)
            cycles = _fetchall(conn, f"SELECT DISTINCT COALESCE(NULLIF(cycle_code_mnemonic, ''), (created_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata')::date::text) AS v FROM disbursement_envelopes e WHERE {where_ik} ORDER BY 1", params_ik)
            codes = _fetchall(conn, f"SELECT DISTINCT benefit_code_mnemonic AS v FROM disbursement_envelopes e WHERE {where_ik} ORDER BY 1", params_ik)
        return {
            "programmes": [r["v"] for r in progs],
            "cycles": [r["v"] for r in cycles],
            "benefit_codes": [r["v"] for r in codes],
        }

    return cache.get_or_set("bridge:inkind:filters", _load)


@app.get("/api/bridge/inkind/overview")
def bridge_inkind_overview(f: BridgeFilters = Depends(_bridge_filters), settings: Settings = Depends(get_settings)):
    cache = _get_cache(settings)
    key = f"bridge:inkind:overview:{f}"

    def _load():
        m = settings.min_cell_size
        pbms_progs = _get_all_pbms_programmes(settings)
        where_ik, params_ik = build_bridge_envelope_where(f, pbms_progs, benefit_type_mode="inkind")
        with _connect(settings.db_host, settings.bridge_port, settings.bridge_db, settings.ro_user, settings.ro_password) as conn:
            env_rows = _fetchall(
                conn,
                f"""
                SELECT
                  e.id,
                  e.benefit_program_mnemonic,
                  COALESCE(NULLIF(e.cycle_code_mnemonic, ''), (e.created_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata')::date::text) AS cycle_code_mnemonic,
                  e.number_of_disbursements,
                  e.total_disbursement_quantity,
                  e.created_at,
                  e.updated_at
                FROM disbursement_envelopes e
                WHERE {where_ik}
                ORDER BY e.created_at ASC
                """,
                params_ik,
            )
            disb_rows = _fetchall(
                conn,
                f"""
                SELECT
                  d.id,
                  d.disbursement_envelope_id,
                  COALESCE(d.disbursement_quantity, 0)::float AS disbursement_quantity
                FROM disbursements d
                JOIN disbursement_envelopes e ON e.id = d.disbursement_envelope_id
                WHERE {where_ik}
                """,
                params_ik,
            )
            try:
                geo_rows = _fetchall(
                    conn,
                    f"""
                    SELECT
                      g.disbursement_envelope_id,
                      g.administrative_zone_mnemonic_large,
                      g.administrative_zone_mnemonic_small,
                      g.no_of_beneficiaries,
                      g.total_quantity,
                      g.warehouse_mnemonic,
                      g.agency_mnemonic
                    FROM disbursement_batch_control_geo g
                    JOIN disbursement_envelopes e ON e.id = g.disbursement_envelope_id
                    WHERE {where_ik}
                    """,
                    params_ik,
                )
            except psycopg2.errors.InsufficientPrivilege:
                raise HTTPException(
                    status_code=503,
                    detail="In-kind dashboard requires read access to Bridge geo tables. Run scripts/grant-dashboard-inkind.sh.",
                )
            try:
                notif_row = _fetchone(conn, "SELECT COUNT(*) AS cnt FROM notification_logs")
                notif_count = int((notif_row or {}).get("cnt") or 0)
            except psycopg2.errors.InsufficientPrivilege:
                conn.rollback()
                notif_count = 0

            delivery_rows: Optional[List[Dict[str, Any]]] = None
            env_ids_ik = [str(e["id"]) for e in env_rows]
            if env_ids_ik:
                try:
                    delivery_rows = _fetchall(
                        conn,
                        """
                        SELECT disbursement_envelope_id, kits_planned, kits_confirmed, last_confirmed_at
                        FROM public.delivery_confirmations_summary
                        WHERE disbursement_envelope_id = ANY(%s)
                        """,
                        (env_ids_ik,),
                    )
                except psycopg2.Error:
                    conn.rollback()
                    delivery_rows = None
            else:
                # No matching envelopes for current filter; still check view availability
                try:
                    _fetchall(conn, "SELECT 1 FROM public.delivery_confirmations_summary LIMIT 1")
                    delivery_rows = []
                except psycopg2.Error:
                    conn.rollback()
                    delivery_rows = None

        return compute_inkind_bridge_metrics(
            env_rows,
            disb_rows,
            geo_rows,
            notif_count=notif_count,
            min_cell_size=m,
            delivery_rows=delivery_rows,
        )

    return cache.get_or_set(key, _load)


# ---------------- Stage E: Refugee Beneficiaries Dashboard (/api/pbms/beneficiaries/*) ----------------

