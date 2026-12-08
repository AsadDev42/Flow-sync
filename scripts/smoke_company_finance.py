"""Check company expense workflow and route gates in an isolated Pages demo."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from smoke_account_tools import open_account_tool
from smoke_workflows import Handler


def finance_role(page, base, width, role):
    page.goto(base + "dashboard")
    open_account_tool(page, "Workspace guide")
    picker = page.get_by_role("combobox", name="Preview a demo role")
    picker.select_option(role)
    if width >= 1024 and picker.is_visible():
        picker.press("Escape")
    expect(picker).to_be_hidden()
    if width < 1024:
        page.get_by_role("button", name="Open workspace navigation", exact=True).click()
        sidebar = page.get_by_role("dialog", name="Workspace navigation", exact=True)
    else:
        sidebar = page.locator("#desktop-workspace-sidebar")
    expect(sidebar.get_by_text("Sample role: " + role, exact=True)).to_be_visible()
    if width < 1024:
        sidebar.get_by_role("button", name="Close", exact=True).click()
        expect(sidebar).to_be_hidden()


def fill_expense(page, name, currency, amount, category):
    page.get_by_label("Expense description", exact=True).fill(name)
    page.get_by_label("Expense date", exact=True).fill("2026-12-07")
    page.get_by_label("Category", exact=True).select_option(category)
    page.get_by_label("Currency", exact=True).select_option(currency)
    page.get_by_label("Amount", exact=True).fill(amount)
    page.get_by_role("button", name="Submit expense", exact=True).click()


def verify(browser, base, width):
    with browser.new_context(viewport={"width": width, "height": 850}, reduced_motion="reduce", locale="en-US") as context:
        page = context.new_page()
        page.set_default_timeout(10000)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(base + "finance")
        expect(page.get_by_role("heading", name="Finance overview", exact=True)).to_be_visible()
        expect(page.get_by_text("No finalised sample payroll runs yet.", exact=True)).to_be_visible()
        page.get_by_role("link", name="Company expenses", exact=True).click()
        expect(page.get_by_role("heading", name="Company expenses", exact=True)).to_be_visible()

        fill_expense(page, "Printer paper sample", "USD", "1.005", "Office supplies")
        expect(page.get_by_role("alert")).to_contain_text("up to 2 decimal places")
        page.get_by_label("Amount", exact=True).fill("14.21")
        page.get_by_role("button", name="Submit expense", exact=True).click()
        paid = page.get_by_role("listitem").filter(has=page.get_by_role("heading", name="Printer paper sample", exact=True))
        expect(paid).to_contain_text("Awaiting review")
        expect(paid).to_contain_text("14.21")
        expect(paid.get_by_role("button", name="Record paid", exact=True)).to_have_count(0)
        paid.get_by_role("button", name="Approve", exact=True).click()
        expect(paid).to_contain_text("Approved, unpaid")
        paid.get_by_role("button", name="Record paid", exact=True).click()
        confirm = page.get_by_role("dialog", name="Record demo payment", exact=True)
        expect(confirm).to_contain_text("does not move money")
        confirm.get_by_role("button", name="Cancel", exact=True).click()
        expect(paid).to_contain_text("Approved, unpaid")
        paid.get_by_role("button", name="Record paid", exact=True).click()
        confirm.get_by_role("button", name="Confirm payment record", exact=True).click()
        expect(paid).to_contain_text("Payment recorded")

        fill_expense(page, "Rejected travel sample", "USD", "41.90", "Travel")
        rejected = page.get_by_role("listitem").filter(has=page.get_by_role("heading", name="Rejected travel sample", exact=True))
        rejected.get_by_role("button", name="Reject", exact=True).click()
        deny = page.get_by_role("dialog", name="Reject expense", exact=True)
        deny.get_by_label("Reason", exact=True).fill("Duplicate sample expense")
        deny.get_by_role("button", name="Reject expense", exact=True).click()
        expect(rejected).to_contain_text("Duplicate sample expense")
        expect(rejected).to_contain_text("Rejected")
        fill_expense(page, "Stationery sample", "PKR", "205.05", "Office supplies")
        page.get_by_role("combobox", name="Filter expense status").select_option("paid")
        expect(paid).to_be_visible()
        expect(rejected).to_have_count(0)
        page.reload()
        expect(paid).to_contain_text("Payment recorded")
        expect(rejected).to_contain_text("Duplicate sample expense")
        page.get_by_role("link", name="Finance overview", exact=True).click()
        expect(page.get_by_role("heading", name="Office supplies · USD", exact=True)).to_be_visible()
        expect(page.get_by_role("heading", name="Office supplies · PKR", exact=True)).to_be_visible()
        expect(page.get_by_role("heading", name="Travel · USD", exact=True)).to_have_count(0)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")

        finance_role(page, base, width, "Member")
        page.goto(base + "finance/expenses")
        expect(page.get_by_role("heading", name="My expenses", exact=True)).to_be_visible()
        expect(paid).to_be_visible()
        expect(page.get_by_role("button", name="Approve", exact=True)).to_have_count(0)
        fill_expense(page, "Employee demo expense", "JPY", "350", "Meals")
        expect(page.get_by_role("heading", name="Employee demo expense", exact=True)).to_be_visible()
        page.goto(base + "finance")
        expect(page.get_by_role("heading", name="Finance not available", exact=True)).to_be_visible()

        finance_role(page, base, width, "Client")
        page.goto(base + "finance/expenses")
        expect(page.get_by_role("heading", name="Finance not available", exact=True)).to_be_visible()
        expect(page.get_by_role("button", name="Submit expense", exact=True)).to_have_count(0)
        assert not errors, errors
        print(f"{width}px: expense validation, submit/approve/reject/record paid, reload, currency overview and role gates PASS", flush=True)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--root", required=True)
    cli.add_argument("--executable")
    cli.add_argument("--width", type=int, action="append")
    args = cli.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as p, p.chromium.launch(executable_path=args.executable) as browser:
                for width in args.width or (390, 1440):
                    verify(browser, f"http://127.0.0.1:{server.server_port}/Flow-sync/#/", width)
        finally:
            server.shutdown()
