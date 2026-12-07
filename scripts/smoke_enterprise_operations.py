"""Operations acceptance for real demo billing/date validation/timesheet corrections."""
import argparse
import csv
from datetime import datetime, timezone
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright

from smoke_operations import Handler, open_demo


def check_billing(page, base):
    open_demo(page, base, "billing")
    expect(page.get_by_text("No card is charged.", exact=False)).to_be_visible()
    current = page.get_by_role("heading", name="Growth plan", exact=True)
    expect(current).to_be_visible()
    cycle = page.get_by_role("switch", name="Annual billing", exact=True)
    expect(cycle).not_to_be_checked()
    cycle.click()
    button = page.get_by_role("button", name="Switch to annual billing", exact=True)
    button.click()
    dialog = page.get_by_role("dialog", name="Change billing cycle", exact=True)
    expect(dialog.get_by_text("monthly", exact=True)).to_be_visible()
    expect(dialog.get_by_text("No payment will be taken.", exact=False)).to_be_visible()
    dialog.get_by_role("button", name="Cancel", exact=True).click()
    expect(dialog).not_to_be_visible()
    button.click()
    dialog.get_by_role("button", name="Change billing cycle (demo)", exact=True).click()
    expect(dialog).not_to_be_visible()
    expect(current).to_be_visible()
    page.reload()
    expect(cycle).to_be_checked()
    expect(current).to_be_visible()
    assert page.evaluate("""() => {
        const db = JSON.parse(localStorage.getItem("flowsync_local_db_v1"));
        const invoice = db.billing_invoices.at(-1);
        return invoice?.billing_cycle === "annual" && invoice.provider === "demo" && invoice.status === "demo_not_charged";
    }""")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")


def check_timesheet(page, base):
    open_demo(page, base, "time-tracker")
    page.evaluate("""() => {
      const key = "flowsync_local_db_v1";
      const db = JSON.parse(localStorage.getItem(key));
      for (const [id, day] of [["prior-week-audit", "2026-12-07"], ["current-week-audit", "2026-12-16"]]) {
        db.time_entries.push({id, description:id, workspace_id:"ws_flowsync_main", user_id:"usr_asad_01",
          start_time:day+"T09:00:00Z", end_time:day+"T10:00:00Z",
          completed:true, duration_seconds:3600, entry_type:"manual", created_at:day+"T10:00:00Z"});
      }
      localStorage.setItem(key, JSON.stringify(db));
    }""")
    page.goto(base + "timesheets?week=2026-12-07")
    expect(page.get_by_label("Week starting Monday")).to_have_value("2026-12-07")
    page.get_by_role("link", name="Edit time on 2026-12-07: prior-week-audit", exact=True).click()
    expect(page.get_by_label("Entry date", exact=True)).to_have_value("2026-12-07")
    heading = page.get_by_role("heading", name="Past entries", exact=True)
    expect(heading).to_be_focused()
    page.get_by_role("button", name="Edit entry", exact=True).click()
    dialog = page.get_by_role("dialog", name="Edit time entry", exact=True)
    dialog.get_by_label("Description", exact=True).fill("Prior week corrected")
    dialog.get_by_role("button", name="Save changes", exact=True).click()
    expect(dialog).not_to_be_visible()
    page.get_by_role("link", name="Back to selected week", exact=True).click()
    expect(page.get_by_text("Prior week corrected", exact=False)).to_be_visible()
    expect(page.get_by_label("Week starting Monday")).to_have_value("2026-12-07")
    page.reload()
    expect(page.get_by_text("Prior week corrected", exact=False)).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")


def check_range(page, base):
    open_demo(page, base, "reports")
    picker = page.get_by_role("combobox", name="Report date range", exact=True)
    picker.click()
    page.get_by_role("option", name="Custom", exact=True).click()
    start, end = page.get_by_label("Report start date"), page.get_by_label("Report end date")
    start.fill("2026-12-17")
    expect(page.get_by_role("alert")).to_have_text("End date must be on or after the start date.")
    expect(page.get_by_role("button", name="Export CSV", exact=True)).to_have_count(0)
    page.get_by_role("button", name="Team Reports", exact=True).click()
    expect(page.get_by_role("button", name="Generate Report", exact=True)).to_have_count(0)
    start.fill("")
    expect(page.get_by_role("alert")).to_have_text("Enter a start date and an end date.")
    page.get_by_role("button", name="My Time", exact=True).click()
    start.fill("2026-12-07")
    end.fill("2026-12-07")
    expect(page.get_by_role("alert")).to_have_count(0)
    with page.expect_download() as result:
        page.get_by_role("button", name="Export CSV", exact=True).click()
    entries = list(csv.DictReader(result.value.path().read_text().splitlines()))
    assert [entry["Description"] for entry in entries] == ["Prior week corrected"], entries
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")


def exercise(browser, base, width):
    with browser.new_context(viewport={"width": width, "height": 800}, timezone_id="UTC", reduced_motion="reduce") as context:
        page = context.new_page()
        page.clock.set_fixed_time(datetime(2026, 12, 16, 12, tzinfo=timezone.utc))
        check_billing(page, base)
        print(f"{width}px same-plan annual/demo invoice PASS", flush=True)
        check_timesheet(page, base)
        print(f"{width}px exact-week correction navigates, saves and survives reload PASS", flush=True)
        check_range(page, base)
        print(f"{width}px invalid report dates prevent export and valid dates restore exact CSV PASS", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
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
