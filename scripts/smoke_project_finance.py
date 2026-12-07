"""Exercise project finance recording and workspace isolation using only fictional rows."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from smoke_account_tools import open_account_tool

from smoke_project_discussion import preview
from smoke_workflows import Handler


def record(page, kind, amount, date, description):
    page.get_by_label("Type", exact=True).select_option(kind)
    page.get_by_label("Amount", exact=True).fill(amount)
    page.get_by_label("Date", exact=True).fill(date)
    page.get_by_label("Description", exact=True).fill(description)
    page.get_by_role("button", name="Record entry", exact=True).click()
    expect(page.get_by_role("status").get_by_text("Demo entry recorded.", exact=True)).to_be_visible()


def exercise(browser, base, width):
    with browser.new_context(viewport={"width": width, "height": 850}, locale="en-US") as context:
        page = context.new_page()
        page.set_default_timeout(8000)
        route = base + "projects/proj_01?tab=finances"
        page.goto(route)
        expect(page.get_by_role("heading", name="Project finances", exact=True)).to_be_visible()
        expect(page.get_by_text("Demo only", exact=True)).to_be_visible()
        page.get_by_label("Workspace currency").select_option("PKR")
        record(page, "income", "1250.50", "2026-11-21", "Sample milestone")
        record(page, "expense", "250.25", "2026-12-01", "Sample hosting")
        totals = page.get_by_role("region", name="Project finance totals")
        expect(totals).to_contain_text("1,000.25")
        page.reload()
        expect(totals).to_contain_text("1,000.25")
        page.get_by_label("Month", exact=True).fill("2026-12")
        expect(page.get_by_text("Sample milestone", exact=True)).to_have_count(0)
        expect(page.get_by_text("Sample hosting", exact=True)).to_be_visible()
        page.get_by_role("button", name="Clear month").click()
        page.get_by_role("button", name="Void entry: Sample hosting").click()
        page.get_by_label("Void reason").fill("Duplicate sample")
        page.get_by_role("button", name="Confirm void").click()
        expect(totals).to_contain_text("1,250.50")
        page.get_by_label("Show", exact=True).select_option("voided")
        expect(page.get_by_text("Duplicate sample", exact=False)).to_be_visible()
        expect(page.get_by_text("Sample milestone", exact=True)).to_have_count(0)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), "finance overflow"
        page.goto(base + "projects/proj_02?tab=finances")
        expect(page.get_by_text("No entries for this project yet.", exact=True)).to_be_visible()
        expect(page.get_by_label("Workspace currency")).to_have_value("PKR")

        for role in ("Admin", "Manager", "Member", "Client"):
            preview(page, base, width, role)
            page.goto(route)
            expect(page.get_by_role("tab", name="Finances", exact=True)).to_have_count(int(role == "Admin"))
            expect(page.get_by_text("Sample milestone", exact=True)).to_have_count(int(role == "Admin"))
        preview(page, base, width, "Owner")
        page.goto(base + "dashboard")
        if width < 1024:
            page.get_by_role("button", name="Open workspace navigation").click()
        open_account_tool(page, "Scale demo")
        page.get_by_role("dialog").get_by_role("radio", name="300 people", exact=False).check()
        page.get_by_role("dialog").get_by_role("button", name="Open sample workspace", exact=True).click()
        expect(page).to_have_url(base + "projects")
        page.goto(base + "projects/sd300_p0?tab=finances")
        expect(page.get_by_text("No entries for this project yet.", exact=True)).to_be_visible()
        expect(page.get_by_label("Workspace currency")).to_have_value("")
        expect(page.get_by_text("Sample milestone", exact=True)).to_have_count(0)
        page.goto(route)
        expect(page.get_by_text("Sample milestone", exact=True)).to_have_count(0)
        expect(page.get_by_label("Workspace currency")).to_have_count(0)
        print(f"{width}px: finance totals, history, reload, void, role and workspace isolation PASS", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", required=True)
    parser.add_argument("--executable")
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        with sync_playwright() as p, p.chromium.launch(executable_path=args.executable) as browser:
            for width in (390, 1440):
                exercise(browser, f"http://127.0.0.1:{server.server_port}/Flow-sync/#/", width)
