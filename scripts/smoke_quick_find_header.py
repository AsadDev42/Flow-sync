"""Check the real centered Quick Find trigger on phone and desktop demo headers."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from smoke_workflows import Handler


def measure(trigger):
    return trigger.evaluate("""button => {
      const header = button.closest('header');
      const search = button.getBoundingClientRect();
      const top = header.getBoundingClientRect();
      const account = header.querySelector('[aria-label="Account menu"]').getBoundingClientRect();
      const ai = header.querySelector('[aria-label="Ask AI"]').getBoundingClientRect();
      const nav = document.querySelector('[aria-label="Open workspace navigation"]').getBoundingClientRect();
      return {
        button: button.tagName, searchWidth: search.width, separation: ai.left - search.right,
        centerOffset: Math.abs((search.left + search.right) / 2 - (top.left + top.right) / 2),
        left: search.left, navRight: nav.right, right: account.right, viewport: innerWidth,
        headerWidth: header.clientWidth, headerContent: header.scrollWidth,
      };
    }""")


def check(page, base, width):
    page.goto(base + "dashboard")
    trigger = page.get_by_role("button", name="Quick find", exact=True)
    account = page.get_by_role("button", name="Account menu", exact=True)
    expect(trigger).to_be_visible()
    expect(account).to_be_visible()
    expect(page.get_by_role("button", name="Notifications", exact=True)).to_be_visible()

    def assert_measurement(which):
        bounds = measure(trigger)
        assert bounds["button"] == "BUTTON" and bounds["separation"] >= 2, bounds
        assert bounds["right"] <= bounds["viewport"] and bounds["headerContent"] <= bounds["headerWidth"] + 1, bounds
        if width >= 1024:
            expect(trigger.get_by_text("Search workspace", exact=True)).to_be_visible()
            assert bounds["centerOffset"] <= 3, bounds
            assert bounds["searchWidth"] >= (320 if width >= 1280 else 200), bounds
            assert bounds["searchWidth"] <= 440, bounds
        else:
            expect(trigger.get_by_text("Search workspace", exact=True)).not_to_be_visible()
            assert bounds["searchWidth"] >= 40 and bounds["left"] >= bounds["navRight"], bounds
        print(f'{width}px {which}: trigger {bounds["searchWidth"]:.0f}px, header center offset {bounds["centerOffset"]:.1f}px', flush=True)

    assert_measurement("initial")
    if width >= 1024:
        page.get_by_role("button", name="Collapse sidebar", exact=True).click()
        expect(page.get_by_role("button", name="Expand sidebar", exact=True)).to_be_visible()
        assert_measurement("collapsed")
    trigger.focus()
    trigger.press("Space")
    dialog = page.get_by_role("dialog", name="Quick find")
    field = dialog.get_by_role("searchbox", name="Search by name")
    expect(field).to_be_focused()
    field.fill("Infrastructure Hardening")
    result = dialog.get_by_role("link", name="Infrastructure Hardening Project", exact=True)
    expect(result).to_be_visible()
    field.press("Tab")
    expect(result).to_be_focused()
    result.press("Enter")
    expect(page.get_by_role("dialog", name="Infrastructure Hardening", exact=False)).to_be_visible()
    assert "#/projects?project=" in page.url
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", required=True)
    parser.add_argument("--chromium")
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{server.server_port}/Flow-sync/#/"
        with sync_playwright() as play, play.chromium.launch(executable_path=args.chromium) as browser:
            for width in (320, 390, 1024, 1280, 1440):
                with browser.new_context(viewport={"width": width, "height": 850}, reduced_motion="reduce") as ctx:
                    check(ctx.new_page(), base, width)
        server.shutdown()


if __name__ == "__main__":
    main()
