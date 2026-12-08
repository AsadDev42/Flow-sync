"""Role-specific navigation of the isolated 300-person Pages demo."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread
from playwright.sync_api import expect, sync_playwright
from smoke_account_tools import open_account_tool
from smoke_workflows import Handler


def verify(page, base, width):
    mobile = width < 1024
    page.set_default_timeout(12000)
    page.route("https://**/*", lambda route: route.abort())

    def sidebar():
        if mobile:
            opener = page.get_by_role("button", name="Open workspace navigation")
            sheet = page.get_by_role("dialog", name="Workspace navigation")
            if not sheet.is_visible():
                opener.click()
            expect(sheet).to_be_visible()
            return sheet.get_by_role("navigation", name="Workspace pages")
        return page.get_by_role("navigation", name="Workspace pages")

    def preview(role):
        sidebar()
        open_account_tool(page, "Workspace guide")
        chooser = page.get_by_role("combobox", name="Preview a demo role", exact=True)
        chooser.select_option(role)
        if mobile:
            expect(page.get_by_role("dialog", name="Workspace navigation")).not_to_be_visible()
            sidebar()
        else:
            chooser.press("Escape")
        role_container = page.get_by_role("dialog", name="Workspace navigation") if mobile else page.locator("#desktop-workspace-sidebar")
        expect(role_container.get_by_text(f"Sample role: {role}", exact=True)).to_be_visible()

    issues = []
    page.on("pageerror", lambda error: issues.append(str(error)))
    page.goto(base + "dashboard")
    sidebar()
    open_account_tool(page, "Scale demo")
    sample = page.get_by_role("dialog", name="Explore a scale demo")
    sample.get_by_text("300 people", exact=False).click()
    sample.get_by_role("button", name="Open sample workspace", exact=True).click()
    expect(page.get_by_role("heading", name="Atlas Launch", exact=True).first).to_be_visible()

    for role in ("Member", "Manager", "Admin"):
        preview(role)
        container = page.get_by_role("dialog", name="Workspace navigation") if mobile else page.locator("#desktop-workspace-sidebar")
        areas = container.get_by_role("navigation", name="Workspace areas")

        def open_area(name):
            nav = sidebar()
            areas.get_by_role("link", name=name, exact=True).click()
            return nav

        nav = open_area("Home")
        assert nav.get_by_role("link", name="Project board", exact=True).get_attribute("href").endswith("/kanban")
        tasks = nav.get_by_role("link", name="My tasks" if role == "Member" else "Tasks", exact=True)
        assert tasks.get_attribute("href").endswith("/tasks?scope=mine" if role == "Member" else "/tasks")
        nav = open_area("Time")
        expect(nav.get_by_role("link", name="Time Tracker", exact=True)).to_be_visible()
        expect(nav.get_by_role("link", name="Leave", exact=True)).to_be_visible()
        nav = open_area("Home")
        expect(nav.get_by_role("link").nth(0)).to_have_text("Alerts")
        expect(nav.get_by_role("link").nth(1)).to_have_text("Overview")
        expect(nav.get_by_role("link", name="Chat", exact=True)).to_have_count(0)
        expect(areas.get_by_role("link", name="Chat", exact=True)).to_have_count(1)
        assert areas.get_by_role("link", name="Chat", exact=True).get_attribute("href").endswith("/channels")
        expect(nav.get_by_role("link", name="Channels", exact=True)).to_have_count(0)
        expect(nav.get_by_role("link", name="Direct Messages", exact=True)).to_have_count(0)
        expect(nav.get_by_role("link", name="Team Directory", exact=True)).to_have_count(0)
        nav.get_by_role("link", name="Alerts", exact=True).click()
        expect(page.get_by_role("heading", name="Notifications", exact=True)).to_be_visible()
        if mobile:
            expect(page.get_by_role("dialog", name="Workspace navigation")).not_to_be_visible()
        pay = open_area("Finance").get_by_role("link", name="Payroll" if role == "Admin" else "My payslips", exact=True)
        pay.click()
        expect(page.get_by_role("heading", name="Payroll", exact=True)).to_be_visible()
        if role != "Admin":
            expect(page.get_by_text("Your payslips", exact=False).first).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        print(f"{width}px {role}: 300-person sidebar order, scoped Alerts and real pay destination PASS", flush=True)

    if not mobile:
        page.reload()
        expect(page.get_by_role("navigation", name="Workspace areas").get_by_role("link", name="Finance", exact=True)).to_have_attribute("aria-current", "location")
    assert not issues, issues


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--root", required=True)
    ap.add_argument("--chromium")
    args = ap.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{server.server_port}/Flow-sync/#/"
        with sync_playwright() as play:
            browser = play.chromium.launch(executable_path=args.chromium)
            for width in (390, 1440):
                with browser.new_context(viewport={"width": width, "height": 870}, reduced_motion="reduce") as context:
                    verify(context.new_page(), base, width)
            browser.close()
        server.shutdown()


if __name__ == "__main__":
    main()
