import json
import os
import re
import unittest
from PIL import Image


ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))


class TestUiHeaderLogo(unittest.TestCase):
    def test_uganda_flag_asset_exists_transparent_and_under_25kb(self):
        asset = os.path.join(ROOT, "ui", "public", "uganda-flag.png")
        self.assertTrue(os.path.isfile(asset), "uganda-flag.png missing")
        size = os.path.getsize(asset)
        self.assertGreater(size, 1000)
        self.assertLess(size, 25 * 1024)
        with Image.open(asset) as im:
            self.assertEqual(im.mode, "RGBA")
            self.assertEqual(im.height, 64)
            self.assertLess(im.getchannel("A").getextrema()[0], 255)

    def test_app_jsx_uses_single_header_flag_and_shared_constants(self):
        with open(os.path.join(ROOT, "ui", "src", "App.jsx"), encoding="utf-8") as f:
            app_jsx = f.read()
        with open(os.path.join(ROOT, "ui", "src", "components", "shared", "DashboardSidebar.jsx"), encoding="utf-8") as f:
            side_jsx = f.read()
        self.assertIn('src="/uganda-flag.png"', side_jsx)
        self.assertNotIn("brand-logo", app_jsx)
        self.assertNotIn("brand-badge", app_jsx)
        self.assertNotIn("uganda-flag-ribbon.png", app_jsx)
        self.assertNotIn("html2canvas", app_jsx)

        with open(os.path.join(ROOT, "ui", "package.json"), encoding="utf-8") as f:
            pkg = json.load(f)
        self.assertNotIn("html2canvas", pkg.get("dependencies", {}))

        with open(os.path.join(ROOT, "ui", "src", "components", "PbmsDashboard.jsx"), encoding="utf-8") as f:
            pbms_jsx = f.read()
        for removed in ("html2canvas", "Export CSV", "Screenshot", "handleBack"):
            self.assertNotIn(removed, pbms_jsx)
        for marker in ("UgandaDistrictMapCanvas", "UgandaMapSectionLine", 'type: "sankey"', 'type: "heatmap"', 'roseType: "area"', "LiquidFillPaid", "InKindBulletList", "Click the district or press Esc to show all districts", "No beneficiaries"):
            self.assertIn(marker, pbms_jsx)
        for removed in ("PaidPictogramArray", "silentUnmatched={true}", "ov-ben-zoom-card", "ov-ben-reset-btn", "Back to all districts"):
            self.assertNotIn(removed, pbms_jsx)

    def test_styles_css_defines_header_flag_and_clean_title(self):
        with open(os.path.join(ROOT, "ui", "src", "styles.css"), encoding="utf-8") as f:
            css = f.read()
        self.assertIn(".header-flag", css)
        self.assertIn("height: 32px", css)
        self.assertIn(".topbar-title", css)
        self.assertIn("font-size: 22px", css)
        self.assertIn("text-overflow: ellipsis", css)
        self.assertNotIn(".brand-logo", css)
        self.assertNotIn(".brand-badge", css)

    def test_overview_banner_and_geojson_assets(self):
        old_banner = os.path.join(ROOT, "ui", "public", "uganda-flag-banner.png")
        self.assertFalse(os.path.exists(old_banner), "old uganda-flag-banner.png should be removed")

        banner = os.path.join(ROOT, "ui", "public", "uganda-flag-ribbon.png")
        self.assertTrue(os.path.isfile(banner), "uganda-flag-ribbon.png missing")
        self.assertLess(os.path.getsize(banner), 60 * 1024)
        with Image.open(banner) as im:
            self.assertIn(im.mode, ("RGBA", "P"))
            self.assertGreaterEqual(im.height, 192)
            self.assertLess(im.convert("RGBA").getchannel("A").getextrema()[0], 255)

        geo = os.path.join(ROOT, "ui", "public", "uganda-districts.geojson")
        self.assertTrue(os.path.isfile(geo), "uganda-districts.geojson missing")
        self.assertLess(os.path.getsize(geo), 300 * 1024)
        with open(geo, encoding="utf-8") as f:
            gj = json.load(f)
        self.assertEqual(gj.get("type"), "FeatureCollection")
        self.assertEqual(len(gj.get("features", [])), 137)
        names = {(ft.get("properties") or {}).get("name") for ft in gj.get("features", [])}
        for hd in ("Isingiro", "Adjumani", "Yumbe", "Madi Okollo", "Terego", "Kiryandongo"):
            self.assertIn(hd, names, f"Highlighted district {hd} missing in geojson")

    def test_overview_palette_variables_and_wcag_contrast(self):
        palette_path = os.path.join(ROOT, "ui", "src", "styles", "palette.css")
        with open(palette_path, encoding="utf-8") as f:
            css = f.read()
        vars_map = dict(re.findall(r"(--[a-z0-9-]+)\s*:\s*(#[0-9a-fA-F]{6})", css))
        for required in (
            "--blue-900", "--blue-800", "--blue-700", "--blue-600",
            "--bg-page", "--bg-card", "--text-primary", "--text-muted",
            "--cat-emerald", "--cat-coral", "--cat-amber", "--cat-violet",
            "--cat-rose", "--cat-sand", "--cat-olive", "--cat-crimson", "--cat-slate",
            "--map-other-1", "--map-other-2", "--map-other-3", "--map-none",
            "--kpi-emerald-bg", "--kpi-emerald-ink",
            "--kpi-olive-bg", "--kpi-olive-ink",
            "--kpi-amber-bg", "--kpi-amber-ink",
            "--kpi-violet-bg", "--kpi-violet-ink",
            "--kpi-sand-bg", "--kpi-sand-ink",
            "--kpi-rose-bg", "--kpi-rose-ink",
        ):
            self.assertIn(required, vars_map)

        # Six district colours must be pairwise distinct and >= 3:1 vs --map-none
        dist_colors = [
            vars_map[f"--dist-{k}"]
            for k in ("isingiro", "adjumani", "yumbe", "madi-okollo", "terego", "kiryandongo")
        ]
        self.assertEqual(len(set(dist_colors)), 6)
        self.assertNotIn(vars_map["--map-none"].lower(), ("#ffffff", "#eef0f2", "#f3f4f6"))

        def rel_lum(hex_c):
            rgb = [int(hex_c[i:i + 2], 16) / 255.0 for i in (1, 3, 5)]
            lin = [c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4 for c in rgb]
            return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]

        def ratio(c1, c2):
            l1, l2 = sorted([rel_lum(c1), rel_lum(c2)], reverse=True)
            return (l1 + 0.05) / (l2 + 0.05)

        for dc in dist_colors:
            self.assertGreaterEqual(ratio(dc, vars_map["--map-none"]), 3.0, f"District {dc} contrast vs map-none < 3:1")

        self.assertGreaterEqual(ratio("#ffffff", vars_map["--blue-900"]), 4.5)
        self.assertGreaterEqual(ratio("#ffffff", vars_map["--blue-800"]), 4.5)
        self.assertGreaterEqual(ratio("#ffffff", vars_map["--blue-700"]), 4.5)
        self.assertGreaterEqual(ratio(vars_map["--text-primary"], vars_map["--bg-card"]), 4.5)
        self.assertGreaterEqual(ratio(vars_map["--text-muted"], vars_map["--bg-card"]), 4.5)
        for tone in ("emerald", "olive", "amber", "violet", "sand", "rose"):
            self.assertGreaterEqual(
                ratio(vars_map[f"--kpi-{tone}-ink"], vars_map[f"--kpi-{tone}-bg"]),
                4.5,
                f"KPI {tone} ink contrast < 4.5:1",
            )
            self.assertGreaterEqual(
                ratio(vars_map[f"--kpi-{tone}-accent"], "#ffffff"),
                3.0,
                f"KPI {tone} accent contrast < 3:1",
            )

    def test_dashboard_v5_charts_expand_sidebar_and_clean_header(self):
        with open(os.path.join(ROOT, "ui", "index.html"), encoding="utf-8") as f:
            idx_html = f.read()
        self.assertIn("<title>Refugee Registered Dashboard</title>", idx_html)

        self.assertFalse(os.path.exists(os.path.join(ROOT, "ui", "src", "config", "nav.js")))

        with open(os.path.join(ROOT, "ui", "src", "components", "OverviewDashboard.jsx"), encoding="utf-8") as f:
            ov_jsx = f.read()
        with open(os.path.join(ROOT, "ui", "src", "config", "dashboards.js"), encoding="utf-8") as f:
            dash_js = f.read()
        with open(os.path.join(ROOT, "ui", "src", "components", "shared", "DashboardSidebar.jsx"), encoding="utf-8") as f:
            side_jsx = f.read()
        with open(os.path.join(ROOT, "ui", "src", "components", "shared", "ExpandedWindow.jsx"), encoding="utf-8") as f:
            exp_jsx = f.read()
        with open(os.path.join(ROOT, "ui", "src", "components", "shared", "ChartPanel.jsx"), encoding="utf-8") as f:
            panel_jsx = f.read()

        self.assertIn("Refugee Registered Dashboard", dash_js)
        self.assertIn("Refugee Uganda", dash_js)
        self.assertIn("With disability (WG)", ov_jsx)
        self.assertIn("Registry insights", ov_jsx)
        self.assertIn("Gender & age", ov_jsx)
        self.assertIn("ov-pin-btn", side_jsx)
        self.assertIn("Escape", exp_jsx)
        for fid in ("ov-legal", "ov-origin", "ov-gender", "ov-uasc", "ov-hh", "ov-rec"):
            self.assertIn(fid, dash_js)
        # 6 distinct chart styles
        for marker in ('type: "gauge"', 'type: "line"', "showBackground: true", 'type: "radar"', 'stack: "gender"'):
            self.assertIn(marker, ov_jsx)
        # Expand buttons on all 7 panels (via ExpandBtn or ChartPanel onExpand)
        for title in (
            "Legal Status",
            "Age Distribution",
            "Registry insights",
            "Refugees by District",
            "Household Composition",
            "Country of Origin",
            "Gender & age",
        ):
            self.assertTrue(
                f'ExpandBtn title="{title}"' in ov_jsx or f'title="{title}"' in ov_jsx,
                f"Missing expand control for {title}",
            )
        self.assertIn("ExpandBtn", panel_jsx)
        for removed in ("html2canvas", "handleBack", "handleExportCsv", "handleScreenshot", "Export CSV", "Screenshot", "Persons with Disability (WG)", "ov-filter-bar", ">Dashboard<", "Refugee Management System", "RMS Uganda", "Alerts", "Current Settlement", "Groups under 5 flagged (<5)"):
            self.assertNotIn(removed, ov_jsx)

        with open(os.path.join(ROOT, "ui", "src", "utils", "tooltipConfig.js"), encoding="utf-8") as f:
            tt_js = f.read()
        self.assertIn("appendToBody: true", tt_js)
        self.assertIn("confine: false", tt_js)

        with open(os.path.join(ROOT, "ui", "src", "components", "UgandaMapCard.jsx"), encoding="utf-8") as f:
            map_jsx = f.read()
        self.assertIn("Refugees by District", map_jsx)
        self.assertIn("Uganda Map", map_jsx)
        self.assertIn("not mapped to a district", map_jsx)
        self.assertIn("LEGEND_COUNTS_PANEL = true", map_jsx)
        self.assertIn("LEGEND_COUNTS_EXPANDED = false", map_jsx)
        self.assertNotIn("Current Settlement", map_jsx)
        self.assertNotIn('"<5"', map_jsx)

        with open(os.path.join(ROOT, "ui", "src", "styles", "overview.css"), encoding="utf-8") as f:
            ov_css = f.read()
        self.assertIn("29%", ov_css)
        self.assertIn("64px", ov_css)
        self.assertIn("width: 280px", ov_css)
        self.assertIn("clamp(640px, 56vw, 1040px)", ov_css)
        self.assertIn("max-height: 75vh", ov_css)
        self.assertIn("max-height: 80vh", ov_css)
        self.assertIn("--z-sidebar:", ov_css)
        self.assertIn("--z-overlay:", ov_css)
        self.assertIn("--z-tooltip:", ov_css)

    def test_single_page_overview_root_redirect_and_no_pbms_or_old_registry(self):
        with open(os.path.join(ROOT, "ui", "src", "App.jsx"), encoding="utf-8") as f:
            app_jsx = f.read()
        self.assertIn("return <OverviewDashboard />;", app_jsx)
        self.assertNotIn("RegistryCharts", app_jsx)
        self.assertNotIn("/api/registry/charts/trend", app_jsx)

        with open(os.path.join(ROOT, "docker", "ui", "nginx.conf"), encoding="utf-8") as f:
            nginx = f.read()
        self.assertIn("location = /overview", nginx)
        self.assertIn("return 302 /;", nginx)

        with open(os.path.join(ROOT, "ui", "src", "components", "OverviewDashboard.jsx"), encoding="utf-8") as f:
            ov_jsx = f.read()
        for forbidden in ("/api/pbms", "People Entitled", "Programmes & Payments", "not affected by registry person filters"):
            self.assertNotIn(forbidden, ov_jsx)

        with open(os.path.join(ROOT, "ui", "src", "config", "dashboards.js"), encoding="utf-8") as f:
            dash_js = f.read()
        self.assertIn("Refugee Registered Dashboard", dash_js)
        for old_item in (">Home<", ">Registry<", "New registration", "PBMS dashboard", "Staff Portal", "Reports", "Coming soon", ">Individuals<", ">Programmes<", ">Payments<"):
            self.assertNotIn(old_item, ov_jsx)

    def test_label_map_covers_all_registry_codelists(self):
        with open(os.path.join(ROOT, "ui", "src", "config", "labels.js"), encoding="utf-8") as f:
            labels_js = f.read()
        codelist_dir = os.path.abspath(os.path.join(ROOT, "..", "Refugee-Registry", "data", "codelists", "refugee"))
        if not os.path.isdir(codelist_dir):
            self.skipTest("Refugee-Registry codelists directory not present")
        for fname in (
            "legal_status.json",
            "country_of_origin.json",
            "refugee_gender.json",
            "unaccompanied_child.json",
            "refugee_record_status.json",
            "washington_group_answer.json",
        ):
            with open(os.path.join(codelist_dir, fname), encoding="utf-8") as f:
                data = json.load(f)
            for entry in data.get("values", []):
                code = entry["value_code"]
                m = re.search(rf"\b{re.escape(code)}\s*:\s*\"([^\"]+)\"", labels_js)
                self.assertIsNotNone(m, f"Missing label for {code} from {fname}")
                self.assertNotEqual(m.group(1), code, f"Label for {code} must not be raw code")

    def test_pbms_and_bridge_dashboards_titles_panels_and_semantic_palette(self):
        with open(os.path.join(ROOT, "ui", "src", "config", "dashboards.js"), encoding="utf-8") as f:
            dash_js = f.read()
        for title in ("Refugee Registered Dashboard", "Refugee Beneficiaries Dashboard", "G2P Bridge Dashboard"):
            self.assertIn(title, dash_js)
        self.assertNotIn("Refugee Payments Dashboard", dash_js)
        self.assertNotIn("Refugee Bridge Dashboard", dash_js)
        self.assertIn("Payment status", dash_js)
        self.assertIn("Uganda Refugee Bridge", dash_js)
        self.assertEqual(dash_js.count("Refugee Uganda"), 3)

        with open(os.path.join(ROOT, "ui", "src", "components", "PbmsDashboard.jsx"), encoding="utf-8") as f:
            pbms_jsx = f.read()
        with open(os.path.join(ROOT, "ui", "src", "components", "UgandaMapCard.jsx"), encoding="utf-8") as f:
            reg_map_jsx = f.read()
        self.assertIn("UgandaDistrictMapCanvas", pbms_jsx)
        self.assertIn("UgandaDistrictMapCanvas", reg_map_jsx)
        for marker in ("isolateDistrict", "onBackgroundClick", "No refugees registered", "ov-map-leg-btn", "Click the district or press Esc to show all districts"):
            self.assertIn(marker, reg_map_jsx)
        self.assertNotIn("ov-chip-clear", reg_map_jsx)
        self.assertNotIn("Beneficiary journey", pbms_jsx)
        self.assertNotIn("/api/pbms/beneficiaries/list", pbms_jsx)
        self.assertNotIn('"Sex"', dash_js)
        self.assertNotIn('"Sex"', pbms_jsx)
        for ptitle in ("Beneficiaries by district", "Status by programme", "Paid vs not yet paid", "Age & gender profile", "Why rejected or failed", "In-kind distribution"):
            self.assertIn(ptitle, pbms_jsx)

        with open(os.path.join(ROOT, "ui", "src", "components", "BridgeDashboard.jsx"), encoding="utf-8") as f:
            br_jsx = f.read()
        for removed in ("html2canvas", "Export CSV", "Screenshot", "handleBack", "Payment Funnel", "Time to pay", "/api/bridge/charts/funnel", "/api/bridge/charts/time-to-pay", "/api/bridge/charts/bank-ledger", "ov-kpi-note", 'type: "pictorialBar"', "BridgeLedgerLayersCard", "ov-seg-ctrl", "ov-mode-switch", "All clear", "need action", "ov-ik-strip", "Partner messages", "ov-attention-banner", "In-kind distribution flow", "Cash payment funnel", "SPAR mapped details", "Kits by location", 'type: "sankey"', 'type: "treemap"'):
            self.assertNotIn(removed, br_jsx)
        for marker in ("PeopleHoneycombChart", "CycleCylindersChart", "WarehouseArrowBarsChart", 'type: "line"', 'type: "pie"', 'type: "gauge"', 'type: "bar"', "infoTooltip", "Total paid (UGX)", "People on the list", "Entitled people", "Paid and confirmed by bank", "sidebarTopSlot", "railTopSlot", "bridge_dashboard_view_mode", "Cycle details", "Active SPAR links:", 'emptyText="No data"', "ov-kit-boxes", "ov-bank-cards", "#BE185D", "#0D9488", "#D97706"):
            self.assertIn(marker, br_jsx)
        for ptitle in (
            "Where people drop out",
            "Paid per day (UGX)",
            "Amount by programme and cycle",
            "Bank check",
            "Paid people by region and settlement",
            "Bank accounts found",
            "Kits by warehouse and agency",
            "Kits by warehouse",
            "Kits by agency",
            "Kits by camp or settlement",
            "Kits per cycle",
        ):
            self.assertIn(ptitle, br_jsx)
        self.assertIn("No personal data is shown. Fictional demo data.", dash_js)

        with open(os.path.join(ROOT, "ui", "src", "styles", "overview.css"), encoding="utf-8") as f:
            ov_css = f.read()
        for cls in (".ov-kpi--indigo", ".ov-kpi--sky", ".ov-side-mode-switch", ".ov-rail-mode-switch"):
            self.assertIn(cls, ov_css)
        self.assertNotIn("Envelope source", dash_js)

        with open(os.path.join(ROOT, "ui", "src", "config", "paletteTokens.js"), encoding="utf-8") as f:
            pal_js = f.read()
        self.assertIn("SEMANTIC_COLORS", pal_js)
        self.assertIn("PANEL_HUES", pal_js)
        for k in ("declared", "entitled", "reconciled", "blocked", "shipped", "reversed"):
            self.assertIn(f"{k}:", pal_js)

        # v9: chartType IDs across all 3 pages must never repeat (except shared "map")
        ct_matches = re.findall(r'chartType:\s*"([^"]+)"', dash_js)
        self.assertEqual(len(ct_matches), 19, f"Expected 19 panels across 3 dashboards, got {len(ct_matches)}")
        non_map = [c for c in ct_matches if c != "map"]
        self.assertEqual(len(non_map), len(set(non_map)), f"Duplicate chartType across dashboards: {non_map}")
        self.assertEqual(ct_matches.count("map"), 2)

        self.assertIn("People with an account: paid", br_jsx)
        self.assertIn("ledgerBalanced", br_jsx)

        with open(os.path.join(ROOT, "api", "app", "main.py"), encoding="utf-8") as f:
            main_py = f.read()
        self.assertIn("compute_cash_bridge_metrics", main_py)
        self.assertIn("build_bridge_cash_rows_sql", main_py)

        with open(os.path.join(ROOT, "docker-compose.yml"), encoding="utf-8") as f:
            dc_yml = f.read()
        self.assertIn("dashboard-bridge-ui:", dc_yml)
        self.assertIn("DASHBOARD_MODE: bridge", dc_yml)
        self.assertIn("8483", dc_yml)


if __name__ == "__main__":
    unittest.main()
