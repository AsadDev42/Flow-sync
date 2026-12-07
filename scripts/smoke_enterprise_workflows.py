"""Check project handoffs and contextual task creation using disposable demo records."""
import argparse
import re
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright

from smoke_workflows import Handler


def verify(browser, base, width):
    with browser.new_context(viewport={"width": width, "height": 850}, timezone_id="Asia/Karachi",
                             locale="en-US", reduced_motion="reduce") as context:
        page = context.new_page()
        page.set_default_timeout(15000)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(base + "kanban")
        project = page.get_by_role("combobox", name="Select project")
        expect(project).not_to_have_value("")
        project_id = project.input_value()
        project_name = project.locator("option:checked").text_content()
        views = page.get_by_role("group", name="Board views")
        views.get_by_role("button", name="List", exact=True).click()
        new_task = page.get_by_role("button", name="New task", exact=True)
        new_task.click()
        board_form = page.get_by_role("dialog", name="Create Task", exact=True)
        plain = "Test item without a date"
        board_form.get_by_label("Title", exact=False).fill(plain)
        board_form.get_by_role("button", name="Create Task", exact=True).click()
        expect(board_form).to_be_hidden()

        date = page.evaluate("""() => {
            const d = new Date();
            return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
        }""")
        views.get_by_role("button", name="Calendar", exact=True).click()
        day = page.locator(f'[data-board-day="{date}"]')
        date_add = day.get_by_role("button", name=re.compile(r"^Add task due "))
        date_add.click()
        expect(board_form.get_by_label("Due date", exact=True)).to_have_value(date)
        board_form.get_by_label("Stage", exact=True).select_option(label="In Progress")
        board_form.get_by_label("Priority", exact=True).select_option("High")
        board_form.get_by_label("Tags", exact=False).fill("Delivery Ready")
        title = "Test calendar milestone handoff"
        task_title = board_form.get_by_label("Title", exact=False)
        task_title.fill(title)
        task_title.evaluate("""input => input.addEventListener('keydown', event => {
            if (event.key === 'Enter') {
                input.form.requestSubmit();
                input.form.requestSubmit();
            }
        }, {once: true})""")
        task_title.press("Enter")
        expect(board_form).to_be_hidden()
        expect(day.get_by_role("button", name=title, exact=True)).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")

        views.get_by_role("button", name="List", exact=True).click()
        saved = page.get_by_role("row").filter(has_text=title)
        expect(saved).to_contain_text("In Progress")
        filter_button = page.get_by_role("button", name=re.compile(r"^Filter(?: \(\d+\))?$"))
        filter_button.click()
        due = page.get_by_role("combobox", name="Filter board by due date")
        tag = page.get_by_role("combobox", name="Filter board by tag")
        due.select_option("today")
        tag.select_option(label="Delivery Ready")
        expect(saved).to_be_visible()
        expect(page.get_by_role("row").filter(has_text=plain)).to_have_count(0)
        page.get_by_role("combobox", name="Filter by priority").select_option("High")
        new_task.click()
        expect(board_form.get_by_label("Due date", exact=True)).to_have_value(date)
        expect(board_form.get_by_label("Priority", exact=True)).to_have_value("High")
        expect(board_form.get_by_label("Tags", exact=False)).to_have_value("Delivery Ready")
        board_form.get_by_role("button", name="Cancel", exact=True).click()
        board_search = page.get_by_role("textbox", name="Search board tasks")
        board_search.fill("delivery ready")
        expect(saved).to_be_visible()
        board_search.fill("")
        page.reload()
        views.get_by_role("button", name="List", exact=True).click()
        expect(saved).to_have_count(1)
        expect(saved).to_contain_text("In Progress")

        page.goto(base + "tasks?project=" + project_id)
        new_task = page.get_by_role("button", name="New Task", exact=True)
        page.get_by_role("combobox", name="Filter by due date").select_option("today")
        page.get_by_role("button", name=re.compile(r"^Filters")).click()
        page.get_by_role("combobox", name="Filter by status").select_option("In Progress")
        page.get_by_role("combobox", name="Filter by priority").select_option("High")
        new_task.click()
        task_form = page.get_by_role("dialog", name="Create New Task", exact=True)
        expect(task_form.get_by_label("Project", exact=False)).to_have_value(project_id)
        expect(task_form.get_by_label("Due Date", exact=True)).to_have_value(date)
        expect(task_form.get_by_label("Priority", exact=True)).to_have_value("High")
        expect(task_form.get_by_label("Status", exact=True)).to_have_value("In Progress")
        task_form.get_by_label("Task Title", exact=False).fill("A draft that keeps explicit edits")
        task_form.get_by_label("Priority", exact=True).select_option("Urgent")
        task_form.get_by_role("button", name="Cancel", exact=True).click()
        new_task.click()
        expect(task_form.get_by_label("Task Title", exact=False)).to_have_value("A draft that keeps explicit edits")
        expect(task_form.get_by_label("Priority", exact=True)).to_have_value("Urgent")
        task_form.get_by_role("button", name="Cancel", exact=True).click()

        if browser.browser_type.name == "chromium":
            context.grant_permissions(["clipboard-read", "clipboard-write"])
        page.goto(base + "projects?project=" + project_id)
        project_detail = page.get_by_role("dialog", name=project_name, exact=True)
        expect(project_detail).to_be_visible()
        if browser.browser_type.name == "chromium":
            project_detail.get_by_role("button", name="Copy project link", exact=True).click()
            copied = page.evaluate("navigator.clipboard.readText()")
            assert copied == base + "projects/" + project_id, copied
        project_detail.get_by_role("tab", name="Tasks", exact=True).click()
        project_detail.get_by_role("link", name="New task", exact=True).click()
        expect(task_form.get_by_label("Project", exact=False)).to_have_value(project_id)
        expect(task_form.get_by_label("Project", exact=False)).to_be_disabled()
        task_form.get_by_role("button", name="Cancel", exact=True).click()
        expect(page.get_by_role("heading", name=project_name, level=1, exact=True)).to_be_visible()
        expect(page.get_by_role("tab", name=re.compile(r"^Tasks")).first).to_have_attribute("aria-selected", "true")
        page.get_by_role("tab", name="Overview", exact=True).click()
        deadlines = page.get_by_role("region", name="Upcoming deadlines")
        deadline = deadlines.get_by_role("link", name=re.compile(re.escape(title)))
        expect(deadline).to_be_visible()
        expect(deadlines.get_by_role("link", name=re.compile(re.escape(plain)))).to_have_count(0)
        date_label = page.evaluate("() => new Date().toLocaleDateString(undefined, {dateStyle: 'medium'})")
        expect(deadline).to_contain_text(date_label)
        deadline.click()
        expect(page.get_by_role("dialog", name=title, exact=True)).to_be_visible()
        assert not errors, errors
        print(f"{width}px: Board date/stage/filter/keyboard; task drafts; project copy, locked create and real deadline links", flush=True)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--root", required=True)
    cli.add_argument("--executable")
    cli.add_argument("--engine", choices=("chromium", "webkit", "firefox"), default="chromium")
    args = cli.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as playwright:
                with getattr(playwright, args.engine).launch(executable_path=args.executable) as browser:
                    for width in (390, 1440):
                        verify(browser, f"http://127.0.0.1:{server.server_port}/Flow-sync/#/", width)
        finally:
            server.shutdown()
