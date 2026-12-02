import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from app.cache import TTLCache
from app.location_mapping import HIGHLIGHTED_DISTRICTS, SETTLEMENT_TO_DISTRICT, load_geojson_districts, map_settlement_to_district
from app.queries import (
    FORBIDDEN_PII_KEYS,
    PbmsFilters,
    RegistryFilters,
    build_bgtask_where,
    build_pbms_list_where,
    build_registry_age_bands_sql,
    build_registry_composition_sql,
    build_registry_districts_sql,
    build_registry_grouped_sql,
    build_registry_hh_size_buckets_sql,
    build_registry_kpi_sql,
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


if __name__ == "__main__":
    unittest.main()
