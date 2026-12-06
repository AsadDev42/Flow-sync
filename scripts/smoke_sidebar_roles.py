"""Role-specific navigation of the isolated 300-person Pages demo."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread
from playwright.sync_api import expect, sync_playwright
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
        page.get_by_role("button", name="Workspace guide", exact=True).click()
        chooser = page.get_by_role("combobox", name="Preview a demo role", exact=True)
        chooser.select_option(role)
        if mobile:
            expect(page.get_by_role("dialog", name="Workspace navigation")).not_to_be_visible()
            sidebar()
        else:
            page.keyboard.press("Escape")
        role_container = page.get_by_role("dialog", name="Workspace navigation") if mobile else page.locator("#desktop-workspace-sidebar")
        expect(role_container.get_by_text(f"Sample role: {role}", exact=True)).to_be_visible()

    issues = []
    page.on("pageerror", lambda error: issues.append(str(error)))
    page.goto(base + "dashboard")
    sidebar()
    page.get_by_role("button", name="Scale demo", exact=True).click()
    sample = page.get_by_role("dialog", name="Explore a scale demo")
    sample.get_by_text("300 people", exact=False).click()
    sample.get_by_role("button", name="Open sample workspace", exact=True).click()
    expect(page.get_by_role("heading", name="Atlas Launch", exact=True).first).to_be_visible()

    for role in ("Member", "Manager", "Admin"):
        preview(role)
        nav = sidebar()
        expect(nav.get_by_role("link").nth(0)).to_have_text("Home")
        expect(nav.get_by_role("link").nth(1)).to_have_text("Inbox")
        assert nav.get_by_role("link", name="Project board", exact=True).get_attribute("href").endswith("/kanban")
        assert nav.get_by_role("link", name="Team Directory", exact=True).get_attribute("href").endswith("/settings?tab=team")
        expect(nav.get_by_role("link", name="Time Tracker", exact=True)).to_be_visible()
        expect(nav.get_by_role("link", name="Leave", exact=True)).to_be_visible()
        tasks = nav.get_by_role("link", name="My tasks" if role == "Member" else "Tasks", exact=True)
        assert tasks.get_attribute("href").endswith("/tasks?scope=mine" if role == "Member" else "/tasks")
        nav.get_by_role("link", name="Inbox", exact=True).click()
        expect(page.get_by_role("heading", name="Notifications", exact=True)).to_be_visible()
        if mobile:
            expect(page.get_by_role("dialog", name="Workspace navigation")).not_to_be_visible()
        pay = sidebar().get_by_role("link", name="Payroll" if role == "Admin" else "My payslips", exact=True)
        pay.click()
        expect(page.get_by_role("heading", name="Payroll", exact=True)).to_be_visible()
        if role != "Admin":
            expect(page.get_by_text("Your payslips", exact=False).first).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        print(f"{width}px {role}: 300-person sidebar order, scoped Inbox and real pay destination PASS", flush=True)

    if not mobile:
        collapse = page.get_by_role("button", name="Collapse sidebar", exact=True)
        collapse.focus()
        collapse.press("Enter")
        compact = sidebar()
        expect(compact.get_by_role("link", name="Inbox", exact=True)).to_be_visible()
        expect(compact.get_by_role("link", name="Project board", exact=True)).to_be_visible()
        page.reload()
        expect(page.get_by_role("button", name="Expand sidebar", exact=True)).to_be_visible()
        expect(sidebar().get_by_role("link", name="Home", exact=True)).to_be_visible()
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
