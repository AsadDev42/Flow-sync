"""Verify the monochrome sidebar retains navigation and clear focus."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from smoke_workflows import Handler


def verify(browser, base, width, dark=False):
    with browser.new_context(viewport={"width": width, "height": 850}, reduced_motion="reduce") as context:
        page = context.new_page()
        page.goto(base + "dashboard")
        if dark:
            page.get_by_role("button", name="Switch to dark theme", exact=True).click()
            expect(page.locator("html")).to_have_class("dark")
        mobile = width < 1024
        if mobile:
            page.get_by_role("button", name="Open workspace navigation", exact=True).click()
            sidebar = page.get_by_role("dialog", name="Workspace navigation")
        else:
            sidebar = page.locator("#desktop-workspace-sidebar")
        if dark:
            expect(page.get_by_role("main")).to_have_css("background-color", "rgb(25, 25, 25)")
            palette = sidebar.locator("[aria-current=page]").evaluate("el => getComputedStyle(el).boxShadow")
            assert "rgb(166, 154, 255)" in palette, palette
        rail = sidebar.get_by_role("navigation", name="Workspace areas")
        pages = sidebar.get_by_role("navigation", name="Workspace pages")
        home = rail.get_by_role("link", name="Home", exact=True)
        organize = rail.get_by_role("link", name="Organize", exact=True)
        expect(home).to_have_attribute("aria-current", "location")
        styles = home.locator(".workspace-shell-icon").evaluate(
            r'''el => {
                const s = getComputedStyle(el);
                const shades = [s.color, s.borderColor, ...(s.backgroundImage.match(/rgba?\([^)]+\)/g) || [])];
                return {shades, shadow: s.boxShadow, gradient: s.backgroundImage};
            }'''
        )
        assert styles["shadow"] == "none" and "linear-gradient" in styles["gradient"], styles
        assert len(styles["shades"]) >= 4, styles
        for tone in styles["shades"]:
            rgb = tone[tone.index("(") + 1:tone.index(")")].split(",")[:3]
            assert len(set(v.strip() for v in rgb)) == 1, tone
        expect(organize.locator(".workspace-shell-icon")).to_have_css("background-color", "rgba(0, 0, 0, 0)")
        expect(rail).to_have_css("backdrop-filter", "blur(16px)")
        panel = sidebar.locator(".workspace-shell-panel")
        expect(panel).to_have_css("backdrop-filter", "blur(18px)")
        if not mobile:
            toolbar = sidebar.locator(".workspace-shell-toolbar").bounding_box()
            header = page.locator(".workspace-content-toolbar").bounding_box()
            assert abs(toolbar["y"] + toolbar["height"] - header["y"] - header["height"]) < 1
            assert abs(panel.bounding_box()["width"] - max(220, min(width * .21, 252))) < 1
        assert rail.get_by_role("link", name="Chat", exact=True).locator(".workspace-shell-icon").evaluate(
            "el => el.scrollWidth <= el.clientWidth"
        )
        page.keyboard.press("Tab")
        home.focus()
        expect(home).to_have_css("outline-style", "solid")
        for label, route in (("Alerts", "notifications"), ("Overview", "dashboard"), ("Project hub", "projects")):
            link = pages.get_by_role("link", name=label, exact=True)
            expect(link).to_have_attribute("href", "#/" + route)
            expect(link).to_be_visible()
        pages.get_by_role("link", name="Alerts", exact=True).click()
        expect(page).to_have_url(base + "notifications")
        expect(page.get_by_role("heading", level=1, name="Notifications")).to_be_visible()
        if mobile:
            expect(sidebar).to_be_hidden()
        print(f"{width}px {'dark' if dark else 'light'}: neutral glass, keyboard focus and Home routes PASS")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", required=True)
    parser.add_argument("--chromium")
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{server.server_port}/Flow-sync/#/"
        with sync_playwright() as p, p.chromium.launch(executable_path=args.chromium) as browser:
            for width, dark in ((1440, False), (1440, True), (1024, False), (390, False)):
                verify(browser, base, width, dark)
