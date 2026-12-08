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


    page.get_by_role("button", name="Open Time Tracker", exact=True).click()
    goal, completed = "Sample operations: plan today", "Sample operations: finished today"
    page.get_by_label("Goals *", exact=True).fill(goal)
    page.get_by_label("Priorities *", exact=True).fill("Verify day log routing")
    page.get_by_role("button", name="Submit start-of-day log", exact=True).click()
    page.get_by_label("Completed *", exact=True).fill(completed)
    page.get_by_role("button", name="Submit end-of-day log", exact=True).click()
    page.get_by_role("link", name="View today’s report", exact=True).click()
    expect(page.get_by_role("heading", name=re.compile(r"^Details for "))).to_be_visible()
    expect(page.get_by_text(goal, exact=True)).to_be_visible()
    expect(page.get_by_text(completed, exact=True)).to_be_visible()
    page.reload()
    expect(page.get_by_text(goal, exact=True)).to_be_visible()
    expect(page.get_by_text(completed, exact=True)).to_be_visible()
    page.get_by_role("button", name="Team Reports", exact=True).click()
    page.get_by_role("button", name="Generate Report", exact=True).click()
    search_member = page.get_by_role("textbox", name="Find member in report")
    expect(search_member).to_be_visible()
    search_member.fill("No such employee 37")
    expect(page.get_by_text("No team members found.", exact=True)).to_be_visible()
    with page.expect_download() as team_download:
        page.get_by_role("button", name="Download CSV", exact=True).click()
    team_rows = list(csv.reader(io.StringIO(team_download.value.path().read_text())))
    assert len(team_rows) > 1, "Member filter must not affect the full team's export"


def manual_history_and_duration(page, base):
    note = "Sample operations workflow: overnight manual entry"
    start = page.evaluate("""() => {
        const d = new Date();
        d.setDate(d.getDate() - 2);
        return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
    }""")
    end = str(date.fromisoformat(start) + timedelta(days=1))
    open_demo(page, base, "time-tracker")
    page.get_by_role("button", name="Add manual entry", exact=True).click()
    dialog = page.get_by_role("dialog", name="Add manual entry", exact=True)
    dialog.get_by_label("Start date", exact=True).fill(start)
    dialog.get_by_label("Start time", exact=True).fill("23:30")
    dialog.get_by_label("End time", exact=True).fill("01:00")
    dialog.get_by_label("Description", exact=True).fill(note)
    dialog.get_by_role("button", name="Add entry", exact=True).click()
    expect(dialog.get_by_role("alert")).to_contain_text("must be after")
    dialog.get_by_label("End date", exact=True).fill(end)
    dialog.get_by_role("button", name="Add entry", exact=True).click()
    entry = page.get_by_text(note, exact=True)
    row = entry.locator("xpath=../../..")
    expect(entry).to_be_visible()
    expect(row).to_contain_text("1h 30m")
    expect(page.get_by_label("Entry date", exact=True)).to_have_value(start)
    page.reload()
    expect(row).to_contain_text("1h 30m")
    row.get_by_role("button", name="Edit entry", exact=True).click()
    edit = page.get_by_role("dialog", name="Edit time entry", exact=True)
    expect(edit.get_by_label("End date", exact=True)).to_have_value(end)
    edit.get_by_label("End time", exact=True).fill("02:00")
    edit.get_by_role("button", name="Save changes", exact=True).click()
    expect(row).to_contain_text("2h 30m")
    page.get_by_role("button", name="Back to today", exact=True).click()
    expect(entry).to_have_count(0)
    page.get_by_label("Entry date", exact=True).fill(start)
    expect(row).to_contain_text("2h 30m")

    open_demo(page, base, "reports")
    page.get_by_role("combobox", name="Report date range", exact=True).click()
    page.get_by_role("option", name="Custom", exact=True).click()
    page.get_by_label("Report start date", exact=True).fill(start)
    page.get_by_label("Report end date", exact=True).fill(start)
    report = page.get_by_role("row").filter(has_text=note)
    expect(report).to_be_visible()
    with page.expect_download() as downloaded:
        page.get_by_role("button", name="Export CSV", exact=True).click()
    exported = csv.DictReader(io.StringIO(downloaded.value.path().read_text()))
    assert any(x["Description"] == note and x["Duration"] == "02:30:00" for x in exported)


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
    page.get_by_role("tab", name="Payroll Runs", exact=True).click()
    page.get_by_role("button", name="New payroll run", exact=True).click()
    draft = page.get_by_role("dialog", name="New payroll run", exact=True)
    expect(draft.get_by_role("button", name="Create draft run", exact=True)).to_be_disabled()
    expect(draft.get_by_text("No eligible pay profiles", exact=False)).to_be_visible()
    draft.get_by_role("button", name="Set up employee pay", exact=True).click()
    expect(draft).to_have_count(0)
    page.get_by_role("button", name="Set up", exact=True).first.click()
    profile = page.get_by_role("dialog", name="Set up pay profile", exact=True)
    name = (profile.get_by_role("paragraph").first.inner_text()).split(" · ")[0].strip()
    expect(profile.get_by_text("Bank details are disabled in the public demo.", exact=False)).to_be_visible()
    expect(profile.get_by_placeholder("PK36…")).to_have_count(0)
    profile.get_by_placeholder("e.g. 150000").fill("100000")
    profile.get_by_role("button", name="Save pay profile", exact=True).click()
    expect(profile).to_have_count(0)
    page.get_by_role("button", name="Set up", exact=True).first.click()
    other = (profile.get_by_role("paragraph").first.inner_text()).split(" · ")[0].strip()
    profile.get_by_placeholder("e.g. 150000").fill("85000")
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
    payslip.get_by_role("button", name="Close", exact=True).first.click()
    expect(page.get_by_text("0 paid · 2 not yet paid", exact=True)).to_be_visible()
    expect(page.get_by_text("Email preview only · no email sent", exact=True)).to_have_count(0)
    page.get_by_role("textbox", name="Find employee in this run").fill(name)
    expect(page.get_by_role("row").filter(has_text=other)).to_have_count(0)
    row.get_by_role("button", name=f"Record payment for {name}", exact=True).click()
    payment = page.get_by_role("dialog", name="Record employee payment", exact=True)
    expect(payment).to_contain_text("does not transfer money")
    payment.get_by_placeholder("e.g. SAMPLE-01").fill("SAMPLE-01")
    payment.get_by_role("button", name="Save payment record", exact=True).click()
    expect(page.get_by_text("1 paid · 1 not yet paid", exact=True)).to_be_visible()
    expect(row).to_contain_text("Bank transfer")
    expect(row).to_contain_text("Email preview only · no email sent")
    page.get_by_role("textbox", name="Find employee in this run").clear()
    status = page.get_by_role("combobox", name="Filter payment status")
    status.click()
    page.get_by_role("option", name="Not yet paid", exact=True).click()
    expect(row).to_have_count(0)
    expect(page.get_by_role("row").filter(has_text=other)).to_be_visible()
    page.get_by_role("button", name="Mark all paid", exact=True).click()
    batch = page.get_by_role("dialog", name="Mark all paid", exact=True)
    expect(batch).to_contain_text("1 outstanding payment")
    batch.get_by_role("button", name="Mark all paid", exact=True).click()
    expect(page.get_by_text("2 paid · 0 not yet paid", exact=True)).to_be_visible()
    expect(page.get_by_text("No employees match the current filters.", exact=True)).to_be_visible()
    page.reload()
    page.get_by_role("tab", name="Payroll Runs", exact=True).click()
    page.get_by_role("button", name=re.compile(re.escape(period))).click()
    expect(page.get_by_text("2 paid · 0 not yet paid", exact=True)).to_be_visible()
    expect(page.get_by_text("Email preview only · no email sent", exact=True)).to_have_count(2)
    row.get_by_role("button", name=f"View payslip for {name}", exact=True).click()
    expect(payslip).to_contain_text("Paid")
    payslip.get_by_role("button", name="Close", exact=True).first.click()
    # Exact links must only use My Payslips, even for administrators.
    test_slips = page.evaluate("""() => {
        const db = JSON.parse(localStorage.getItem('flowsync_local_db_v1'));
        const own = db.payslips.find((slip) => slip.user_id === 'usr_asad_01' && slip.status === 'paid');
        const other = db.payslips.find((slip) => slip.user_id !== 'usr_asad_01' && slip.status === 'paid');
        return { own: own.id, other: other.id, workspace: own.workspace_id };
    }""")
    open_demo(page, base, f"payroll?workspace={test_slips['workspace']}&slip={test_slips['own']}")
    expect(payslip).to_contain_text("Paid")
    payslip.get_by_role("button", name="Close", exact=True).first.click()
    expect(payslip).to_have_count(0)
    assert "slip=" not in page.url
    open_demo(page, base, f"payroll?workspace={test_slips['workspace']}&slip={test_slips['other']}")
    expect(page.get_by_text("This payslip is not available to this account.", exact=True)).to_be_visible()
    expect(payslip).to_have_count(0)
    open_demo(page, base, "payroll")
    if page.viewport_size["width"] >= 1024:
        page.get_by_role("button", name="Switch workspace: FlowSync Workspace", exact=True).click()
        page.get_by_role("button", name="Add workspace", exact=True).click()
        new_workspace = page.get_by_role("dialog", name="Create Workspace", exact=True)
        new_workspace.get_by_label("Workspace Name").fill("Sample QA workspace")
        new_workspace.get_by_role("button", name="Create Workspace", exact=True).click()
        expect(page.get_by_role("button", name="Switch workspace: Sample QA workspace", exact=True)).to_be_visible()
        open_demo(page, base, "payroll")
        page.get_by_role("tab", name="Payroll Runs", exact=True).click()
        expect(page.get_by_text("No payroll runs yet", exact=True)).to_be_visible()
        expect(page.get_by_role("button", name=re.compile(re.escape(period)))).to_have_count(0)


def demo_advance(page, base):
    open_demo(page, base, "payroll")
    page.get_by_role("tab", name="Advances", exact=True).click()
    page.get_by_role("button", name="Record advance", exact=True).click()
    form = page.get_by_role("dialog", name="Record advance", exact=True)
    expect(form.get_by_label("Date", exact=True)).to_be_visible()
    form.get_by_role("combobox", name="Team member", exact=True).click()
    page.get_by_role("option").first.click()
    form.get_by_role("spinbutton", name="Amount", exact=True).fill("20000")
    form.get_by_role("textbox", name="Reason (optional)", exact=True).fill("Fictional equipment advance")
    form.get_by_role("button", name="Record advance", exact=True).click()
    row = page.get_by_role("row").filter(has_text="Fictional equipment advance")
    expect(row).to_contain_text("Recorded")
    row.get_by_role("button", name="Record recovery", exact=True).click()
    recovery = page.get_by_role("dialog", name="Record recovery", exact=True)
    recovery.get_by_role("spinbutton", name="Recovered amount", exact=True).fill("5000")
    recovery.get_by_role("button", name="Record recovery", exact=True).click()
    expect(row).to_contain_text("15,000")
    row.get_by_role("button", name="Cancel", exact=True).click()
    confirm = page.get_by_role("alertdialog", name="Cancel this advance?", exact=True)
    confirm.get_by_role("button", name="Keep advance", exact=True).click()
    expect(row).to_contain_text("Recorded")
    row.get_by_role("button", name="Cancel", exact=True).click()
    confirm.get_by_role("button", name="Cancel advance", exact=True).click()
    expect(row).to_contain_text("Cancelled")
    page.reload()
    page.get_by_role("tab", name="Advances", exact=True).click()
    expect(row).to_contain_text("Cancelled")
    expect(row).to_contain_text("5,000")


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
                        for flow in (time_to_report, manual_history_and_duration, requested_leave, demo_payroll, demo_advance):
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
