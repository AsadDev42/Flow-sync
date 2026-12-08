"""Verify that an employee payment is visible and only updates that demo record."""
import argparse
import re
from datetime import datetime, timezone
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright

from smoke_operations import Handler, open_demo


def exercise(browser, base, width):
    with browser.new_context(viewport={"width": width, "height": 800}, timezone_id="UTC", reduced_motion="reduce") as context:
        page = context.new_page()
        page.clock.set_fixed_time(datetime(2026, 12, 8, 12, tzinfo=timezone.utc))
        open_demo(page, base, "payroll")
        names = []
        for amount in ("100000", "85000"):
            page.get_by_role("button", name="Set up", exact=True).first.click()
            profile = page.get_by_role("dialog", name="Set up pay profile", exact=True)
            names.append(profile.get_by_role("paragraph").first.inner_text().split(" · ")[0].strip())
            profile.get_by_placeholder("e.g. 150000").fill(amount)
            profile.get_by_role("button", name="Save pay profile", exact=True).click()
            expect(profile).not_to_be_visible()
        paid_name, other_name = names
        runs = page.get_by_role("tab", name="Payroll Runs", exact=True)
        runs.click()
        page.get_by_role("button", name="New payroll run", exact=True).click()
        page.get_by_role("button", name="Create draft run", exact=True).click()
        period = "December 2026"
        expect(page.get_by_role("heading", name=period, exact=True)).to_be_visible()
        page.get_by_role("button", name="Finalise", exact=True).click()
        page.get_by_role("alertdialog").get_by_role("button", name="Finalise run", exact=True).click()

        table = page.get_by_role("table", name="Employee payment records", exact=True)
        paid_row = table.get_by_role("row").filter(has_text=paid_name)
        other_row = table.get_by_role("row").filter(has_text=other_name)
        single = paid_row.get_by_role("button", name=f"Record payment for {paid_name}", exact=True)
        expect(page.get_by_text("0 paid · 2 not yet paid", exact=True)).to_be_visible()
        expect(single).to_be_visible()
        box = single.bounding_box()
        assert box["x"] >= 0 and box["x"] + box["width"] <= width
        assert table.evaluate("node => node.scrollWidth <= node.clientWidth + 1")
        expect(paid_row.get_by_text("Not yet paid", exact=True)).to_be_visible()
        single.click()
        dialog = page.get_by_role("dialog", name="Record employee payment", exact=True)
        expect(dialog).to_contain_text("does not transfer money")
        expect(dialog).to_contain_text(paid_name)
        dialog.get_by_role("button", name="Cancel", exact=True).click()
        expect(dialog).not_to_be_visible()
        expect(page.get_by_text("0 paid · 2 not yet paid", exact=True)).to_be_visible()
        single.click()
        dialog.get_by_label("Reference (optional)", exact=True).fill("SAMPLE-EMP-1")
        dialog.get_by_role("button", name="Save payment record", exact=True).click()
        expect(page.get_by_text("1 paid · 1 not yet paid", exact=True)).to_be_visible()
        expect(paid_row.get_by_text("Paid", exact=True)).to_be_visible()
        expect(other_row.get_by_text("Not yet paid", exact=True)).to_be_visible()
        expect(single).to_have_count(0)
        filtering = page.get_by_role("combobox", name="Filter payment status")
        filtering.click()
        page.get_by_role("option", name="Not yet paid", exact=True).click()
        expect(other_row).to_be_visible()
        expect(paid_row).to_have_count(0)
        expect(page.get_by_text("1 paid · 1 not yet paid", exact=True)).to_be_visible()

        fixture = page.evaluate("""() => {
          const key = "flowsync_local_db_v1";
          const data = JSON.parse(localStorage.getItem(key));
          const done = data.payroll_items.find(row => row.payment_reference === "SAMPLE-EMP-1");
          const other = data.payroll_items.find(row => row.payroll_run_id === done.payroll_run_id && row.id !== done.id);
          const slip = data.payslips.find(row => row.payroll_item_id === other.id);
          if (other.status !== "pending" || slip.status !== "issued") throw Error("Other employee was changed");
          other.status = "paid";
          other.payment_reference = "EXISTING-SAMPLE";
          other.payment_method = "Cash";
          other.paid_at = "2026-12-08T11:00:00.000Z";
          localStorage.setItem(key, JSON.stringify(data));
          return {id: other.id, net: other.net};
        }""")
        page.reload()
        runs.click()
        page.get_by_role("button", name=re.compile(period)).click()
        expect(page.get_by_text("1 paid · 0 not yet paid · 1 needs review", exact=True)).to_be_visible()
        filtering.click()
        page.get_by_role("option", name="Needs review", exact=True).click()
        expect(other_row.get_by_text("Needs review", exact=True)).to_be_visible()
        expect(paid_row).to_have_count(0)
        expect(other_row.get_by_role("button", name=f"Record payment for {other_name}", exact=True)).to_have_count(0)
        other_row.get_by_role("button", name=f"Finish payment record for {other_name}", exact=True).click()
        repair = page.get_by_role("dialog", name="Finish payment record", exact=True)
        expect(repair.get_by_label("Reference (optional)", exact=True)).to_have_count(0)
        repair.get_by_role("button", name="Finish payment record", exact=True).click()
        expect(page.get_by_text("2 paid · 0 not yet paid", exact=True)).to_be_visible()
        assert page.evaluate("""fixture => {
          const state = JSON.parse(localStorage.getItem("flowsync_local_db_v1"));
          const item = state.payroll_items.find(row => row.id === fixture.id);
          const slips = state.payslips.filter(row => row.payroll_item_id === item.id);
          return item.net === fixture.net && item.payment_reference === "EXISTING-SAMPLE" &&
            item.payment_method === "Cash" && item.paid_at === "2026-12-08T11:00:00.000Z" &&
            slips.length === 1 && slips[0].status === "paid" && slips[0].paid_at === item.paid_at;
        }""", fixture)

        # A mismatched or missing record is shown as review, never assumed to be paid or safe to mark.
        page.evaluate("""fixture => {
          const key = "flowsync_local_db_v1";
          const state = JSON.parse(localStorage.getItem(key));
          const item = state.payroll_items.find(row => row.id === fixture.id);
          item.status = "pending";
          state.payroll_runs.find(run => run.id === item.payroll_run_id).status = "finalised";
          localStorage.setItem(key, JSON.stringify(state));
        }""", fixture)
        page.reload()
        runs.click()
        page.get_by_role("button", name=re.compile(period)).click()
        expect(page.get_by_text("1 paid · 0 not yet paid · 1 needs review", exact=True)).to_be_visible()
        expect(other_row.get_by_text("Needs review", exact=True)).to_be_visible()
        expect(other_row.get_by_role("button", name=f"Record payment for {other_name}", exact=True)).to_have_count(0)
        expect(page.get_by_role("button", name="Mark all paid", exact=True)).to_have_count(0)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
        print(f"{width}px: one employee paid, other unchanged, cancellation, filters and partial-record handoff PASS", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", required=True)
    parser.add_argument("--chromium")
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{server.server_port}/Flow-sync/#/"
        with sync_playwright() as p, p.chromium.launch(executable_path=args.chromium) as browser:
            for width in (390, 1180):
                exercise(browser, base, width)
        server.shutdown()
