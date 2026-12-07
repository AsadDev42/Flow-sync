"""Verify role-scoped operations views in a disposable Pages demo."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from smoke_account_tools import open_account_tool

from smoke_operations import Handler, open_demo


def set_demo_role(page, base, role):
    open_demo(page, base, "dashboard")
    if page.viewport_size["width"] < 1024:
        page.get_by_role("button", name="Open workspace navigation").click()
    open_account_tool(page, "Workspace guide")
    choice = page.get_by_label("Preview a demo role")
    choice.select_option(role)
    if page.viewport_size["width"] >= 1024:
        choice.locator("xpath=ancestor::*[@role='dialog']").get_by_role("button", name="Close", exact=True).click()
    else:
        expect(page.get_by_role("dialog", name="Workspace navigation", exact=True)).to_be_hidden()


def check_role(page, base, role):
    # An admin sets up the leave policy before previewing employees.
    open_demo(page, base, "leave")
    expect(page.get_by_role("button", name="Apply for leave", exact=True)).to_be_enabled()
    # Team report generation correctly requires at least one activity.
    open_demo(page, base, "time-tracker")
    page.get_by_label("Description", exact=True).fill("Sample role-scoped report entry")
    page.get_by_role("button", name="Start", exact=True).click()
    page.get_by_role("button", name="Stop", exact=True).click()
    set_demo_role(page, base, role)
    team_report = role in ("Manager", "Admin")
    open_demo(page, base, "reports")
    expect(page.get_by_role("heading", name="Reports", exact=True)).to_be_visible()
    expect(page.get_by_role("button", name="Team Reports", exact=True)).to_have_count(int(team_report))
    page.get_by_role("button", name="Attendance", exact=True).click()
    expect(page.get_by_role("heading", name="Team Members", exact=True)).to_have_count(int(team_report))
    if team_report:
        page.get_by_role("button", name="Team Reports", exact=True).click()
        page.get_by_role("button", name="Generate Report", exact=True).click()
        expect(page.get_by_role("textbox", name="Find member in report")).to_be_visible()
    else:
        expect(page.get_by_role("heading", name="Attendance —", exact=False)).to_be_visible()
    open_demo(page, base, "leave")
    expect(page.get_by_role("tab", name="My Leave", exact=True)).to_be_visible()
    expect(page.get_by_role("tab", name="Policies", exact=True)).to_have_count(int(role == "Admin"))
    open_demo(page, base, "payroll")
    expect(page.get_by_role("heading", name="Payroll", exact=True)).to_be_visible()
    expect(page.get_by_role("tab", name="Payroll Runs", exact=True)).to_have_count(int(role == "Admin"))
    if role != "Admin":
        expect(page.get_by_text("Your payslips", exact=False).first).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth === innerWidth")
    print(f'{page.viewport_size["width"]}px {role}: Reports/Attendance, Leave, Payroll visibility passed', flush=True)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--root", required=True, type=Path)
    p.add_argument("--chromium")
    p.add_argument("--widths", type=int, nargs="+", default=(390, 1440))
    args = p.parse_args()
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root))
    Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{server.server_port}/Flow-sync/#/"
    try:
        with sync_playwright() as play:
            with play.chromium.launch(executable_path=args.chromium) as browser:
                for width in args.widths:
                    for role in ("Member", "Manager", "Admin"):
                        page = browser.new_page(viewport={"width": width, "height": 850}, reduced_motion="reduce")
                        page.set_default_timeout(10000)
                        try:
                            check_role(page, base, role)
                        finally:
                            page.close()
    finally:
        server.shutdown()


if __name__ == "__main__":
    main()
