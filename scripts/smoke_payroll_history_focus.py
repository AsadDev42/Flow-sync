"""Exercise keyboard focus across payroll history and its details."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright

from smoke_payroll_run_history import Handler, open_demo, seed_history


def exercise(browser, base, width):
    with browser.new_context(viewport={"width": width, "height": 720}, color_scheme="light") as context:
        page = context.new_page()
        open_demo(page, base, "payroll")
        seed_history(page)
        page.reload()
        tab = page.get_by_role("tab", name="Payroll Runs", exact=True)
        tab.click()
        year = page.get_by_label("Payroll year")
        year.select_option("2025")
        trigger = page.get_by_role("list", name="Payroll runs", exact=True).get_by_role("button", name="January 2025")
        trigger.focus()
        page.keyboard.press("Enter")
        heading = page.get_by_role("heading", name="January 2025", exact=True)
        expect(heading).to_be_focused(timeout=3000)
        back = page.get_by_role("button", name="← All runs", exact=True)
        back.focus()
        page.keyboard.press("Enter")
        expect(trigger).to_be_focused()
        expect(trigger).to_be_in_viewport()
        expect(year).to_have_value("2025")
        print(f"{width}px: Enter opens exact run with focus; Back restores same row and filters", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", required=True)
    parser.add_argument("--executable")
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        with sync_playwright() as play, play.chromium.launch(executable_path=args.executable) as browser:
            for width in (390, 1440):
                exercise(browser, f"http://127.0.0.1:{server.server_port}/Flow-sync/#/", width)
