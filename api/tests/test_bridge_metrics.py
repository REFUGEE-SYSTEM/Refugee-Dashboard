"""Unit and consistency tests for Stage 1 unified Bridge cash definitions."""

import unittest

from app.bridge_metrics import (
    classify_cash_entitled_row,
    compute_cash_bridge_metrics,
    compute_cash_cycles_and_attention,
    compute_inkind_bridge_metrics,
    has_registered_account,
    is_entitled_row,
)
from app.queries import (
    BridgeFilters,
    build_bridge_cash_rows_sql,
    build_bridge_daily_disbursed_sql,
    build_bridge_envelope_where,
    build_ledger_layers_payload,
)


class TestBridgeMetrics(unittest.TestCase):
    def test_zero_amount_rows_excluded_from_entitled_sent_paid(self):
        rows = [
            {
                "beneficiary_id": f"z{i}",
                "disbursement_quantity": 0.0,
                "sponsor_bank_dispatch_status": "PROCESSED",
                "bank_account_number": "1234" if i == 0 else "",
                "has_recon": i < 2,
                "reversal_found": False,
            }
            for i in range(5)
        ]
        for r in rows:
            self.assertFalse(is_entitled_row(r))
            self.assertEqual(classify_cash_entitled_row(r), "NOT_ENTITLED")

        m = compute_cash_bridge_metrics(rows, spar_active_ids={"z0", "z1"})
        self.assertEqual(m["on_list"]["value"], 5)
        self.assertEqual(m["entitled"]["value"], 0)
        self.assertEqual(m["with_account"]["value"], 0)
        self.assertEqual(m["payments_sent"]["value"], 0)
        self.assertEqual(m["paid_confirmed"]["value"], 0)
        self.assertEqual(m["total_paid_ugx"]["value"], 0.0)
        self.assertEqual(m["not_paid"]["value"], 0)
        self.assertEqual(m["resolution_success_pct"]["value"], 0.0)
        self.assertEqual(m["mapped_beneficiaries"]["value"], 0)

    def test_no_account_entitled_row(self):
        row = {
            "beneficiary_id": "e1",
            "disbursement_quantity": 1000.0,
            "sponsor_bank_dispatch_status": "PROCESSED",
            "bank_account_number": "",
            "mobile_number": "",
            "mapper_resolved_fa": "",
            "has_recon": False,
            "reversal_found": False,
        }
        self.assertFalse(has_registered_account(row))
        self.assertEqual(classify_cash_entitled_row(row), "NO_ACCOUNT")
        m = compute_cash_bridge_metrics([row])
        self.assertEqual(m["entitled"]["value"], 1)
        self.assertEqual(m["payments_sent"]["value"], 0)
        self.assertEqual(m["paid_confirmed"]["value"], 0)
        self.assertEqual(m["not_paid"]["value"], 1)
        self.assertEqual(m["no_account"]["value"], 1)

    def test_sent_waiting_row(self):
        row = {
            "beneficiary_id": "e2",
            "disbursement_quantity": 1000.0,
            "sponsor_bank_dispatch_status": "PROCESSED",
            "bank_account_number": "ACC-2",
            "has_recon": False,
            "reversal_found": False,
        }
        self.assertEqual(classify_cash_entitled_row(row), "SENT_WAITING")
        m = compute_cash_bridge_metrics([row])
        self.assertEqual(m["with_account"]["value"], 1)
        self.assertEqual(m["payments_sent"]["value"], 1)
        self.assertEqual(m["paid_confirmed"]["value"], 0)
        self.assertEqual(m["not_paid"]["value"], 1)
        self.assertEqual(m["total_paid_ugx"]["value"], 0.0)

    def test_matched_paid_confirmed(self):
        row = {
            "beneficiary_id": "e3",
            "disbursement_quantity": 1000.0,
            "sponsor_bank_dispatch_status": "PROCESSED",
            "bank_account_number": "ACC-3",
            "has_recon": True,
            "reversal_found": False,
        }
        self.assertEqual(classify_cash_entitled_row(row), "PAID_CONFIRMED")
        m = compute_cash_bridge_metrics([row], spar_active_ids={"e3"})
        self.assertEqual(m["paid_confirmed"]["value"], 1)
        self.assertEqual(m["total_paid_ugx"]["value"], 1000.0)
        self.assertEqual(m["not_paid"]["value"], 0)
        self.assertEqual(m["resolution_success_pct"]["value"], 100.0)
        self.assertEqual(m["mapped_beneficiaries"]["value"], 1)

    def test_reversed_and_cancelled_rows(self):
        rev = {
            "beneficiary_id": "e4",
            "disbursement_quantity": 1000.0,
            "sponsor_bank_dispatch_status": "PROCESSED",
            "bank_account_number": "ACC-4",
            "has_recon": True,
            "reversal_found": True,
        }
        canc = {
            "beneficiary_id": "e5",
            "disbursement_quantity": 1000.0,
            "cancellation_status": "CANCELLED",
            "bank_account_number": "ACC-5",
            "has_recon": False,
            "reversal_found": False,
        }
        self.assertEqual(classify_cash_entitled_row(rev), "REVERSED_OR_FAILED")
        self.assertEqual(classify_cash_entitled_row(canc), "REVERSED_OR_FAILED")
        m = compute_cash_bridge_metrics([rev, canc])
        self.assertEqual(m["paid_confirmed"]["value"], 0)
        self.assertEqual(m["reversed_or_failed"]["value"], 2)
        self.assertEqual(m["reversal_or_failure_rate"]["value"], 100.0)
        self.assertEqual(m["not_paid"]["value"], 2)

    def test_consistency_tiles_legend_ledger_daily(self):
        rows = []
        daily_paid = {}
        env_rows = []
        log_rows = []
        spar_ids = {f"p{i}" for i in range(11)}

        for cyc in range(1, 5):
            day = "2026-12-04" if cyc == 1 else "2026-12-07"
            blk = f"BLK-{cyc}"
            env_rows.append({"envelope_id": f"env-{cyc}", "block_ref": blk})
            # 11 entitled & paid (1,000 UGX each)
            for i in range(11):
                rows.append(
                    {
                        "beneficiary_id": f"p{i}",
                        "disbursement_quantity": 1000.0,
                        "sponsor_bank_dispatch_status": "PROCESSED",
                        "bank_account_number": f"ACC-{i}",
                        "has_recon": True,
                        "reversal_found": False,
                    }
                )
                daily_paid[day] = daily_paid.get(day, 0.0) + 1000.0
                cref = f"CUST-{cyc}-{i}"
                log_rows.append({"blk": blk, "cust_ref": cref, "dc": "DEBIT", "amt": 1000.0, "day_ts": day, "hour_ts": f"{day} 11:00"})
                log_rows.append({"blk": "", "cust_ref": cref, "dc": "CREDIT", "amt": 1000.0, "day_ts": day, "hour_ts": f"{day} 11:00"})
            # 11 entitled without account
            for i in range(11, 22):
                rows.append(
                    {
                        "beneficiary_id": f"p{i}",
                        "disbursement_quantity": 1000.0,
                        "sponsor_bank_dispatch_status": "PROCESSED",
                        "bank_account_number": "",
                        "has_recon": False,
                        "reversal_found": False,
                    }
                )
            # 51 zero-amount rows
            for i in range(22, 73):
                rows.append(
                    {
                        "beneficiary_id": f"p{i}",
                        "disbursement_quantity": 0.0,
                        "sponsor_bank_dispatch_status": "PROCESSED",
                        "bank_account_number": "",
                        "has_recon": i < 31,
                        "reversal_found": False,
                    }
                )

        m = compute_cash_bridge_metrics(rows, spar_active_ids=spar_ids)
        ledger = build_ledger_layers_payload(env_rows, log_rows)

        self.assertEqual(m["on_list"]["value"], 292)
        self.assertEqual(m["entitled"]["value"], 88)
        self.assertEqual(m["with_account"]["value"], 44)
        self.assertEqual(m["payments_sent"]["value"], 44)
        self.assertEqual(m["paid_confirmed"]["value"], 44)
        self.assertEqual(m["total_paid_ugx"]["value"], 44000.0)
        self.assertEqual(m["not_paid"]["value"], 44)
        self.assertEqual(m["resolution_success_pct"]["value"], 50.0)
        self.assertEqual(m["mapped_beneficiaries"]["value"], 11)
        self.assertEqual(m["entitled_beneficiaries"]["value"], 22)

        # Payment status legend sums to entitled
        legend_sum = sum(s["value"] for s in m["stages"])
        self.assertEqual(legend_sum, m["entitled"]["value"])

        # Total paid == Bank Ledger == Daily chart sum
        self.assertEqual(m["total_paid_ugx"]["value"], ledger["totals"]["debit_ugx"])
        self.assertEqual(m["total_paid_ugx"]["value"], sum(daily_paid.values()))

    def test_language_check_no_jargon_or_raw_codes(self):
        import os
        import re

        m = compute_cash_bridge_metrics(
            [
                {
                    "beneficiary_id": "p1",
                    "disbursement_quantity": 1000.0,
                    "sponsor_bank_dispatch_status": "PROCESSED",
                    "bank_account_number": "ACC-1",
                    "has_recon": True,
                    "reversal_found": False,
                }
            ]
        )
        labels = [s["label"] for s in m["stages"]]
        forbidden = ("CASH_DIGITAL", "PENDING", "COMMODITY", "SENT_TO_BANK", "UNRESOLVED_OR_PENDING", "FA_RESOLVED", "None", "null", "UTC", "TBD", "TODO", "PLACEHOLDER")
        for lbl in labels:
            self.assertNotIn("_", lbl, f"Underscore in stage label: {lbl}")
            for tok in forbidden:
                self.assertNotIn(tok, lbl, f"Forbidden token {tok} in {lbl}")

        root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
        with open(os.path.join(root, "ui", "src", "config", "dashboards.js"), encoding="utf-8") as f:
            dash_js = f.read()
        with open(os.path.join(root, "ui", "src", "components", "BridgeDashboard.jsx"), encoding="utf-8") as f:
            br_jsx = f.read()

        self.assertNotIn("Goal: Aggregates only", br_jsx)
        m_footer = re.search(r'id:\s*"bridge".*?footerGoal:\s*"([^"]+)"', dash_js, flags=re.S)
        self.assertIsNotNone(m_footer)
        self.assertEqual(m_footer.group(1), "No personal data is shown. Fictional demo data.")
        for raw in ("CASH_DIGITAL", "COMMODITY", "SENT_TO_BANK", "UNRESOLVED_OR_PENDING", "TBD", "PLACEHOLDER", "UTC"):
            self.assertNotIn(raw, br_jsx)

    def test_cycles_summary_attention_and_cycle_filter(self):
        rows = [
            {"programme": "RICAP", "cycle_name": "Disbursement Cycle 1", "beneficiary_id": "p1", "disbursement_quantity": 1000.0, "sponsor_bank_dispatch_status": "PROCESSED", "bank_account_number": "A1", "has_recon": True, "reversal_found": False},
            {"programme": "RICAP", "cycle_name": "Disbursement Cycle 1", "beneficiary_id": "p2", "disbursement_quantity": 1000.0, "sponsor_bank_dispatch_status": "PROCESSED", "bank_account_number": "", "has_recon": False, "reversal_found": False},
            {"programme": "RICAP", "cycle_name": "Disbursement Cycle 1", "beneficiary_id": "z1", "disbursement_quantity": 0.0, "sponsor_bank_dispatch_status": "PROCESSED", "bank_account_number": "", "has_recon": False, "reversal_found": False},
        ]
        res = compute_cash_cycles_and_attention(rows, env_rows=[{"cycle_name": "Disbursement Cycle 1", "funds_available": "FUNDS_AVAILABLE", "funds_blocked": "FUNDS_BLOCK_SUCCESS"}])
        self.assertEqual(len(res["cycles"]), 1)
        c = res["cycles"][0]
        self.assertEqual(c["on_list"]["value"], 3)
        self.assertEqual(c["entitled"]["value"], 2)
        self.assertEqual(c["paid"]["value"], 1)
        self.assertEqual(c["not_paid"]["value"], 1)
        self.assertIn("1 paid", c["status"])
        self.assertIn("1 no bank account", c["status"])
        self.assertEqual(len(res["attention_items"]), 1)
        self.assertIn("1 entitled people not paid: no registered bank account", res["attention_items"][0]["text"])

        # All paid -> empty attention_items
        res_ok = compute_cash_cycles_and_attention([rows[0]], env_rows=[{"cycle_name": "Disbursement Cycle 1", "funds_available": "FUNDS_AVAILABLE", "funds_blocked": "FUNDS_BLOCK_SUCCESS"}])
        self.assertEqual(res_ok["attention_items"], [])
        self.assertEqual(res_ok["cycles"][0]["status"], "All paid")

        # Cycle filter SQL
        w, p = build_bridge_envelope_where(BridgeFilters(cycle_name="Disbursement Cycle 2"), ["RICAP"])
        self.assertIn("e.cycle_code_mnemonic = %s", w)
        self.assertIn("Disbursement Cycle 2", p)

    def test_filters_affect_tiles_charts_attention_and_cycles_consistently(self):
        # Build 4 cycles (Cycle 1 on 2026-12-04, Cycles 2-4 on 2026-12-07), matching live structure
        all_rows = []
        for cyc in range(1, 5):
            day = "2026-12-04" if cyc == 1 else "2026-12-07"
            cname = f"Disbursement Cycle {cyc}"
            for i in range(11):
                all_rows.append(
                    {
                        "programme": "Refugee Individual Cash Assistance Program",
                        "cycle_name": cname,
                        "day": day,
                        "beneficiary_id": f"p{i}",
                        "disbursement_quantity": 1000.0,
                        "sponsor_bank_dispatch_status": "PROCESSED",
                        "bank_account_number": f"ACC-{i}",
                        "has_recon": True,
                        "reversal_found": False,
                    }
                )
            for i in range(11, 22):
                all_rows.append(
                    {
                        "programme": "Refugee Individual Cash Assistance Program",
                        "cycle_name": cname,
                        "day": day,
                        "beneficiary_id": f"p{i}",
                        "disbursement_quantity": 1000.0,
                        "sponsor_bank_dispatch_status": "PROCESSED",
                        "bank_account_number": "",
                        "has_recon": False,
                        "reversal_found": False,
                    }
                )
            for i in range(22, 73):
                all_rows.append(
                    {
                        "programme": "Refugee Individual Cash Assistance Program",
                        "cycle_name": cname,
                        "day": day,
                        "beneficiary_id": f"p{i}",
                        "disbursement_quantity": 0.0,
                        "sponsor_bank_dispatch_status": "PROCESSED",
                        "bank_account_number": "",
                        "has_recon": i < 31,
                        "reversal_found": False,
                    }
                )

        def apply_filter(programme=None, cycle_name=None, date_from=None, date_to=None):
            return [
                r
                for r in all_rows
                if (not programme or r["programme"] == programme)
                and (not cycle_name or r["cycle_name"] == cycle_name)
                and (not date_from or r["day"] >= date_from)
                and (not date_to or r["day"] <= date_to)
            ]

        # (a) Cycle = Disbursement Cycle 2
        c2_rows = apply_filter(cycle_name="Disbursement Cycle 2")
        m_c2 = compute_cash_bridge_metrics(c2_rows)
        ca_c2 = compute_cash_cycles_and_attention(c2_rows)
        self.assertEqual(m_c2["on_list"]["value"], 73)
        self.assertEqual(m_c2["entitled"]["value"], 22)
        self.assertEqual(m_c2["with_account"]["value"], 11)
        self.assertEqual(m_c2["paid_confirmed"]["value"], 11)
        self.assertEqual(m_c2["not_paid"]["value"], 11)
        self.assertEqual(m_c2["total_paid_ugx"]["value"], 11000.0)
        self.assertEqual(len(ca_c2["cycles"]), 1)
        self.assertEqual(ca_c2["attention_items"][0]["text"], "11 entitled people not paid: no registered bank account")

        # (b) Date range: only 4 Dec -> 11 paid (11,000 UGX); only 7 Dec -> 33 paid (33,000 UGX)
        dec4 = compute_cash_bridge_metrics(apply_filter(date_from="2026-12-04", date_to="2026-12-04"))
        self.assertEqual(dec4["paid_confirmed"]["value"], 11)
        self.assertEqual(dec4["total_paid_ugx"]["value"], 11000.0)
        dec7 = compute_cash_bridge_metrics(apply_filter(date_from="2026-12-07", date_to="2026-12-07"))
        self.assertEqual(dec7["paid_confirmed"]["value"], 33)
        self.assertEqual(dec7["total_paid_ugx"]["value"], 33000.0)

        # (c) Programme filter matching nothing -> zeros and "Nothing needs attention" (empty attention_items)
        none_rows = apply_filter(programme="Nonexistent Programme")
        m_none = compute_cash_bridge_metrics(none_rows)
        ca_none = compute_cash_cycles_and_attention(none_rows)
        self.assertEqual(m_none["on_list"]["value"], 0)
        self.assertEqual(m_none["entitled"]["value"], 0)
        self.assertEqual(m_none["paid_confirmed"]["value"], 0)
        self.assertEqual(m_none["total_paid_ugx"]["value"], 0.0)
        self.assertEqual(ca_none["cycles"], [])
        self.assertEqual(ca_none["attention_items"], [])

        # SQL builders accept cycle_name + date range consistently
        f_sql = BridgeFilters(programme="RICAP", cycle_name="Disbursement Cycle 2", date_from="2026-12-04", date_to="2026-12-07")
        for fn in (build_bridge_cash_rows_sql, build_bridge_daily_disbursed_sql):
            sql, params = fn(f_sql, ["RICAP"])
            self.assertIn("e.cycle_code_mnemonic = %s", sql)
            self.assertIn("Asia/Kolkata", sql)
            self.assertIn("Disbursement Cycle 2", params)

    def test_inkind_aggregations_language_and_pii_guard(self):
        import json

        envs = [
            {
                "id": "env-ik-1",
                "benefit_program_mnemonic": "RWCNSP",
                "cycle_code_mnemonic": "Disbursement Cycle 5",
                "number_of_disbursements": 48,
                "total_disbursement_quantity": 17,
                "created_at": "2026-12-07T07:16:00",
                "updated_at": "2026-12-07T07:20:00",
            }
        ]
        disbs = [{"id": f"e{i}", "disbursement_envelope_id": "env-ik-1", "disbursement_quantity": 1.0} for i in range(17)] + [
            {"id": f"z{i}", "disbursement_envelope_id": "env-ik-1", "disbursement_quantity": 0.0} for i in range(31)
        ]
        geos = [
            {
                "disbursement_envelope_id": "env-ik-1",
                "administrative_zone_mnemonic_large": "MADI_OKOLO",
                "administrative_zone_mnemonic_small": "RHINO_CAMP",
                "no_of_beneficiaries": 10,
                "total_quantity": 10.0,
                "warehouse_mnemonic": "WH_KAMPALA_001",
                "agency_mnemonic": "AG_UNHCR_UG_001",
            },
            {
                "disbursement_envelope_id": "env-ik-1",
                "administrative_zone_mnemonic_large": "YUMBE",
                "administrative_zone_mnemonic_small": "BIDI_BIDI",
                "no_of_beneficiaries": 7,
                "total_quantity": 7.0,
                "warehouse_mnemonic": "WH_BIDIBIDI_001",
                "agency_mnemonic": "AG_OPM_UG_001",
            },
        ]
        ik = compute_inkind_bridge_metrics(envs, disbs, geos, notif_count=0)
        self.assertEqual(ik["kpis"]["kits_declared"]["value"], 17)
        self.assertEqual(ik["kpis"]["entitled_people"]["value"], 17)
        self.assertEqual(ik["kpis"]["kits_assigned_warehouse"]["value"], 17)
        self.assertEqual(ik["kpis"]["locations_identified"]["value"], 2)
        self.assertEqual(ik["kpis"]["warehouses_used"]["value"], 2)
        self.assertEqual(ik["kpis"]["agencies_used"]["value"], 2)
        self.assertIsNone(ik["kpis"]["deliveries_confirmed"])
        self.assertEqual(ik["kpis"]["deliveries_note"], "Not available: no delivery confirmation feed yet")
        self.assertEqual(ik["kpis"]["partner_messages_note"], "Switched off in this demo")
        self.assertEqual(ik["kpis"]["not_assigned_yet"]["value"], 0)
        self.assertEqual(ik["attention_items"], [])
        self.assertIn("IST", ik["cycles"][0]["last_update_ist"])

        # Language check: no underscores in humanized labels; no mismatched people counts
        for grp in (ik["by_warehouse"], ik["by_agency"], ik["by_location"]):
            for item in grp:
                self.assertNotIn("_", item["label"])
                self.assertNotIn("people", item)
        self.assertTrue(len(ik["sankey_nodes"]) > 0)
        self.assertTrue(len(ik["sankey_links"]) > 0)

        # PII guard on entire serialized payload
        serialized = json.dumps(ik)
        for pii_key in ("beneficiary_name", "beneficiary_phone", "beneficiary_email", "recipient", "payload"):
            self.assertNotIn(pii_key, serialized)

        # Missing warehouse / agency -> Needs attention items
        geos_missing = [{**geos[0], "warehouse_mnemonic": "", "agency_mnemonic": ""}]
        ik_miss = compute_inkind_bridge_metrics(envs, disbs, geos_missing)
        texts = [a["text"] for a in ik_miss["attention_items"]]
        self.assertTrue(any("no warehouse assigned" in t for t in texts))
        self.assertTrue(any("no agency assigned" in t for t in texts))

    def test_stage5_revision_totals_stepdown_and_warehouse_agency_sums(self):
        import json

        # Cash: 4 cycles x 73 on list (292), 22 entitled/cycle (88), 11 with account/cycle (44), 44 paid (44,000 UGX)
        cash_rows = []
        for cyc_idx in range(1, 5):
            cyc = f"Disbursement Cycle {cyc_idx}"
            for i in range(11):
                cash_rows.append(
                    {
                        "beneficiary_id": f"c{cyc_idx}-p-{i}",
                        "programme": "Cash Programme",
                        "cycle_name": cyc,
                        "cycle_code_mnemonic": cyc,
                        "disbursement_quantity": 1000.0,
                        "bank_account_number": f"ACC-{i}",
                        "sponsor_bank_dispatch_status": "PROCESSED",
                        "has_recon": True,
                        "reversal_found": False,
                        "remittance_amount": 1000.0,
                    }
                )
            for i in range(11):
                cash_rows.append(
                    {
                        "beneficiary_id": f"c{cyc_idx}-na-{i}",
                        "programme": "Cash Programme",
                        "cycle_name": cyc,
                        "cycle_code_mnemonic": cyc,
                        "disbursement_quantity": 1000.0,
                        "bank_account_number": "",
                        "sponsor_bank_dispatch_status": "PENDING",
                        "has_recon": False,
                        "reversal_found": False,
                    }
                )
            for i in range(51):
                cash_rows.append(
                    {
                        "beneficiary_id": f"c{cyc_idx}-z-{i}",
                        "programme": "Cash Programme",
                        "cycle_name": cyc,
                        "cycle_code_mnemonic": cyc,
                        "disbursement_quantity": 0.0,
                        "bank_account_number": "",
                        "sponsor_bank_dispatch_status": "PENDING",
                        "has_recon": False,
                        "reversal_found": False,
                    }
                )
        ck = compute_cash_bridge_metrics(cash_rows)
        self.assertEqual(ck["on_list"]["value"], 292)
        self.assertEqual(ck["entitled"]["value"], 88)
        self.assertEqual(ck["with_account"]["value"], 44)
        self.assertEqual(ck["payments_sent"]["value"], 44)
        self.assertEqual(ck["paid_confirmed"]["value"], 44)
        self.assertEqual(ck["total_paid_ugx"]["value"], 44000.0)
        self.assertEqual(ck["not_paid"]["value"], 44)
        self.assertEqual(ck["reversal_or_failure_rate"]["value"], 0.0)
        # Step-down losses
        self.assertEqual(ck["on_list"]["value"] - ck["entitled"]["value"], 204)
        self.assertEqual(ck["entitled"]["value"] - ck["with_account"]["value"], 44)
        # Cash cycle donuts: paid + not paid = 22,000 UGX per cycle
        cash_cyc = compute_cash_cycles_and_attention(cash_rows)
        self.assertEqual(len(cash_cyc["cycles"]), 4)
        for c in cash_cyc["cycles"]:
            self.assertEqual(c["paid_ugx"] + c["unpaid_ugx"], 22000.0)

        # In-kind: 6 cycles -> 17, 17, 13, 17, 17, 17 = 98 kits across 6 locations, 3 warehouses, 4 agencies
        cycle_kits = [17, 17, 13, 17, 17, 17]
        envs = []
        disbs = []
        geos = []
        whs = ["WH_KAMPALA_001", "WH_BIDIBIDI_001", "WH_NAKIVALE_001"]
        ags = ["AG_UNHCR_UG_001", "AG_OPM_UG_001", "AG_URCS_UG_001", "AG_WFP_UG_001"]
        locs = [
            ("KAMPALA", "KAMPALA"),
            ("ISINGIRO", "NAKIVALE"),
            ("YUMBE", "BIDI_BIDI"),
            ("KIRYANDONGO", "KIRYANDONGO"),
            ("MADI_OKOLO", "RHINO_CAMP"),
            ("ADJUMANI", "ADJUMANI"),
        ]
        for idx, k_cnt in enumerate(cycle_kits):
            env_id = f"env-ik-{idx + 2}"
            envs.append(
                {
                    "id": env_id,
                    "benefit_program_mnemonic": "RWCNSP",
                    "cycle_code_mnemonic": f"Disbursement Cycle {idx + 2}",
                    "number_of_disbursements": 20,
                    "total_disbursement_quantity": k_cnt,
                    "created_at": "2026-12-07T07:16:00",
                    "updated_at": "2026-12-07T07:20:00",
                }
            )
            for j in range(k_cnt):
                disbs.append({"id": f"{env_id}-d-{j}", "disbursement_envelope_id": env_id, "disbursement_quantity": 1.0})
            # Split cycle kits across 2 geo rows
            first = k_cnt // 2
            second = k_cnt - first
            for g_i, qty in enumerate((first, second)):
                lg, sm = locs[(idx + g_i) % len(locs)]
                geos.append(
                    {
                        "disbursement_envelope_id": env_id,
                        "administrative_zone_mnemonic_large": lg,
                        "administrative_zone_mnemonic_small": sm,
                        "no_of_beneficiaries": qty + 5,
                        "total_quantity": float(qty),
                        "warehouse_mnemonic": whs[(idx + g_i) % len(whs)],
                        "agency_mnemonic": ags[(idx + g_i) % len(ags)],
                    }
                )
        ik = compute_inkind_bridge_metrics(envs, disbs, geos, notif_count=0)
        self.assertEqual(ik["kpis"]["kits_declared"]["value"], 98)
        self.assertEqual(ik["kpis"]["kits_assigned_warehouse"]["value"], 98)
        self.assertEqual(ik["kpis"]["locations_identified"]["value"], 6)
        self.assertEqual(ik["kpis"]["warehouses_used"]["value"], 3)
        self.assertEqual(ik["kpis"]["agencies_used"]["value"], 4)
        self.assertEqual([c["entitled"]["value"] for c in ik["cycles"]], cycle_kits)

        # Stacked bar (Kits by warehouse and agency) segments add up to 98 and to each warehouse total
        wh_ag_links = [
            l for l in ik["sankey_links"]
            if l["source"].startswith("Warehouse: ") and l["target"].startswith("Agency: ")
        ]
        self.assertEqual(sum(l["value"] for l in wh_ag_links), 98)
        wh_from_links = {}
        for l in wh_ag_links:
            wh_name = l["source"].replace("Warehouse: ", "", 1)
            wh_from_links[wh_name] = wh_from_links.get(wh_name, 0) + l["value"]
        for wh in ik["by_warehouse"]:
            self.assertEqual(wh_from_links.get(wh["label"], 0), wh["kits"])

        # Language check & PII guard across both payloads
        def _iter_strings(obj):
            if isinstance(obj, str):
                yield obj
            elif isinstance(obj, dict):
                for v in obj.values():
                    yield from _iter_strings(v)
            elif isinstance(obj, list):
                for v in obj:
                    yield from _iter_strings(v)

        for payload in (ck, ik):
            serialized = json.dumps(payload)
            for pii_key in ("beneficiary_name", "beneficiary_phone", "beneficiary_email"):
                self.assertNotIn(pii_key, serialized)
            for s in _iter_strings(payload):
                for forbidden in ("None", "null", "UTC", "placeholder"):
                    self.assertNotIn(forbidden, s)
            if payload is ik:
                for grp in (ik["by_warehouse"], ik["by_agency"], ik["by_location"]):
                    for item in grp:
                        self.assertNotIn("_", item["label"])
                        self.assertNotIn("people", item)

    def test_inkind_delivery_confirmations_summary_and_fallback(self):
        """In-kind deliveries_confirmed uses delivery_confirmations_summary and falls back cleanly when None."""
        envs = [
            {
                "id": f"env-ik-{c}",
                "benefit_program_mnemonic": "RWCNSP",
                "cycle_code_mnemonic": f"Disbursement Cycle {c}",
                "number_of_disbursements": 48,
                "total_disbursement_quantity": qty,
                "created_at": f"2026-12-0{c}T05:00:00Z",
            }
            for c, qty in ((2, 17), (3, 17), (4, 13), (5, 17), (6, 17), (7, 17), (8, 17))
        ]
        disbs = [
            {"disbursement_envelope_id": f"env-ik-{c}", "disbursement_quantity": 1.0}
            for c, qty in ((2, 17), (3, 17), (4, 13), (5, 17), (6, 17), (7, 17), (8, 17))
            for _ in range(qty)
        ]
        delivery_rows = [
            {"disbursement_envelope_id": "env-ik-7", "kits_planned": 17, "kits_confirmed": 17, "last_confirmed_at": "2026-12-09T09:37:00Z"},
            {"disbursement_envelope_id": "env-ik-8", "kits_planned": 17, "kits_confirmed": 17, "last_confirmed_at": "2026-12-09T09:40:00Z"},
        ]
        ik = compute_inkind_bridge_metrics(envs, disbs, [], notif_count=0, delivery_rows=delivery_rows)
        self.assertEqual(ik["kpis"]["kits_declared"]["value"], 115)
        self.assertEqual(ik["kpis"]["deliveries_confirmed"]["value"], 34)
        self.assertEqual(ik["kpis"]["deliveries_note"], "of 115 kits (29.6%)")
        by_cyc = {c["cycle_name"]: c for c in ik["cycles"]}
        self.assertEqual(by_cyc["Disbursement Cycle 7"]["delivered"], "17 of 17")
        self.assertEqual(by_cyc["Disbursement Cycle 8"]["delivered"], "17 of 17")
        self.assertEqual(by_cyc["Disbursement Cycle 4"]["delivered"], "0 of 13")
        self.assertEqual(by_cyc["Disbursement Cycle 2"]["delivered"], "0 of 17")

        # Fallback when view/grant missing (delivery_rows=None)
        ik_none = compute_inkind_bridge_metrics(envs, disbs, [], notif_count=0, delivery_rows=None)
        self.assertIsNone(ik_none["kpis"]["deliveries_confirmed"])
        self.assertEqual(ik_none["kpis"]["deliveries_note"], "Not available: no delivery confirmation feed yet")
        self.assertTrue(all(c["delivered"] == "Not available" for c in ik_none["cycles"]))


if __name__ == "__main__":
    unittest.main()
