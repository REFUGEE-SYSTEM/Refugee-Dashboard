"""Live service and browser smoke checks for the disposable dashboard compose stack."""
import os
import urllib.request
from playwright.sync_api import sync_playwright

API = os.getenv("DASHBOARD_E2E_API", "http://127.0.0.1:8480")
DASHBOARD_URLS = {
    "registry": os.getenv("REGISTRY_E2E_URL", "http://127.0.0.1:8481"),
    "pbms": os.getenv("PBMS_E2E_URL", "http://127.0.0.1:8482"),
    "bridge": os.getenv("BRIDGE_E2E_URL", "http://127.0.0.1:8483"),
}


def get(url):
    with urllib.request.urlopen(url, timeout=15) as response:
        return response.status, response.read()


def main():
    status, payload = get(API + "/ping")
    assert status == 200 and b'"status":"ok"' in payload.replace(b" ", b""), payload
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        try:
            for name, url in DASHBOARD_URLS.items():
                status, _ = get(url + "/healthz")
                assert status == 200, f"{name} UI health failed"
                page = browser.new_page()
                errors = []
                page.on("pageerror", lambda error: errors.append(str(error)))
                response = page.goto(url, wait_until="networkidle", timeout=30000)
                assert response and response.status == 200, f"{name} UI did not return HTTP 200"
                page.locator("#root").wait_for(state="attached", timeout=15000)
                assert not errors, f"{name} browser runtime errors: {errors}"
                page.close()
                print(f"PASS: {name} dashboard container health and browser bootstrap")
        finally:
            browser.close()
    print("PASS: dashboard API liveness endpoint")


if __name__ == "__main__":
    main()
