import os
import unittest


ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))


class TestUiHeaderLogo(unittest.TestCase):
    def test_uganda_flag_asset_exists_and_under_60kb(self):
        asset = os.path.join(ROOT, "ui", "public", "uganda-flag-ribbon.png")
        self.assertTrue(os.path.isfile(asset), "uganda-flag-ribbon.png missing")
        size = os.path.getsize(asset)
        self.assertGreater(size, 1000)
        self.assertLess(size, 60 * 1024)

    def test_app_jsx_renders_flag_img_and_no_text_badge(self):
        app_jsx = open(os.path.join(ROOT, "ui", "src", "App.jsx"), encoding="utf-8").read()
        self.assertIn('src="/uganda-flag-ribbon.png"', app_jsx)
        self.assertIn('alt="Uganda flag"', app_jsx)
        self.assertIn('className="brand-logo"', app_jsx)
        self.assertNotIn("brand-badge", app_jsx)
        self.assertNotIn('"REGISTRY"', app_jsx)
        self.assertNotIn('"PBMS"', app_jsx)

    def test_styles_css_defines_responsive_brand_logo(self):
        css = open(os.path.join(ROOT, "ui", "src", "styles.css"), encoding="utf-8").read()
        self.assertIn(".brand-logo", css)
        self.assertIn("max-height: 28px", css)
        self.assertNotIn(".brand-badge", css)


if __name__ == "__main__":
    unittest.main()
