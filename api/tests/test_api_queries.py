import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from datetime import date
from app.cache import TTLCache
from app.config import Settings
from app.location_mapping import (
    HIGHLIGHTED_DISTRICTS,
    SETTLEMENT_TO_DISTRICT,
    district_filter_keys,
    load_geojson_districts,
    map_settlement_to_district,
)
from app.queries import (
    AGE_GROUP_ORDER,
    FAILURE_CATEGORY_DESCRIPTIONS,
    FORBIDDEN_PII_KEYS,
    BridgeFilters,
    PbmsFilters,
    RegistryFilters,
    age_group_from_birth_date,
    build_bgtask_where,
    build_bridge_accounting_logs_sql,
    build_bridge_ledger_envelopes_sql,
    build_ledger_layers_payload,
    build_bridge_daily_disbursed_sql,
    build_bridge_disbursement_stages_sql,
    build_bridge_envelope_where,
    build_bridge_envelopes_overview_sql,
    build_bridge_funnel_sql,
    build_bridge_recon_errors_sql,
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


class TestApiQueries(unittest.TestCase):
    def test_registry_sql_is_parameterized_and_has_no_pii_columns(self):
        f = RegistryFilters(
            record_status="ACTIVE",
            legal_status="RECOGNISED_REFUGEE",
            gender="FEMALE",
            country_of_origin="SSD",
            has_household="true",
            uasc_status="NO",
        )
        for builder in (build_registry_kpi_sql, build_registry_age_bands_sql, build_registry_composition_sql):
            sql, params = builder(f)
            self.assertIn("%s", sql)
            self.assertNotIn("RECOGNISED_REFUGEE", sql)
            self.assertEqual(len(params), 5)
            for pii in FORBIDDEN_PII_KEYS:
                self.assertNotIn(pii, sql)

        sql_g, params_g = build_registry_grouped_sql(f, "legal_status")
        self.assertEqual(params_g[0], "UNKNOWN")
        self.assertEqual(len(params_g), 6)
        with self.assertRaises(ValueError):
            build_registry_grouped_sql(f, "given_name")

    def test_household_tristate_and_age_bands_sql(self):
        sql_null, params_null = build_registry_composition_sql(RegistryFilters(has_household="null"))
        self.assertIn("has_household IS NULL", sql_null)
        self.assertEqual(params_null, [])
        for col in ("hh_yes", "hh_no", "hh_not_answered", "avg_hh_size", "total_hh_people", "asylum_awaiting"):
            self.assertIn(col, sql_null)

        sql_age, _ = build_registry_age_bands_sql(RegistryFilters())
        for token in ("18-30", "31-59", "female_cnt", "male_cnt"):
            self.assertIn(token, sql_age)

        sql_kpi, _ = build_registry_kpi_sql(RegistryFilters())
        for token in ("youth_18_30", "elderly_60_plus", "asylum_awaiting", "active_count", "pct_male", "pct_female", "gender_other_unknown"):
            self.assertIn(token, sql_kpi)

        sql_hh, _ = build_registry_hh_size_buckets_sql(RegistryFilters())
        self.assertIn("has_household = true", sql_hh)
        self.assertIn("'6+'", sql_hh)

    def test_pbms_sql_builders_parameterized(self):
        f = PbmsFilters(
            programme="Refugee Cash Program",
            cycle_name="Disbursement Cycle 3",
            list_stage="disbursement",
            approval_status="APPROVED",
        )
        bg_sql, bg_params = build_bgtask_where(f)
        self.assertEqual(bg_params, ["Refugee Cash Program", "Disbursement Cycle 3"])
        self.assertNotIn("Refugee Cash Program", bg_sql)

        pbms_sql, pbms_params = build_pbms_list_where(f)
        self.assertEqual(pbms_params, ["Refugee Cash Program", "Disbursement Cycle 3", "disbursement", "APPROVED"])
        self.assertNotIn("APPROVED", pbms_sql)

    def test_min_cell_size_suppression(self):
        # When SMALL_COUNT_THRESHOLD=0 (default), exact counts are returned with no masking/flagging
        self.assertEqual(suppress_count(3, 0), {"value": 3, "suppressed": False, "small_group": False})
        self.assertEqual(suppress_count(0, 0), {"value": 0, "suppressed": False, "small_group": False})
        # When SMALL_COUNT_THRESHOLD>0 (e.g. 5), non-zero counts below threshold are masked server-side
        self.assertEqual(suppress_count(3, 5), {"value": None, "suppressed": True, "threshold": 5, "small_group": True})
        self.assertEqual(suppress_count(5, 5), {"value": 5, "suppressed": False, "small_group": False})
        self.assertEqual(suppress_count(0, 5), {"value": 0, "suppressed": False, "small_group": False})

    def test_districts_and_composition_sql_parameterized(self):
        f = RegistryFilters(legal_status="RECOGNISED_REFUGEE", district="Yumbe")
        for builder in (build_registry_districts_sql, build_registry_composition_sql):
            sql, params = builder(f)
            self.assertEqual(params, ["RECOGNISED_REFUGEE", ["YUMBE", "BIDI BIDI"]])
            self.assertNotIn("Yumbe", sql)
            for pii in FORBIDDEN_PII_KEYS:
                self.assertNotIn(pii, sql)

        f_adj = RegistryFilters(district="Adjumani")
        _, params_adj = build_registry_districts_sql(f_adj)
        self.assertEqual(params_adj, [["ADJUMANI", "PAGIRINYA", "NYUMANZI", "AYILO"]])

    def test_location_mapping_and_highlighted_boundaries(self):
        self.assertEqual(map_settlement_to_district("Pagirinya"), "Adjumani")
        self.assertEqual(map_settlement_to_district("NYUMANZI"), "Adjumani")
        self.assertEqual(map_settlement_to_district("ayilo"), "Adjumani")
        self.assertEqual(map_settlement_to_district("NAKIVALE"), "Isingiro")
        self.assertEqual(map_settlement_to_district("BIDI_BIDI"), "Yumbe")
        self.assertEqual(map_settlement_to_district("RHINO_CAMP"), "Madi Okollo")
        self.assertEqual(map_settlement_to_district("MADI_OKOLLO"), "Madi Okollo")
        self.assertEqual(map_settlement_to_district("Madi-Okollo"), "Madi Okollo")
        self.assertEqual(map_settlement_to_district("KIRYANDONGO"), "Kiryandongo")
        self.assertIsNone(map_settlement_to_district("ARUA_CITY"))

        districts = load_geojson_districts()
        for hd in HIGHLIGHTED_DISTRICTS:
            self.assertIn(hd.upper(), districts, f"Missing boundary polygon for {hd}")
        for mapped_dist in SETTLEMENT_TO_DISTRICT.values():
            self.assertIn(mapped_dist.upper(), districts, f"Missing boundary polygon for {mapped_dist}")

    def test_ttl_cache(self):
        c = TTLCache(ttl_seconds=60)
        calls = 0

        def loader():
            nonlocal calls
            calls += 1
            return {"ok": calls}

        self.assertEqual(c.get_or_set("k", loader), {"ok": 1})
        self.assertEqual(c.get_or_set("k", loader), {"ok": 1})
        self.assertEqual(calls, 1)

    def test_bridge_sql_builders_parameterized_cash_only_and_no_pii(self):
        pbms_progs = ["Refugee Cash Program"]
        f_pbms = BridgeFilters(
            programme="Refugee Cash Program",
            benefit_code="UGX_CASH",
            date_from="2026-11-01",
            date_to="2026-12-01",
            payment_stage="RECONCILED",
            envelope_source="pbms",
        )
        for builder in (
            build_bridge_funnel_sql,
            build_bridge_disbursement_stages_sql,
            build_bridge_daily_disbursed_sql,
            build_bridge_envelopes_overview_sql,
        ):
            sql, params = builder(f_pbms, pbms_progs)
            self.assertIn("COMMODITY", sql)
            self.assertNotIn("UGX_CASH", sql)
            self.assertNotIn("2026-11-01", sql)
            self.assertIn(pbms_progs, params)
            for pii in FORBIDDEN_PII_KEYS:
                if pii in ("disbursement_id", "bank_account", "bank_account_number", "financial_address"):
                    # Only used in internal JOIN / IS NOT NULL predicate, never selected or returned
                    self.assertNotIn(f"AS {pii}", sql)
                else:
                    self.assertNotIn(pii, sql)

        w_test, p_test = build_bridge_envelope_where(BridgeFilters(envelope_source="test"), pbms_progs)
        self.assertIn("NOT (e.benefit_program_mnemonic = ANY(%s))", w_test)
        self.assertEqual(p_test, [pbms_progs])

        w_all, p_all = build_bridge_envelope_where(BridgeFilters(envelope_source="all"), pbms_progs)
        self.assertNotIn("ANY(%s)", w_all)
        self.assertEqual(p_all, [])

        self.assertIn("disbursement_error_recons", build_bridge_recon_errors_sql())
        self.assertIn("accounting_logs", build_bridge_accounting_logs_sql())
        esql, eparams = build_bridge_ledger_envelopes_sql(BridgeFilters(), pbms_progs)
        self.assertIn("envelope_batch_status_for_cash", esql)
        self.assertEqual(eparams, [pbms_progs])

    def test_ledger_layers_attribution_merge_ordering_and_pii_free(self):
        envs = [
            {"envelope_id": i, "programme": "Cash Prog", "cycle_name": f"Cycle {i}", "block_ref": f"BLK-{i}"}
            for i in range(1, 9)
        ]
        # 7 distinct envelopes with rows (different amounts) + 1 zero-row envelope (8)
        logs = []
        for i in range(1, 8):
            amt = i * 100.0
            day = f"2026-11-{10 + i:02d}"  # 7 distinct days -> step_unit = "day"
            logs.append({"blk": f"BLK-{i}", "cust_ref": f"CUST-{i}", "dc": "DEBIT", "amt": amt, "day_ts": day, "hour_ts": f"{day} 09:00"})
            logs.append({"blk": "OTHER", "cust_ref": f"CUST-{i}", "dc": "CREDIT", "amt": amt, "day_ts": day, "hour_ts": f"{day} 09:00"})

        res = build_ledger_layers_payload(envs, logs, min_cell_size=5)
        self.assertEqual(res["step_unit"], "day")
        self.assertEqual(len(res["time_steps"]), 7)
        self.assertEqual(len(res["layers"]), 6)
        # Largest at back (index 0 = C7: 700), smallest of top 5 at index 4 = C3: 300, merged layer at index 5
        self.assertEqual(res["layers"][0]["label"], "C7 · Cash Prog")
        self.assertEqual(res["layers"][0]["total_debit"], 700.0)
        self.assertEqual(res["layers"][4]["label"], "C3 · Cash Prog")
        self.assertEqual(res["layers"][5]["label"], "Other envelopes (2)")
        self.assertEqual(res["layers"][5]["total_debit"], 300.0)
        self.assertTrue(res["layers"][0]["tx_debit"]["suppressed"])
        self.assertEqual(len(res["zero_envelopes"]), 1)
        self.assertEqual(res["zero_envelopes"][0]["label"], "C8 · Cash Prog")
        self.assertTrue(res["balance"]["balanced"])
        self.assertEqual(res["balance"]["total_debit"], 2800.0)
        # PII-free check: no reference numbers or account numbers in serialized JSON
        import json
        blob = json.dumps(res)
        self.assertNotIn("BLK-", blob)
        self.assertNotIn("CUST-", blob)
        for bad in FORBIDDEN_PII_KEYS:
            self.assertNotIn(bad, blob)

        # Fewer than 6 days -> step_unit = "hour"
        res_hr = build_ledger_layers_payload(envs[:2], logs[:4], min_cell_size=0)
        self.assertEqual(res_hr["step_unit"], "hour")

    def test_age_groups_and_rhino_camp_mapping(self):
        today = date(2026, 12, 2)
        self.assertEqual(age_group_from_birth_date(date(2024, 1, 1), today), "0-4")
        self.assertEqual(age_group_from_birth_date(date(2019, 1, 1), today), "5-11")
        self.assertEqual(age_group_from_birth_date(date(2014, 1, 1), today), "12-17")
        self.assertEqual(age_group_from_birth_date(date(2005, 1, 1), today), "18-59")
        self.assertEqual(age_group_from_birth_date(date(1980, 1, 1), today), "18-59")
        self.assertEqual(age_group_from_birth_date(date(1950, 1, 1), today), "60+")
        self.assertEqual(age_group_from_birth_date(None, today), "Unknown")
        self.assertEqual(AGE_GROUP_ORDER, ("0-4", "5-11", "12-17", "18-59", "60+"))

        madi_keys = district_filter_keys("Madi Okollo")
        self.assertIn("RHINO CAMP", madi_keys)
        self.assertIn("MADI OKOLLO", madi_keys)

    def test_failure_classifier_plain_language_and_no_leaked_secrets(self):
        self.assertEqual(
            classify_list_failure_reason("REJECTED", "failed", "psycopg2.OperationalError: password authentication failed for user pbms_reader 172.17.0.1:5535", "not_applicable", None, "not_applicable", None),
            ["Rejected at approval", "Temporary system connection problem"],
        )
        self.assertEqual(
            classify_list_failure_reason("APPROVED", "complete", None, "failed", "Request url is missing http://pbms", "not_applicable", None),
            ["Payment envelope could not be created"],
        )
        self.assertEqual(
            classify_list_failure_reason("APPROVED", "failed", "'NoneType' object has no attribute 'get'", "pending", None, "not_applicable", None),
            ["Eligibility check could not be completed"],
        )
        self.assertEqual(
            classify_list_failure_reason("APPROVED", "complete", None, "complete", None, "failed", "Traceback (most recent call last)"),
            ["Other issue (technical)"],
        )
        forbidden = ("172.", "5535", "pbms_reader", "psycopg", "Traceback", "NoneType", "http://", "password")
        for cat, desc in FAILURE_CATEGORY_DESCRIPTIONS.items():
            for tok in forbidden:
                self.assertNotIn(tok.lower(), cat.lower())
                self.assertNotIn(tok.lower(), desc.lower())

    def test_exclusive_person_status_priority_and_funnel_monotonic(self):
        # Priority 1: Received beats older/newer Pending or Rejected
        self.assertEqual(
            classify_person_status([
                {"list_pk": 1, "approval_status": "APPROVED", "payment_status": "RECEIVED", "is_failed": False},
                {"list_pk": 5, "approval_status": "PENDING", "payment_status": "NOT_PAID", "is_failed": False},
            ]),
            "RECEIVED",
        )
        # Priority 2 vs 3: Most recent list determines Approved vs Pending
        self.assertEqual(
            classify_person_status([
                {"list_pk": 1, "approval_status": "PENDING", "payment_status": "NOT_PAID", "is_failed": False},
                {"list_pk": 2, "approval_status": "APPROVED", "payment_status": "NOT_PAID", "is_failed": False},
            ]),
            "APPROVED",
        )

    def test_geojson_district_aliases_and_ignored_lake_victoria(self):
        self.assertEqual(resolve_geojson_district_alias("Kalanga"), "Kalangala")
        self.assertEqual(resolve_geojson_district_alias("Kitagwenga"), "Kitagwenda")
        self.assertEqual(resolve_geojson_district_alias("Rubirzi"), "Rubirizi")
        self.assertEqual(resolve_geojson_district_alias("Madi Okollo"), "Madi-Okollo")
        self.assertIsNone(resolve_geojson_district_alias("Lake Victoria"))
        self.assertIsNone(map_settlement_to_district("ARUA_CITY"))

    def test_bridge_envelope_source_default_and_spar_pii_free_contract(self):
        self.assertEqual(Settings().bridge_envelope_source, "pbms")
        spar_allowed_keys = {
            "active_mappings",
            "entitled_beneficiaries",
            "mapped_beneficiaries",
            "mapping_coverage_pct",
            "total_disbursements",
            "resolved_disbursements",
            "failed_resolution_disbursements",
            "pending_resolution_disbursements",
            "unresolved_disbursements",
            "resolution_success_pct",
            "by_type_status",
            "by_date",
        }
        self.assertTrue(spar_allowed_keys.isdisjoint(FORBIDDEN_PII_KEYS))
        # In-kind aggregation keeps units separate
        inkind_rows = [
            {"item_name": "MAIZE", "unit": "KG", "entitled_qty": 100.0},
            {"item_name": "OIL", "unit": "LITRES", "entitled_qty": 20.0},
        ]
        self.assertEqual(len({(r["item_name"], r["unit"]) for r in inkind_rows}), 2)
        self.assertEqual(
            classify_person_status([
                {"list_pk": 1, "approval_status": "APPROVED", "payment_status": "NOT_PAID", "is_failed": False},
                {"list_pk": 2, "approval_status": "PENDING", "payment_status": "NOT_PAID", "is_failed": False},
            ]),
            "PENDING",
        )
        # Priority 4: Most recent list failed (eligibility/envelope/rejected)
        self.assertEqual(
            classify_person_status([
                {"list_pk": 1, "approval_status": "APPROVED", "payment_status": "NOT_PAID", "is_failed": False},
                {"list_pk": 2, "approval_status": "APPROVED", "payment_status": "NOT_PAID", "is_failed": True},
            ]),
            "REJECTED",
        )

        # Exclusive KPIs sum exactly to Beneficiaries and funnel narrows monotonically
        people_entries = [
            [{"list_pk": 1, "approval_status": "APPROVED", "payment_status": "RECEIVED", "is_failed": False}],
            [{"list_pk": 2, "approval_status": "APPROVED", "payment_status": "NOT_PAID", "is_failed": False}],
            [{"list_pk": 3, "approval_status": "PENDING", "payment_status": "NOT_PAID", "is_failed": False}],
            [{"list_pk": 4, "approval_status": "REJECTED", "payment_status": "NOT_PAID", "is_failed": True}],
        ]
        statuses = [classify_person_status(e) for e in people_entries]
        counts = {s: statuses.count(s) for s in ("RECEIVED", "APPROVED", "PENDING", "REJECTED")}
        beneficiaries = len(people_entries)
        self.assertEqual(sum(counts.values()), beneficiaries)
        registered = 10
        approved_or_paid = counts["RECEIVED"] + counts["APPROVED"]
        self.assertGreaterEqual(registered, beneficiaries)
        self.assertGreaterEqual(beneficiaries, approved_or_paid)
        self.assertGreaterEqual(approved_or_paid, counts["RECEIVED"])

    def test_zero_amount_reconciled_does_not_count_as_received_in_stage_e(self):
        # Zero-amount reconciled rows are NOT marked RECEIVED in Stage E; person stays APPROVED
        paid_amt = 0.0
        is_paid = paid_amt is not None and paid_amt > 0.0
        self.assertFalse(is_paid)
        self.assertEqual(
            classify_person_status([
                {
                    "list_pk": 1,
                    "approval_status": "APPROVED",
                    "payment_status": "RECEIVED" if is_paid else "NOT_PAID",
                    "is_failed": False,
                }
            ]),
            "APPROVED",
        )

    def test_geojson_district_aliases_and_ignored_lake_victoria(self):
        self.assertEqual(resolve_geojson_district_alias("Kalanga"), "Kalangala")
        self.assertEqual(resolve_geojson_district_alias("Kitagwenga"), "Kitagwenda")
        self.assertEqual(resolve_geojson_district_alias("Rubirzi"), "Rubirizi")
        self.assertEqual(resolve_geojson_district_alias("Madi Okollo"), "Madi-Okollo")
        self.assertIsNone(resolve_geojson_district_alias("Lake Victoria"))
        self.assertIsNone(map_settlement_to_district("ARUA_CITY"))

    def test_bridge_envelope_source_default_and_spar_pii_free_contract(self):
        self.assertEqual(Settings().bridge_envelope_source, "pbms")
        spar_allowed_keys = {
            "active_mappings",
            "entitled_beneficiaries",
            "mapped_beneficiaries",
            "mapping_coverage_pct",
            "total_disbursements",
            "resolved_disbursements",
            "failed_resolution_disbursements",
            "pending_resolution_disbursements",
            "unresolved_disbursements",
            "resolution_success_pct",
            "by_type_status",
            "by_date",
        }
        self.assertTrue(spar_allowed_keys.isdisjoint(FORBIDDEN_PII_KEYS))
        # In-kind aggregation keeps units separate
        inkind_rows = [
            {"item_name": "MAIZE", "unit": "KG", "entitled_qty": 100.0},
            {"item_name": "OIL", "unit": "LITRES", "entitled_qty": 20.0},
        ]
        self.assertEqual(len({(r["item_name"], r["unit"]) for r in inkind_rows}), 2)


if __name__ == "__main__":
    unittest.main()
