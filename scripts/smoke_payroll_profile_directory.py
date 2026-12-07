"""Drive the Payroll profiles directory using a 300-person fictional workspace."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from smoke_account_tools import open_account_tool
from smoke_workflows import Handler


def exercise(browser, base, width):
    with browser.new_context(viewport={"width": width, "height": 850}, reduced_motion="reduce") as context:
        page = context.new_page()
        page.set_default_timeout(25000)
        page.goto(base + "dashboard")
        if width < 1024:
            page.get_by_role("button", name="Open workspace navigation").click()
        open_account_tool(page, "Scale demo")
        dialog = page.get_by_role("dialog", name="Explore a scale demo")
        dialog.get_by_text("300 people", exact=False).click()
        dialog.get_by_role("button", name="Open sample workspace", exact=True).click()
        expect(page.get_by_role("heading", name="Atlas Launch", exact=True).first).to_be_visible()
        page.goto(base + "payroll")
        expect(page.get_by_role("tab", name="Pay Profiles", exact=True)).to_be_visible()
        profile_buttons = page.get_by_role("button", name="Set up", exact=True)
        expect(profile_buttons.first).to_be_visible()
        search = page.get_by_role("textbox", name="Find an employee")
        expect(profile_buttons).to_have_count(25)
        expect(page.get_by_text("Showing 1–25 of 301 employees")).to_be_visible()
        page.get_by_role("button", name="Next profile page").click()
        expect(page.get_by_text("Showing 26–50 of 301 employees")).to_be_visible()
        page.get_by_role("button", name="Previous profile page").click()
        expect(page.get_by_text("Showing 1–25 of 301 employees")).to_be_visible()
        search.fill("sample-299@scale-demo.invalid")
        expect(profile_buttons).to_have_count(1)
        expect(page.get_by_text("Showing 1–1 of 1 employee")).to_be_visible()
        profile_buttons.click()
        profile = page.get_by_role("dialog", name="Set up pay profile")
        expect(profile).to_contain_text("sample-299@scale-demo.invalid")
        profile.get_by_placeholder("e.g. 150000").fill("99999")
        profile.get_by_role("button", name="Save pay profile").click()
        expect(profile).not_to_be_visible()
        expect(page.get_by_role("button", name="Edit", exact=True)).to_have_count(1)
        expect(search).to_have_value("sample-299@scale-demo.invalid")
        search.fill("nonexistent profile exact test")
        expect(page.get_by_text("No employees match your search.")).to_be_visible()
        page.get_by_role("button", name="Clear employee search").click()
        expect(profile_buttons).to_have_count(25)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        print(f"{width}px: 301 fictional profiles, 25 per page, search off-page employee, save, empty and reset PASS", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", required=True)
    parser.add_argument("--chromium")
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{server.server_port}/Flow-sync/#/"
        with sync_playwright() as p, p.chromium.launch(executable_path=args.chromium) as browser:
            for width in (390, 1440):
                exercise(browser, base, width)
        server.shutdown()
