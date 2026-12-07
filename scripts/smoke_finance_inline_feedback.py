"""Verify errors and recovery stay with the affected finance form."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright

from smoke_workflows import Handler


def exercise(browser, base, width):
    with browser.new_context(viewport={"width": width, "height": 720}, locale="en-US") as context:
        page = context.new_page()
        page.goto(base + "projects/proj_01?tab=finances")
        add = page.get_by_role("form", name="Record a demo entry", exact=True)
        # Allow the first half of the test to run against the baseline, whose form is unnamed.
        form_scope = page.locator("form").first
        page.get_by_label("Workspace currency", exact=True).select_option("PKR")
        page.get_by_label("Type", exact=True).select_option("income")
        amount = page.get_by_label("Amount", exact=True)
        amount.fill("1,000")
        page.get_by_label("Date", exact=True).fill("2026-12-07")
        page.get_by_label("Description", exact=True).fill("Sample milestone")
        submit = page.get_by_role("button", name="Record entry", exact=True)
        submit.click()
        error = form_scope.get_by_role("alert")
        expect(error).to_contain_text("without commas", timeout=3000)
        expect(error).to_be_focused()
        expect(error).to_be_in_viewport(ratio=1)
        expect(amount).to_have_value("1,000")
        expect(add).to_be_visible()
        amount.fill("1000")
        submit.click()
        expect(add.get_by_role("status")).to_have_text("Demo entry recorded.")
        expect(error).to_have_count(0)
        history = page.get_by_role("region", name="Entry history", exact=True)
        history.get_by_role("button", name="Void entry: Sample milestone", exact=True).click()
        void = history.get_by_role("form", name="Void entry: Sample milestone", exact=True)
        reason = void.get_by_label("Void reason", exact=True)
        reason.fill("   ")
        void.get_by_role("button", name="Confirm void", exact=True).click()
        void_error = void.get_by_role("alert")
        expect(void_error).to_contain_text("Enter a void reason")
        expect(void_error).to_be_focused()
        expect(void_error).to_be_in_viewport(ratio=1)
        reason.fill("Duplicate sample")
        void.get_by_role("button", name="Confirm void", exact=True).click()
        expect(history.get_by_role("status")).to_have_text("Entry voided and kept in history.")
        expect(history.get_by_text("Voided", exact=True)).to_be_visible()
        print(f"{width}px: entry and void errors remain visible and focused; valid retry records correctly", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", required=True)
    parser.add_argument("--executable")
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        with sync_playwright() as play, play.chromium.launch(executable_path=args.executable) as browser:
            for width in (320, 390, 1440):
                exercise(browser, f"http://127.0.0.1:{server.server_port}/Flow-sync/#/", width)
