import os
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


if __name__ == "__main__":
    unittest.main()
