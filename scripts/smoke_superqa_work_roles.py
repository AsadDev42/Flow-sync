"""Replay task role and interaction checks in an isolated Pages demo."""
import argparse
import re
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from smoke_account_tools import open_account_tool
from smoke_workflows import Handler

TASK = "Atlas: Verify mobile handoff"
PROJECT = "Atlas Launch"


def check(browser, base, width):
    with browser.new_context(viewport={"width": width, "height": 850}, reduced_motion="reduce") as ctx:
        page = ctx.new_page()
        page.set_default_timeout(12000)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(base + "dashboard")
        expect(page.get_by_role("heading", name="Start here", exact=True)).to_be_visible()
        open_account_tool(page, "Scale demo")
        demo = page.get_by_role("dialog", name="Explore a scale demo")
        demo.get_by_text("300 people", exact=False).click()
        demo.get_by_role("button", name="Open sample workspace", exact=True).click()
        expect(page.get_by_role("heading", name=PROJECT, exact=True)).to_be_visible()

        page.goto(base + "projects/sd300_p0?tab=members")
        page.get_by_role("combobox", name="Add project member", exact=True).select_option(label="Asad Farooq")
        page.get_by_role("button", name="Add member", exact=True).click()
        expect(page.get_by_role("button", name="Remove Asad Farooq from project", exact=True)).to_be_visible()
        page.goto(base + "kanban?project=sd300_p0")
        page.get_by_test_id("kanban-card").get_by_role("button", name=TASK, exact=True).click()
        sheet = page.get_by_role("dialog", name=TASK, exact=True)
        sheet.get_by_label("Assignee", exact=True).select_option(label="Asad Farooq")
        expect(sheet.get_by_label("Assignee", exact=True).locator("option:checked")).to_have_text("Asad Farooq")
        edited = TASK + " QA rename"
        sheet.get_by_role("textbox", name="Task title", exact=True).fill(edited)
        sheet = page.get_by_role("dialog", name=edited, exact=True)
        sheet.get_by_role("button", name="Close", exact=True).click()
        expect(sheet).to_be_hidden()
        page.reload()
        expect(page.get_by_test_id("kanban-card").get_by_role("button", name=edited, exact=True)).to_be_visible()

        for role in ("Owner", "Manager", "Member", "Client"):
            page.goto(base + "dashboard")
            open_account_tool(page, "Workspace guide")
            picker = page.get_by_role("combobox", name="Preview a demo role")
            picker.select_option(role)
            if picker.is_visible() and width >= 1024:
                picker.press("Escape")
            expect(picker).to_be_hidden()
            if role == "Client":
                page.get_by_role("button", name="Customize dashboard", exact=True).click()
                option = page.get_by_role("menuitemcheckbox", name="Assigned tasks", exact=True)
                if option.get_attribute("aria-checked") != "true":
                    option.click()
                if option.is_visible():
                    page.keyboard.press("Escape")
            widget = page.get_by_role("heading", name="Assigned tasks", exact=True).locator("../..")
            expect(widget.get_by_role("link", name=re.compile(re.escape(edited)))).to_be_visible()
            can_edit, can_delete = role != "Client", role in ("Owner", "Manager")
            expect(widget.get_by_role("button", name=f"Complete {edited}", exact=True)).to_have_count(int(can_edit))

            page.goto(base + "projects?project=sd300_p0")
            project = page.get_by_role("dialog", name=PROJECT, exact=True)
            expect(project.get_by_role("progressbar", name=PROJECT + " progress")).to_be_visible()
            expect(project.get_by_role("button", name="Edit project")).to_have_count(int(can_delete))

            page.goto(base + "kanban?project=sd300_p0")
            page.get_by_test_id("kanban-card").get_by_role("button", name=edited, exact=True).click()
            sheet = page.get_by_role("dialog", name=edited, exact=True)
            title = sheet.get_by_role("textbox", name="Task title", exact=True)
            if can_edit:
                expect(title).to_be_editable()
                sheet.get_by_role("button", name="Task options", exact=True).click()
                expect(page.get_by_role("menuitem", name="Duplicate", exact=True)).to_be_visible()
                expect(page.get_by_role("menuitem", name="Delete", exact=True)).to_have_count(int(can_delete))
                page.keyboard.press("Escape")
                expect(page.get_by_role("menu")).to_be_hidden()
            else:
                expect(title).not_to_be_editable()
                expect(sheet.get_by_label("Priority", exact=True)).to_be_disabled()
                expect(sheet.get_by_role("button", name="Add dependency", exact=True)).to_have_count(0)
                expect(sheet.get_by_role("button", name="Task options", exact=True)).to_have_count(0)
                if width < 768:
                    sheet.get_by_role("button", name="Activity & comments", exact=True).click()
                expect(sheet.get_by_placeholder("Write a comment...")).to_be_visible()

            page.goto(base + "tasks?project=sd300_p0&view=grid")
            search = page.get_by_role("textbox", name="Search tasks", exact=True)
            search.fill(edited)
            task = page.get_by_role("button", name=edited, exact=True)
            expect(task).to_be_visible()
            expect(page.get_by_role("button", name="Mark task as Done", exact=True)).to_have_count(int(can_edit))
            page.get_by_role("button", name=f"Actions for {edited}", exact=True).click()
            expect(page.get_by_role("menuitem", name="Edit Task", exact=True)).to_have_count(int(can_edit))
            expect(page.get_by_role("menuitem", name="Delete", exact=True)).to_have_count(int(can_delete))
            page.keyboard.press("Escape")
            task.press("Enter")
            expect(page.get_by_role("dialog", name=edited, exact=True)).to_be_visible()
            page.keyboard.press("Escape")
            expect(page.get_by_role("dialog", name=edited, exact=True)).to_be_hidden()
            expect(task).to_be_focused()
            if role == "Owner":
                page.goto(base + "tasks?project=sd300_p0&scope=review&view=grid&task=sd300_t0")
                expect(page.get_by_role("dialog", name=edited, exact=True)).to_be_visible()
                page.keyboard.press("Escape")
                expect(search).to_be_focused()
            print(f"{width}px {role}: Dashboard, Projects, Board, Tasks and focus PASS", flush=True)
        assert not errors, errors


if __name__ == "__main__":
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("--root", required=True)
    args.add_argument("--executable")
    args.add_argument("--width", type=int, action="append")
    opts = args.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=opts.root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as p, p.chromium.launch(executable_path=opts.executable) as browser:
                for width in opts.width or (390, 1440):
                    check(browser, f"http://127.0.0.1:{server.server_port}/Flow-sync/#/", width)
        finally:
            server.shutdown()
