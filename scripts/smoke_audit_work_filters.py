"""Verify empty search recovery without leaving a board or project task list."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread
from urllib.parse import urlencode

from playwright.sync_api import expect, sync_playwright

from smoke_workflows import Handler


def verify(browser, base, width):
    with browser.new_context(viewport={"width": width, "height": 840}, reduced_motion="reduce") as context:
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.set_default_timeout(12000)
        page.goto(base + "kanban")
        project = page.get_by_role("combobox", name="Select project")
        expect(project).not_to_have_value("")
        project_id = project.input_value()
        views = page.get_by_role("group", name="Board views")
        views.get_by_role("button", name="List", exact=True).click()
        page.get_by_role("button", name="New task", exact=True).click()
        form = page.get_by_role("dialog", name="Create Task", exact=True)
        title = "Filter recovery sample task"
        form.get_by_label("Title", exact=False).fill(title)
        form.get_by_role("button", name="Create Task", exact=True).click()
        expect(form).not_to_be_visible()

        board_search = page.get_by_role("textbox", name="Search board tasks")
        page.get_by_role("button", name="Filter", exact=True).click()
        priority = page.get_by_role("combobox", name="Filter by priority")
        missing = page.get_by_role("status").filter(has_text="No matching tasks")
        for view in ("Board", "List", "Calendar", "Timeline"):
            control = views.get_by_role("button", name=view, exact=True)
            control.click()
            priority.select_option("Urgent")
            board_search.fill("no-such-task-5981")
            expect(missing).to_be_visible()
            page.get_by_role("button", name="Clear search and filters", exact=True).click()
            expect(board_search).to_have_value("")
            expect(priority).to_have_value("all")
            expect(project).to_have_value(project_id)
            expect(control).to_have_attribute("aria-pressed", "true")
            expect(missing).to_have_count(0)
            if view == "Calendar":
                for weekday in ("Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"):
                    label = page.get_by_text(weekday, exact=True)
                    assert label.evaluate("""(cell) => {
                        const range = document.createRange();
                        range.selectNodeContents(cell);
                        const text = range.getBoundingClientRect();
                        const box = cell.getBoundingClientRect();
                        return text.left >= box.left && text.right <= box.right
                            && Math.abs((text.left - box.left) - (box.right - text.right)) <= 1;
                    }"""), weekday

        query = urlencode({"project": project_id, "view": "grid"})
        page.goto(base + "tasks?" + query)
        task = page.get_by_role("button", name=title, exact=True)
        expect(task).to_be_visible()
        task_search = page.get_by_role("textbox", name="Search tasks", exact=True)
        task_search.fill("no-such-task-5981")
        expect(page.get_by_text("No tasks match this view", exact=True)).to_be_visible()
        page.get_by_role("button", name="Clear search and filters", exact=True).click()
        expect(task_search).to_have_value("")
        expect(task).to_be_visible()
        expect(page.get_by_role("combobox", name="Filter by project")).to_have_value(project_id)
        expect(page.get_by_role("button", name="Grid", exact=True)).to_have_attribute("aria-pressed", "true")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert not errors, errors
        print(f"{width}px: search and filters reset in all board views and Tasks without losing project or view", flush=True)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--root", required=True)
    cli.add_argument("--chromium")
    args = cli.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as playwright:
                with playwright.chromium.launch(executable_path=args.chromium) as browser:
                    for width in (320, 390, 1440):
                        verify(browser, f"http://127.0.0.1:{server.server_port}/Flow-sync/#/", width)
        finally:
            server.shutdown()
