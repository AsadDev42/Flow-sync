"""Check Settings navigation layout at narrow and wide widths in the Pages demo."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread
from urllib.parse import parse_qs

from playwright.sync_api import expect, sync_playwright
from smoke_workflows import Handler
from settings_nav_test import assert_settings_current, close_settings_nav_on_mobile, settings_nav, visit_settings_section


def verify(browser, base, width):
    with browser.new_context(viewport={"width": width, "height": 850}, reduced_motion="reduce") as context:
        page = context.new_page()
        page.goto(base + "settings?tab=team")
        nav = settings_nav(page)
        expect(nav.get_by_role("link")).to_have_count(9)
        expect(nav.get_by_role("link", name="Team Directory", exact=True)).to_have_attribute("aria-current", "page")
        expect(page.locator("main").get_by_role("tablist", name="Settings sections")).to_have_count(0)
        expect(page.locator("main").get_by_role("link", name="Roles & Permissions", exact=True)).to_have_count(0)
        close_settings_nav_on_mobile(page)
        expect(page.get_by_role("heading", name="Team directory", level=1)).to_be_visible()
        visit_settings_section(page, "Roles & Permissions", keyboard=True)
        assert parse_qs(page.url.rsplit("?", 1)[-1]).get("tab") == ["permissions"]
        expect(page.locator('[data-settings-panel="permissions"]')).to_be_visible()
        page.reload()
        assert_settings_current(page, "Roles & Permissions")
        if width >= 1024:
            page.get_by_role("button", name="Collapse workspace menu", exact=True).click()
            page.get_by_role("navigation", name="Workspace areas").get_by_role("link", name="Settings", exact=True).click()
            expect(nav.get_by_role("link", name="General", exact=True)).to_be_visible()
        visit_settings_section(page, "General")
        expect(page.get_by_text("Workspace Details", exact=True)).to_be_visible()
        expect(page.get_by_role("button", name="Save Changes", exact=True)).to_be_visible()
        expect(page.get_by_role("button", name="Delete Workspace", exact=True)).to_be_visible()
        visit_settings_section(page, "Integrations")
        expect(page).to_have_url(base + "integrations")
        expect(page.get_by_role("heading", name="Integrations", exact=True, level=1)).to_be_visible()
        assert_settings_current(page, "Integrations")
        page.goto(base + "settings?tab=integrations")
        expect(page).to_have_url(base + "integrations")
        assert_settings_current(page, "Integrations")
        expect(page.get_by_role("link", name="SOPs & knowledge")).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
        print(f"{width}px: one Settings menu, keyboard, active link/reload and regular controls PASS")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", required=True)
    parser.add_argument("--chromium")
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{server.server_port}/Flow-sync/#/"
        with sync_playwright() as playwright, playwright.chromium.launch(executable_path=args.chromium) as browser:
            for width in (320, 390, 1024, 1440):
                verify(browser, base, width)
        server.shutdown()
