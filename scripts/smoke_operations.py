"""Run sample-data-only Operations checks against a local Flow-sync Pages build.

Example: python scripts/smoke_operations.py --root /tmp/flow-preview --loops 2
Requires Python Playwright and Chromium. The build root must contain
Flow-sync/index.html and use the local backend. No production site or payout
is touched; each viewport/iteration has a new disposable browser context.
"""
import argparse
import csv
import io
import re
from datetime import date, timedelta
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


def open_demo(page, base, route):
    page.goto(base + route)
    expect(page.get_by_text("Demo workspace.", exact=False)).to_be_visible()


def time_to_report(page, base):
    note = "Sample operations workflow: timer to report"
    open_demo(page, base, "time-tracker")
    page.get_by_label("Description", exact=True).fill(note)
    page.get_by_role("button", name="Start", exact=True).click()
    page.get_by_role("button", name="Pause", exact=True).click()
    page.reload()
    page.get_by_role("button", name="Resume", exact=True).click()
    page.get_by_role("button", name="Stop", exact=True).click()
    expect(page.get_by_text(note, exact=True)).to_be_visible()
    open_demo(page, base, "reports")
    row = page.get_by_role("row").filter(has_text=note)
    expect(row).to_be_visible()
    expect(row).not_to_contain_text("Running")
    page.reload()
    expect(row).to_be_visible()
    with page.expect_download() as downloaded:
        page.get_by_role("button", name="Export CSV", exact=True).click()
    records = list(csv.reader(io.StringIO(downloaded.value.path().read_text())))
    assert any(note in record for record in records)


def requested_leave(page, base):
    reason = "Sample operations workflow: request and cancel"
    next_day = date.today() + timedelta(days=1)
    while next_day.weekday() >= 5:
        next_day += timedelta(days=1)
    open_demo(page, base, "leave")
    if next_day.year != date.today().year:
        page.get_by_role("combobox", name="Leave balance year").click()
        page.get_by_role("option", name=str(next_day.year), exact=True).click()
    page.get_by_role("button", name="Apply for leave", exact=True).click()
    dialog = page.get_by_role("dialog", name="Apply for leave", exact=True)
    dialog.get_by_role("combobox").click()
    page.get_by_role("option", name="Annual", exact=True).click()
    dialog.locator('input[type="date"]').nth(0).fill(str(next_day))
    dialog.locator('input[type="date"]').nth(1).fill(str(next_day))
    dialog.get_by_placeholder("Anything your approver should know (optional)").fill(reason)
    dialog.get_by_role("button", name="Submit request", exact=True).click()
    row = page.get_by_text(reason, exact=True).locator("xpath=../..")
    expect(row).to_contain_text("Pending")
    annual = page.get_by_role("heading", name="Annual", exact=True).locator("xpath=../..")
    expect(annual).to_contain_text("1 pending approval")
    page.reload()
    if next_day.year != date.today().year:
        page.get_by_role("combobox", name="Leave balance year").click()
        page.get_by_role("option", name=str(next_day.year), exact=True).click()
    expect(row).to_contain_text("Pending")
    expect(annual).to_contain_text("1 pending approval")
    row.get_by_role("button", name="Cancel request", exact=True).click()
    page.get_by_role("alertdialog", name="Cancel this leave request?").get_by_role(
        "button", name="Cancel request", exact=True
    ).click()
    expect(row).to_contain_text("Cancelled")
    expect(annual).not_to_contain_text("pending approval")
    page.reload()
    expect(row).to_contain_text("Cancelled")
    expect(row.get_by_role("button", name="Cancel request", exact=True)).to_have_count(0)


def demo_payroll(page, base):
    open_demo(page, base, "payroll")
    page.get_by_role("button", name="Set up", exact=True).first.click()
    profile = page.get_by_role("dialog", name="Set up pay profile", exact=True)
    name = (profile.get_by_role("paragraph").first.inner_text()).split(" · ")[0].strip()
    expect(profile.get_by_text("Bank details are disabled in the public demo.", exact=False)).to_be_visible()
    expect(profile.get_by_placeholder("PK36…")).to_have_count(0)
    profile.get_by_placeholder("e.g. 150000").fill("100000")
    profile.get_by_role("button", name="Save pay profile", exact=True).click()
    expect(profile).to_have_count(0)
    page.get_by_role("tab", name="Payroll Runs", exact=True).click()
    page.get_by_role("button", name="New payroll run", exact=True).click()
    draft = page.get_by_role("dialog", name="New payroll run", exact=True)
    draft.get_by_role("switch", name="Include overtime", exact=True).click()
    draft.get_by_role("button", name="Create draft run", exact=True).click()
    title = page.get_by_role("heading", name=re.compile(r"^[A-Za-z]+ \d{4}$"))
    expect(title).to_be_visible()
    period = title.inner_text()
    row = page.get_by_role("row").filter(has_text=name)
    expect(row).to_be_visible()
    page.reload()
    page.get_by_role("tab", name="Payroll Runs", exact=True).click()
    page.get_by_role("button", name=re.compile(re.escape(period))).click()
    expect(title).to_be_visible()
    expect(row).to_be_visible()
    page.get_by_role("button", name="Finalise", exact=True).click()
    finalise = page.get_by_role("alertdialog", name=f"Finalise {period}?")
    finalise.get_by_role("button", name="Finalise run", exact=True).click()
    page.get_by_role("button", name=f"View payslip for {name}", exact=True).click()
    expect(page.get_by_role("dialog", name="Payslip", exact=True)).to_contain_text(name)
    page.reload()
    page.get_by_role("tab", name="Payroll Runs", exact=True).click()
    page.get_by_role("button", name=re.compile(re.escape(period))).click()
    page.get_by_role("button", name=f"View payslip for {name}", exact=True).click()
    payslip = page.get_by_role("dialog", name="Payslip", exact=True)
    expect(payslip).to_contain_text(name)
    if page.viewport_size["width"] >= 1024:
        payslip.get_by_role("button", name="Close", exact=True).first.click()
        page.locator("button.border-dashed:has(.lucide-plus)").click()
        new_workspace = page.get_by_role("dialog", name="Create Workspace", exact=True)
        new_workspace.get_by_label("Workspace Name").fill("Sample QA workspace")
        new_workspace.get_by_role("button", name="Create Workspace", exact=True).click()
        expect(page.get_by_role("heading", name="Sample QA workspace", exact=True)).to_be_visible()
        page.get_by_role("tab", name="Payroll Runs", exact=True).click()
        expect(page.get_by_text("No payroll runs yet.", exact=False)).to_be_visible()
        expect(page.get_by_role("button", name=re.compile(re.escape(period)))).to_have_count(0)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", type=Path, required=True)
    parser.add_argument("--chromium")
    parser.add_argument("--loops", type=int, default=1)
    parser.add_argument("--widths", type=int, nargs="+", default=(390, 1440))
    args = parser.parse_args()
    if not (args.root / "Flow-sync" / "index.html").is_file():
        parser.error("--root must contain Flow-sync/index.html")
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root))
    Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{server.server_port}/Flow-sync/#/"
    try:
        with sync_playwright() as play:
            browser = play.chromium.launch(executable_path=args.chromium)
            for width in args.widths:
                for loop in range(args.loops):
                    page = browser.new_page(viewport={"width": width, "height": 850}, reduced_motion="reduce")
                    page.set_default_timeout(9000)
                    errors = []
                    page.on("pageerror", lambda error: errors.append(str(error)))
                    try:
                        for flow in (time_to_report, requested_leave, demo_payroll):
                            flow(page, base)
                            assert not errors, errors
                            assert page.evaluate("document.documentElement.scrollWidth === innerWidth")
                            print(f"{width}px loop {loop+1}: {flow.__name__} passed", flush=True)
                    finally:
                        page.close()
            browser.close()
    finally:
        server.shutdown()


if __name__ == "__main__":
    main()
