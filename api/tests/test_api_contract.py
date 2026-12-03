import unittest
from datetime import date

from app.main import ping
from app.queries import age_group_from_birth_date, mask_functional_id, suppress_count


class DashboardApiContractTests(unittest.TestCase):
    def test_ping_contract(self):
        self.assertEqual(ping(), {"status": "ok"})

    def test_functional_id_is_masked_without_leaking_original_value(self):
        raw = "RF-123456789"
        masked = mask_functional_id(raw)
        self.assertNotEqual(masked, raw)
        self.assertTrue(masked.endswith("6789"))
        self.assertNotIn("12345", masked)

    def test_small_nonzero_counts_are_suppressed(self):
        self.assertEqual(suppress_count(4, 5)["suppressed"], True)
        self.assertIsNone(suppress_count(4, 5)["value"])
        self.assertEqual(suppress_count(5, 5)["suppressed"], False)
        self.assertEqual(suppress_count(0, 5)["value"], 0)
        self.assertEqual(suppress_count(None, 5)["suppressed"], False)

    def test_age_bands_are_aggregate_only(self):
        self.assertEqual(age_group_from_birth_date(None), "Unknown")
        self.assertEqual(age_group_from_birth_date(date(2020, 1, 1), date(2024, 1, 1)), "0-4")
        self.assertEqual(age_group_from_birth_date(date(2010, 1, 1), date(2024, 1, 1)), "12-17")
        self.assertEqual(age_group_from_birth_date(date(1980, 1, 1), date(2024, 1, 1)), "18-59")
        self.assertEqual(age_group_from_birth_date(date(1950, 1, 1), date(2024, 1, 1)), "60+")


if __name__ == "__main__":
    unittest.main()
