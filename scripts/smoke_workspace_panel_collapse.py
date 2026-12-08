"""Verify the desktop workspace menu can collapse without hiding the icon rail."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from smoke_workflows import Handler


def exercise(browser, base):
    for width in (1100, 1440):
        with browser.new_context(viewport={"width": width, "height": 680}, reduced_motion="reduce") as context:
            page = context.new_page()
            page.goto(base + "dashboard")
            desktop = page.locator("#desktop-workspace-sidebar")
            panel = desktop.locator("#desktop-workspace-panel")
            areas = desktop.get_by_role("navigation", name="Workspace areas")
            collapse = desktop.get_by_role("button", name="Collapse workspace menu")
            expand = desktop.get_by_role("button", name="Expand workspace menu")
            assistant = panel.get_by_role("link", name="AI Assistant")
            expect(collapse).to_be_in_viewport(ratio=1)
            expect(collapse).to_have_attribute("aria-expanded", "true")
            panel_box, toggle_box, assistant_box = (element.bounding_box() for element in (panel, collapse, assistant))
            assert panel_box["x"] + panel_box["width"] - toggle_box["x"] - toggle_box["width"] <= 14
            assert 0 < assistant_box["y"] - toggle_box["y"] - toggle_box["height"] <= 24
            chat = areas.get_by_role("link", name="Chat", exact=True)
            home = areas.get_by_role("link", name="Home", exact=True)
            chat.press("Enter")
            expect(page).to_have_url(base + "channels")
            expect(chat).to_have_attribute("aria-current", "location")
            expect(panel).to_have_count(0)
            expect(collapse).to_have_count(0)
            home.press("Enter")
            expect(page).to_have_url(base + "dashboard")
            expect(collapse).to_be_visible()
            before = page.get_by_role("main").bounding_box()["width"]

            collapse.press("Enter")
            expect(expand).to_be_focused()
            expect(expand).to_have_attribute("aria-expanded", "false")
            expect(expand).to_have_attribute("aria-controls", "desktop-workspace-panel")
            expect(panel).to_be_hidden()
            expect(page).to_have_url(base + "dashboard")
            page.wait_for_function(
                '(before) => document.querySelector("main").getBoundingClientRect().width - before > 200',
                arg=before,
            )
            expect(areas.get_by_role("link", name="Settings", exact=True)).to_be_in_viewport(ratio=1)
            expect(areas.get_by_role("link", name="Home", exact=True)).to_have_attribute("aria-current", "location")

            switcher = desktop.get_by_role("button", name="Switch workspace: FlowSync Workspace")
            switcher.press("Enter")
            expect(desktop.get_by_role("button", name="Add workspace")).to_be_visible()
            switcher.press("Escape")
            expect(switcher).to_have_attribute("aria-expanded", "false")

            page.reload()
            expect(expand).to_be_visible()
            expect(panel).to_be_hidden()
            chat.click()
            expect(page).to_have_url(base + "channels")
            expect(expand).to_have_count(0)
            home.click()
            expect(page).to_have_url(base + "dashboard")
            expect(expand).to_be_visible()
            areas.get_by_role("link", name="Organize", exact=True).click()
            expect(page).to_have_url(base + "calendar")
            expect(panel).to_be_hidden()

            page.set_viewport_size({"width": 390, "height": 750})
            page.get_by_role("button", name="Open workspace navigation").click()
            mobile = page.get_by_role("dialog", name="Workspace navigation")
            expect(mobile.get_by_role("link", name="Calendar", exact=True)).to_be_visible()
            expect(mobile.get_by_role("button", name="Collapse workspace menu")).to_have_count(0)
            page.keyboard.press("Escape")
            expect(mobile).to_be_hidden()

            page.set_viewport_size({"width": width, "height": 680})
            expand.press("Space")
            expect(collapse).to_be_focused()
            expect(panel.get_by_role("link", name="Calendar", exact=True)).to_have_attribute("aria-current", "page")
            page.reload()
            expect(collapse).to_be_visible()
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            print(f"{width}px: pictured placement, Enter/Space, preserved route, focus and width, switcher, reload and mobile drawer PASS", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", required=True)
    parser.add_argument("--chromium")
    args = parser.parse_args()
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root))
    Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as play:
            with play.chromium.launch(executable_path=args.chromium) as browser:
                exercise(browser, f"http://127.0.0.1:{server.server_port}/Flow-sync/#/")
    finally:
        server.shutdown()
        server.server_close()
