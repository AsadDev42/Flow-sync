"""Check primary page controls, dashboard links and sidebar through a Pages build."""
import argparse
import re
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright

WORKSPACE_ROUTES = (
    "dashboard", "projects", "tasks", "kanban", "channels", "messages", "files",
    "sops", "video-recording", "calendar", "reminders", "ai", "leave", "payroll",
    "time-tracker", "reports", "settings", "settings?tab=team", "integrations",
    "billing", "notifications",
)


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


def check_browser(page, base, width):
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(base + "dashboard")
    expect(page.get_by_role("heading", level=1)).to_be_visible()
    if width >= 1024:
        main = page.get_by_role("main")
        expanded_size = main.bounding_box()["width"]
        collapse = page.get_by_role("button", name="Collapse sidebar", exact=True)
        collapse.focus()
        collapse.press("Enter")
        expand = page.get_by_role("button", name="Expand sidebar", exact=True)
        expect(expand).to_be_focused()
        assert expand.get_attribute("aria-expanded") == "false"
        assert main.bounding_box()["width"] > expanded_size + 90
        areas = page.get_by_role("navigation", name="Workspace areas")
        areas.get_by_role("link", name="Projects", exact=True).click()
        expect(page).to_have_url(re.compile(r"#/projects$"))
        page.reload()
        expect(expand).to_be_visible()
        expect(areas.get_by_role("link", name="Projects", exact=True)).to_have_attribute("aria-current", "location")
        expand.click()
        expect(collapse).to_be_focused()
        page.get_by_role("button", name="Workspace guide", exact=True).click()
        expect(page.get_by_role("dialog")).to_be_visible()
        page.keyboard.press("Escape")
        assert main.bounding_box()["width"] == expanded_size
    else:
        expect(page.get_by_role("button", name="Collapse sidebar", exact=True)).to_have_count(0)
        menu = page.get_by_role("button", name="Open workspace navigation", exact=True)
        menu.click()
        nav = page.get_by_role("dialog", name="Workspace navigation")
        nav.get_by_role("navigation", name="Workspace areas").get_by_role("link", name="Projects", exact=True).click()
        nav.get_by_role("navigation", name="Workspace pages").get_by_role("link", name="Projects", exact=True).click()
        expect(nav).to_be_hidden()
        expect(page).to_have_url(re.compile(r"#/projects$"))

    page.goto(base + "dashboard")
    page.get_by_role("button", name="Customize dashboard", exact=True).click()
    page.get_by_role("menuitem", name="Customize Widgets", exact=True).click()
    expect(page.get_by_role("heading", name="Customize Dashboard")).to_be_visible()
    page.get_by_role("button", name="Reset to Default", exact=True).click()
    page.get_by_role("button", name="Done Editing", exact=True).click()
    expect(page.get_by_role("button", name="Customize dashboard", exact=True)).to_be_visible()
    page.get_by_role("button", name="Notifications", exact=True).click()
    page.get_by_role("button", name="View All Notifications", exact=True).click()
    expect(page.get_by_role("heading", name="Notifications", level=1)).to_be_visible()

    unnamed = {}
    for route in WORKSPACE_ROUTES:
        page.goto(base + route)
        page.get_by_text("Demo workspace. Changes are saved only in this browser. Use sample data only.", exact=True).wait_for()
        page.locator("main > div").last.locator(":scope > :not([role=status])").first.wait_for()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), (width, route)
        assert page.get_by_text("Oops! Page not found", exact=True).count() == 0, (width, route)
        # Inventory only. Do not fire destructive buttons on a generic route walk.
        unnamed_count = page.get_by_role("main").get_by_role("button", name="", exact=True).count()
        if unnamed_count:
            unnamed[route] = unnamed_count
    assert not errors, errors
    print(f"{width}px: navigation/collapse, dashboard customization, notification entry, {len(WORKSPACE_ROUTES)} routes; unnamed controls: {unnamed}", flush=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", required=True)
    parser.add_argument("--chromium")
    parser.add_argument("--widths", type=int, nargs="+", default=[390, 768, 1440])
    args = parser.parse_args()
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root))
    Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{server.server_port}/Flow-sync/#/"
    with sync_playwright() as play:
        browser = play.chromium.launch(executable_path=args.chromium)
        for width in args.widths:
            page = browser.new_page(viewport={"width": width, "height": 850}, reduced_motion="reduce")
            try:
                check_browser(page, base, width)
            finally:
                page.close()
        browser.close()
    server.shutdown()


if __name__ == "__main__":
    main()
