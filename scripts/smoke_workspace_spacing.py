"""Check shared workspace spacing and control separation across breakpoints."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright

from smoke_workflows import Handler


def bounds(locator):
    box = locator.bounding_box()
    assert box, locator
    return box


def right(box):
    return box["x"] + box["width"]


def bottom(box):
    return box["y"] + box["height"]


def exercise(browser, base, widths=(320, 768, 1024, 1440)):
    for width in widths:
        with browser.new_context(viewport={"width": width, "height": 820}, reduced_motion="reduce") as context:
            page = context.new_page()
            page.goto(base + "time-tracker")
            nav_trigger = page.get_by_role("button", name="Open workspace navigation", exact=True)
            search = page.get_by_role("button", name="Search workspace", exact=True)
            toolbar = page.locator(".workspace-content-toolbar")
            account = page.get_by_role("button", name="Account menu", exact=True)
            assert right(bounds(account)) <= right(bounds(toolbar))
            def inset(selector):
                return page.locator(selector).evaluate("el => getComputedStyle(el).paddingInlineStart")
            assert inset(".workspace-demo-notice") == inset(".workspace-main-scroll")
            if width < 1024:
                assert right(bounds(nav_trigger)) + 4 <= bounds(search)["x"]
            else:
                switcher_bar = page.locator(".workspace-shell-toolbar")
                assert abs(bottom(bounds(switcher_bar)) - bottom(bounds(toolbar))) < 1
            for route, area in (("time-tracker", "Time"), ("dashboard", "Home"),
                                ("calendar", "Organize"), ("integrations", "Settings"), ("settings", "Settings")):
                page.goto(base + route)
                if width < 1024:
                    nav_trigger.click()
                    sidebar = page.get_by_role("dialog", name="Workspace navigation", exact=True)
                    switcher = sidebar.get_by_role("button", name="Switch workspace", exact=False)
                    close = sidebar.get_by_role("button", name="Close", exact=True)
                    assert (bounds(close)["height"] >= 40 and right(bounds(switcher)) < bounds(close)["x"])
                else:
                    sidebar = page.locator("#desktop-workspace-sidebar")
                panel = sidebar.locator(".workspace-shell-panel")
                rail = sidebar.get_by_role("navigation", name="Workspace areas")
                heading = panel.get_by_role("heading", name=area, exact=True)
                create = panel.get_by_role("button", name="Create in workspace", exact=True)
                rows = panel.locator(".workspace-shell-panel-rows > .workspace-shell-row")
                expect(heading).to_be_visible()
                assert abs(bounds(panel)["y"] - bounds(rail)["y"]) < 1
                assert abs(bottom(bounds(panel)) - bottom(bounds(rail))) < 1
                assert bounds(panel)["x"] - right(bounds(rail)) >= 4
                assert bounds(create)["x"] - right(bounds(heading)) >= 8
                first_row = bounds(rows.first)
                row_icon = bounds(rows.first.locator("svg"))
                assert abs(bounds(heading)["x"] - row_icon["x"]) < 1
                assert abs(right(bounds(create)) - right(first_row)) < 1
                assert first_row["height"] >= (44 if width < 1024 else 36)
                assert first_row["y"] - bottom(bounds(create)) >= 8
                if rows.count() > 1:
                    assert abs(bounds(rows.nth(1))["y"] - bottom(first_row) - 4) < 1
                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
                if width < 1024:
                    close.click()
                    expect(sidebar).to_be_hidden()
            print(f"{width}px: shared spacing, control separation and five section menus verified", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", required=True)
    parser.add_argument("--chromium")
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{server.server_port}/Flow-sync/#/"
        with sync_playwright() as play, play.chromium.launch(executable_path=args.chromium) as browser:
            exercise(browser, base, widths=(320, 390, 768, 1023, 1024, 1180, 1440))
        server.shutdown()
