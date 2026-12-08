"""Verify one disposable demo journey without seeding employees or payroll rows."""
import argparse
import re
from datetime import datetime, timezone
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright

from smoke_operations import Handler, open_demo


def exercise(browser, base, width):
    with browser.new_context(viewport={"width": width, "height": 810}, reduced_motion="reduce", timezone_id="UTC") as context:
        page = context.new_page()
        page.set_default_timeout(12000)
        page.clock.set_fixed_time(datetime(2026, 12, 8, 12, tzinfo=timezone.utc))
        open_demo(page, base, "dashboard")
        if width < 1024:
            page.get_by_role("button", name="Open workspace navigation", exact=True).click()
        page.get_by_role("button", name="Switch workspace: FlowSync Workspace", exact=True).click()
        page.get_by_role("button", name="Add workspace", exact=True).click()
        workspace_form = page.get_by_role("dialog", name="Create Workspace", exact=True)
        workspace_form.get_by_role("textbox", name="Workspace Name").fill("Fictional Finance Acceptance")
        workspace_form.get_by_role("button", name="Create Workspace", exact=True).click()
        expect(workspace_form).to_be_hidden()

        open_demo(page, base, "payroll")
        page.get_by_role("tab", name="Payroll Runs", exact=True).click()
        page.get_by_role("button", name="New payroll run", exact=True).click()
        draft = page.get_by_role("dialog", name="New payroll run", exact=True)
        expect(draft.get_by_role("button", name="Create draft run", exact=True)).to_be_disabled()
        draft.get_by_role("link", name="Open Team Directory", exact=True).click()
        expect(page).to_have_url(base + "settings?tab=team")

        people = ["QA Sample Employee One", "QA Sample Employee Two"]
        for name in people:
            page.get_by_role("button", name="Add employee", exact=True).click()
            employee = page.get_by_role("dialog", name="Add employee", exact=True)
            employee.get_by_role("textbox", name="Employee name", exact=True).fill(name)
            employee.get_by_role("button", name="Save employee", exact=True).click()
            expect(employee).to_be_hidden()
            expect(page.get_by_text(name, exact=True)).to_be_visible()

        page.reload()
        for name in people:
            expect(page.get_by_text(name, exact=True)).to_be_visible()
        page.get_by_role("button", name="Invite Member", exact=True).click()
        invite = page.get_by_role("dialog", name="Invite Team Member", exact=True)
        invite.get_by_label("Full Name").fill("QA Pending Invite")
        invite.get_by_label("Email Address").fill("qa-payroll-pending@example.test")
        invite.get_by_role("button", name="Create Invite Link", exact=True).click()
        page.get_by_role("dialog", name="Invite link ready", exact=True).get_by_role("button", name="Done").click()
        expect(page.get_by_text("QA Pending Invite", exact=True)).to_be_visible()

        open_demo(page, base, "payroll")
        expect(page.get_by_role("button", name="Set up", exact=True).first).to_be_visible()
        expect(page.get_by_text("QA Pending Invite", exact=True)).to_have_count(0)
        for idx, name in enumerate(people):
            page.get_by_role("textbox", name="Find an employee", exact=True).fill(name)
            page.get_by_role("button", name="Set up", exact=True).click()
            pay = page.get_by_role("dialog", name="Set up pay profile", exact=True)
            expect(pay).to_contain_text(name)
            pay.get_by_placeholder("e.g. 150000").fill(str(100000 + idx * 25000))
            pay.get_by_role("button", name="Save pay profile", exact=True).click()
            expect(pay).to_be_hidden()

        page.get_by_role("tab", name="Payroll Runs", exact=True).click()
        page.get_by_role("button", name="New payroll run", exact=True).click()
        expect(draft.get_by_text("2 eligible employees", exact=False)).to_be_visible()
        draft.get_by_role("button", name="Create draft run", exact=True).click()
        expect(page.get_by_role("heading", name="December 2026", exact=True)).to_be_visible()
        page.get_by_role("button", name="Finalise", exact=True).click()
        page.get_by_role("alertdialog").get_by_role("button", name="Finalise run", exact=True).click()

        one, two = people
        table = page.get_by_role("table", name="Employee payment records", exact=True)
        first = table.get_by_role("row").filter(has_text=one)
        second = table.get_by_role("row").filter(has_text=two)
        pay_action = first.get_by_role("button", name=f"Record payment for {one}", exact=True)
        pay_action.click()
        dialog = page.get_by_role("dialog", name="Record employee payment", exact=True)
        expect(dialog).to_contain_text("does not transfer money")
        dialog.get_by_label("Reference (optional)", exact=True).fill("SAMPLE-ACCEPTANCE")
        dialog.get_by_role("button", name="Save payment record", exact=True).click()
        expect(first.get_by_text("Paid", exact=True)).to_be_visible()
        expect(second.get_by_text("Not yet paid", exact=True)).to_be_visible()
        page.reload()
        page.get_by_role("tab", name="Payroll Runs", exact=True).click()
        page.get_by_role("button", name="December 2026", exact=False).first.click()
        expect(first.get_by_text("Paid", exact=True)).to_be_visible()
        expect(second.get_by_text("Not yet paid", exact=True)).to_be_visible()
        first.get_by_role("button", name=f"View payslip for {one}", exact=True).click()
        expect(page.get_by_role("dialog", name="Payslip", exact=True)).to_contain_text(one)
        page.keyboard.press("Escape")
        open_demo(page, base, "finance")
        expect(page.get_by_role("heading", name="Finance Overview", exact=False)).to_be_visible()
        payroll_summary = page.get_by_role("heading", name="Finalised payroll", exact=True).locator("..")
        expect(payroll_summary).to_contain_text("PKR")
        expect(payroll_summary).to_contain_text(re.compile(r"225[,٬]000(?:\.00)?"))
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
        open_demo(page, base, "settings?tab=team")
        # A payroll-only record can't currently be offboarded in the UI. Simulate
        # an existing offboarding in this private fixture, leaving pay rows intact.
        page.evaluate("""name => {
            const key = 'flowsync_local_db_v1';
            const data = JSON.parse(localStorage.getItem(key));
            const row = data.workspace_members.find(member => member.profiles?.name === name);
            if (!row || !data.pay_profiles.some(profile => profile.user_id === row.user_id)) {
                throw new Error('Expected an existing member with a pay profile');
            }
            data.workspace_members = data.workspace_members.filter(member => member !== row);
            localStorage.setItem(key, JSON.stringify(data));
        }""", two)
        page.reload()
        expect(page.get_by_text(two, exact=True)).to_have_count(0)
        open_demo(page, base, "payroll")
        page.get_by_role("tab", name="Payroll Runs", exact=True).click()
        page.get_by_role("button", name="December 2026", exact=False).first.click()
        expect(second.get_by_text("Not yet paid", exact=True)).to_be_visible()
        page.get_by_role("button", name="All runs", exact=False).click()
        page.get_by_role("button", name="New payroll run", exact=True).click()
        draft.get_by_label("Year", exact=True).click()
        page.get_by_role("option", name="2027", exact=True).click()
        draft.get_by_label("Month", exact=True).click()
        page.get_by_role("option", name="January", exact=True).click()
        expect(draft.get_by_text("1 eligible employee · PKR", exact=True)).to_be_visible()
        draft.get_by_role("button", name="Create draft run", exact=True).click()
        expect(page.get_by_role("heading", name="January 2027", exact=True)).to_be_visible()
        expect(page.get_by_text(one, exact=True)).to_be_visible()
        expect(page.get_by_text(two, exact=True)).to_have_count(0)
        print(f"{width}px: pending invite and removed employee excluded; historical run unchanged", flush=True)
        print(f"{width}px: workspace → add two employees → pay profiles → finalise → one paid/one unpaid → reload/payslip → Finance PASS", flush=True)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--root", required=True)
    cli.add_argument("--chromium")
    args = cli.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as p, p.chromium.launch(executable_path=args.chromium) as browser:
                for width in (390, 1180):
                    exercise(browser, f"http://127.0.0.1:{server.server_port}/Flow-sync/#/", width)
        finally:
            server.shutdown()
