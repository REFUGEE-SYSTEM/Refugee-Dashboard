import json
import os
import re
import unittest
from PIL import Image


ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))


class TestUiHeaderLogo(unittest.TestCase):
    def test_uganda_flag_asset_exists_transparent_and_under_25kb(self):
        old_asset = os.path.join(ROOT, "ui", "public", "uganda-flag-ribbon.png")
        self.assertFalse(os.path.exists(old_asset), "old uganda-flag-ribbon.png should be removed")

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
        self.assertIn("HEADER_LOGO", app_jsx)
        self.assertIn('src="/uganda-flag.png"', app_jsx)
        self.assertIn('alt="Uganda flag"', app_jsx)
        self.assertIn('className="header-flag"', app_jsx)
        self.assertIn('className="topbar-title"', app_jsx)
        self.assertNotIn("brand-logo", app_jsx)
        self.assertNotIn("brand-badge", app_jsx)
        self.assertNotIn("uganda-flag-ribbon.png", app_jsx)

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
        banner = os.path.join(ROOT, "ui", "public", "uganda-flag-banner.png")
        self.assertTrue(os.path.isfile(banner), "uganda-flag-banner.png missing")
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

    def test_overview_palette_variables_and_wcag_contrast(self):
        palette_path = os.path.join(ROOT, "ui", "src", "styles", "palette.css")
        with open(palette_path, encoding="utf-8") as f:
            css = f.read()
        vars_map = dict(re.findall(r"(--[a-z0-9-]+)\s*:\s*(#[0-9a-fA-F]{6})", css))
        for required in (
            "--blue-900", "--blue-800", "--blue-700", "--blue-600",
            "--bg-page", "--bg-card", "--text-primary", "--text-muted",
            "--kpi-blue-bg", "--kpi-blue-ink",
            "--kpi-green-bg", "--kpi-green-ink",
            "--kpi-purple-bg", "--kpi-purple-ink",
            "--kpi-orange-bg", "--kpi-orange-ink",
            "--kpi-red-bg", "--kpi-red-ink",
            "--kpi-cyan-bg", "--kpi-cyan-ink",
        ):
            self.assertIn(required, vars_map)

        def rel_lum(hex_c):
            rgb = [int(hex_c[i:i + 2], 16) / 255.0 for i in (1, 3, 5)]
            lin = [c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4 for c in rgb]
            return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]

        def ratio(c1, c2):
            l1, l2 = sorted([rel_lum(c1), rel_lum(c2)], reverse=True)
            return (l1 + 0.05) / (l2 + 0.05)

        self.assertGreaterEqual(ratio("#ffffff", vars_map["--blue-900"]), 4.5)
        self.assertGreaterEqual(ratio("#ffffff", vars_map["--blue-800"]), 4.5)
        self.assertGreaterEqual(ratio("#ffffff", vars_map["--blue-700"]), 4.5)
        self.assertGreaterEqual(ratio(vars_map["--text-primary"], vars_map["--bg-card"]), 4.5)
        self.assertGreaterEqual(ratio(vars_map["--text-muted"], vars_map["--bg-card"]), 4.5)
        for tone in ("blue", "green", "purple", "orange", "red", "cyan"):
            self.assertGreaterEqual(
                ratio(vars_map[f"--kpi-{tone}-ink"], vars_map[f"--kpi-{tone}-bg"]),
                4.5,
                f"KPI {tone} ink contrast < 4.5:1",
            )


if __name__ == "__main__":
    unittest.main()
