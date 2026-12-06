"""Check Settings navigation layout at narrow and wide widths in the Pages demo."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread
from urllib.parse import parse_qs

from playwright.sync_api import expect, sync_playwright
from smoke_workflows import Handler


def verify(browser, base, width):
    with browser.new_context(viewport={"width": width, "height": 850}, reduced_motion="reduce") as context:
        page = context.new_page()
        page.goto(base + "settings?tab=team")
        nav = page.get_by_role("tablist", name="Settings sections")
        tabs = nav.get_by_role("tab")
        expect(tabs).to_have_count(9)
        team = nav.get_by_role("tab", name="Team Directory", exact=True)
        expect(team).to_have_attribute("aria-selected", "true")
        expect(page.get_by_role("heading", name="Team directory", level=1)).to_be_visible()
        checks = nav.evaluate("""node => {
            const bounds = node.getBoundingClientRect();
            const tabs = Array.from(node.querySelectorAll('[role="tab"]'));
            const heading = document.querySelector('h1').getBoundingClientRect();
            return {
                aligned: Math.abs(bounds.left - heading.left) < 2,
                fits: bounds.left >= 0 && bounds.right <= innerWidth,
                overflow: document.documentElement.scrollWidth > innerWidth,
                clipped: tabs.some(t => t.scrollWidth > t.clientWidth || t.getBoundingClientRect().right > bounds.right),
                rows: new Set(tabs.map(t => Math.round(t.getBoundingClientRect().top))).size,
            };
        }""")
        assert checks["aligned"] and checks["fits"] and not checks["overflow"] and not checks["clipped"], checks
        if width >= 1280:
            assert checks["rows"] == 9, checks
            expect(nav).to_have_attribute("aria-orientation", "vertical")
            panel = page.get_by_role("tabpanel")
            assert panel.bounding_box()["x"] > nav.bounding_box()["x"] + nav.bounding_box()["width"], checks
        else:
            expect(nav).to_have_attribute("aria-orientation", "horizontal")

        team.focus()
        page.keyboard.press("ArrowDown" if width >= 1280 else "ArrowRight")
        permissions = nav.get_by_role("tab", name="Roles & Permissions", exact=True)
        expect(permissions).to_be_focused()
        expect(permissions).to_have_attribute("aria-selected", "true")
        assert parse_qs(page.url.rsplit("?", 1)[-1]).get("tab") == ["permissions"]
        page.reload()
        expect(permissions).to_have_attribute("aria-selected", "true")
        general = nav.get_by_role("tab", name="General", exact=True)
        general.click()
        expect(general).to_have_attribute("aria-selected", "true")
        expect(page.get_by_text("Workspace Details", exact=True)).to_be_visible()
        expect(page.get_by_role("button", name="Save Changes", exact=True)).to_be_visible()
        expect(page.get_by_role("button", name="Delete Workspace", exact=True)).to_be_visible()
        nav.get_by_role("tab", name="Integrations", exact=True).click()
        expect(page.get_by_role("heading", name="Integrations Hub", exact=True)).to_be_visible()
        page.get_by_role("button", name="Open Integrations Hub", exact=True).click()
        expect(page).to_have_url(base + "integrations")
        expect(page.get_by_role("heading", name="Integrations", exact=True, level=1)).to_be_visible()
        print(f"{width}px: {checks['rows']} aligned tab rows, no clipping, exact route/reload, keyboard and existing controls PASS")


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
