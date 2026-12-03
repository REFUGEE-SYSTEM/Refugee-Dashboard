import unittest

from app.main import ping
from app.queries import age_group_from_birth_date, mask_functional_id, suppress_count


class DashboardApiContractTests(unittest.TestCase):
    def test_ping_contract(self):
        self.assertEqual(ping(), {"status": "ok"})

    def test_functional_id_is_masked(self):
        value = mask_functional_id("UG-123456789")
        self.assertNotEqual(value, "UG-123456789")
        self.assertTrue(value)

    def test_small_counts_are_suppressed(self):
        self.assertEqual(suppress_count(0, 5)["suppressed"], True)
        self.assertEqual(suppress_count(4, 5)["suppressed"], True)
        self.assertEqual(suppress_count(5, 5)["suppressed"], False)
        self.assertEqual(suppress_count(12, 5)["value"], 12)

    def test_age_group_handles_missing_and_valid_birth_date(self):
        self.assertEqual(age_group_from_birth_date(None), "Unknown")
        self.assertIn(age_group_from_birth_date("2015-01-01"), {"0-4", "5-11", "12-17", "18-30", "31-59", "60+", "Unknown"})


if __name__ == "__main__":
    unittest.main()
