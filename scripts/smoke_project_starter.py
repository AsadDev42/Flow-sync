"""Verify browsable demo project starter tasks and atomic retry on two viewports."""
import argparse
import re
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import expect, sync_playwright
from smoke_account_tools import open_account_tool
from smoke_workflows import Handler


def owner_flow(browser, base, width):
    with browser.new_context(viewport={"width": width, "height": 850}, reduced_motion="reduce") as context:
        page = context.new_page()
        page.goto(base + "projects")
        page.get_by_role("button", name="New Project", exact=True).click()
        form = page.get_by_role("dialog", name="Create New Project")
        name = "Channel marketing launch"
        form.get_by_label("Project Name").fill(name)
        form.get_by_label("Project Description").fill("A complete example for QA")
        title_plan = form.get_by_role("textbox", name="Starter task titles")
        form.get_by_role("button", name="Website launch").click()
        expect(title_plan).to_have_value("Confirm pages and content\nReview the design\nTest desktop and mobile\nPrepare the launch checklist")
        form.get_by_role("button", name="Website launch").click()
        expect(form.get_by_text("4 starter tasks · up to 12")).to_be_visible()
        plan = "Confirm launch scope\nReview the design\nPrepare launch notes"
        title_plan.fill(plan + "\n  review the design ")
        form.get_by_role("button", name="Create Project").click()
        expect(form.get_by_role("alert")).to_have_text("Each starter task needs a different title.")
        title_plan.fill(plan)
        expect(page.get_by_role("heading", name=name, exact=True)).to_have_count(0)
        page.evaluate("""() => {
            const original = Storage.prototype.setItem;
            Storage.prototype.setItem = function (key, value) {
                if (key === 'flowsync_local_db_v1') throw new DOMException('UA test full', 'QuotaExceededError');
                return original.call(this, key, value);
            };
            window.qaRestoreStorage = () => { Storage.prototype.setItem = original; };
        }""")
        form.get_by_role("button", name="Create Project").click()
        expect(form.get_by_role("alert")).to_contain_text("Browser storage is full.")
        expect(title_plan).to_have_value(plan)
        expect(form.get_by_label("Project Name")).to_have_value(name)
        visible_persisted = page.evaluate("""name => {
            const rows = JSON.parse(localStorage.getItem('flowsync_local_db_v1'));
            return [rows.projects.filter(row => row.name === name).length, rows.tasks.filter(row => row.title === 'Confirm launch scope').length];
        }""", name)
        assert visible_persisted == [0, 0], visible_persisted
        page.evaluate("window.qaRestoreStorage()")

        form.get_by_role("button", name="Create Project").click()
        expect(form).to_have_count(0)
        expect(page.get_by_role("heading", name=name, exact=True)).to_have_count(1)
        page.get_by_role("heading", name=name, exact=True).click()
        dialog = page.get_by_role("dialog", name=name)
        dialog.get_by_role("tab", name="Tasks", exact=True).click()
        expect(dialog.get_by_role("link", name="Confirm launch scope", exact=True)).to_be_visible()
        expect(dialog.get_by_role("link", name="Prepare launch notes", exact=True)).to_be_visible()
        task_targets = [dialog.get_by_role("link", name=task, exact=True).get_attribute("href")
                        for task in plan.splitlines()]
        assert len(set(task_targets)) == 3 and all("&task=" in target for target in task_targets)
        exact_project = parse_qs(urlparse(page.url).fragment.split("?", 1)[1])["project"][0]
        page.reload()
        expect(dialog).to_be_visible()
        dialog.get_by_role("tab", name="Tasks", exact=True).click()
        expect(dialog.get_by_role("link", name="Confirm launch scope", exact=True)).to_be_visible()

        page.goto(base + "kanban?project=" + exact_project)
        expect(page.get_by_role("heading", name="Confirm launch scope", exact=True)).to_be_visible()
        expect(page.get_by_role("heading", name="Review the design", exact=True)).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        print(f"{width}px: preset, edit, validation, quota atomicity, retry, exact links/reload and Board passed", flush=True)


def role_flow(browser, base, role_name, allowed):
    with browser.new_context(viewport={"width": 1440, "height": 850}, reduced_motion="reduce") as context:
        page = context.new_page()
        page.goto(base + "dashboard")
        open_account_tool(page, "Workspace guide")
        role = page.get_by_label("Preview a demo role")
        options = role.locator("option").all_text_contents()
        assert role_name in options, options
        role.select_option(role_name)
        role.locator("xpath=ancestor::*[@role='dialog']").get_by_role("button", name="Close", exact=True).click()
        page.goto(base + "projects")
        new = page.get_by_role("button", name="New Project", exact=True)
        if not allowed:
            expect(new).to_be_disabled()
            if role_name == "Team Lead":
                # The built-in sample projects use varied titles; find an actual named menu.
                menus = page.get_by_role("button", name=re.compile("^Actions for "))
                expect(menus.first).to_be_visible()
                menus.first.click()
                expect(page.get_by_role("menuitem", name="Duplicate", exact=True)).to_be_disabled()
                expect(page.get_by_role("menuitem", name="Delete", exact=True)).to_be_disabled()
                expect(page.get_by_role("menuitem", name="Edit Project", exact=True)).to_be_enabled()
            print(f"{role_name}: project creation disabled as expected", flush=True)
            return
        new.click()
        form = page.get_by_role("dialog", name="Create New Project")
        title = "Role blank project " + role_name
        form.get_by_label("Project Name").fill(title)
        expect(form.get_by_role("textbox", name="Starter task titles")).to_have_value("")
        form.get_by_role("button", name="Create Project").click()
        expect(form).to_have_count(0)
        expect(page.get_by_role("heading", name=title, exact=True)).to_be_visible()
        print(f"{role_name}: blank project created", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", required=True)
    parser.add_argument("--chromium")
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{server.server_port}/Flow-sync/#/"
        with sync_playwright() as play, play.chromium.launch(executable_path=args.chromium) as browser:
            for width in (390, 1440):
                owner_flow(browser, base, width)
            for name, allowed in [("Super Admin", True), ("Owner", True), ("Admin", True), ("Manager", True),
                                  ("Team Lead", False), ("Member", False), ("Client", False)]:
                role_flow(browser, base, name, allowed)
        server.shutdown()
