"""Verify the narrow default Tasks form, locked project and optional detail draft."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright

from smoke_project_task_create import exercise as existing_project
from smoke_task_templates import verify as existing_templates
from smoke_workflows import Handler


def verify(browser, base, width):
    with browser.new_context(viewport={"width": width, "height": 800}, reduced_motion="reduce") as context:
        page = context.new_page()
        form = page.get_by_role("dialog", name="Create New Task", exact=True)
        title = form.get_by_label("Task Title")
        more = form.get_by_role("button", name="More details", exact=True)
        description = form.get_by_label("Task Description", exact=True)
        project = form.locator("#task-project")
        page.goto(base + "tasks")
        page.get_by_role("button", name="New Task", exact=True).click()
        expect(title).to_be_focused()
        expect(project).to_have_value("")
        expect(description).to_be_hidden()
        expect(more).to_have_attribute("aria-expanded", "false")
        form.get_by_role("button", name="Cancel", exact=True).click()

        page.goto(base + "projects")
        page.get_by_role("button", name="New Project", exact=True).click()
        project_form = page.get_by_role("dialog", name="Create New Project")
        project_form.get_by_label("Project Name").fill("Quick task fixture")
        project_form.get_by_role("button", name="Create Project", exact=True).click()
        page.get_by_role("heading", name="Quick task fixture", exact=True).click()
        page.get_by_role("link", name="Open project workspace", exact=True).click()
        page.get_by_role("link", name="Create first or next task", exact=True).click()
        expect(title).to_be_focused()
        expect(project).to_be_disabled()
        assert project.input_value()
        expect(description).to_be_hidden()
        expect(form.get_by_role("button", name="Create Task", exact=True)).to_be_in_viewport()

        title.fill("Quick keyboard task")
        # Put extra submissions in the very same keydown turn, before React renders busy state.
        title.evaluate("""input => input.addEventListener('keydown', event => {
            if (event.key === 'Enter') {
                input.form.requestSubmit();
                input.form.requestSubmit();
            }
        }, { once: true })""")
        title.press("Enter")
        detail = page.get_by_role("dialog", name="Quick keyboard task", exact=True)
        expect(detail).to_be_visible()
        rows = page.evaluate("""() => JSON.parse(localStorage.getItem('flowsync_local_db_v1')).tasks
            .filter(row => row.title === 'Quick keyboard task')""")
        assert len(rows) == 1 and rows[0]["status"] == "To Do" and rows[0]["priority"] == "Medium", rows
        expect(page).to_have_url(base + "tasks?project=" + rows[0]["project_id"] + "&task=" + rows[0]["id"] + "&from=project")

        detail.get_by_role("button", name="Close", exact=True).click()
        page.get_by_role("link", name="Back to project", exact=True).click()
        page.goto(base + "tasks?project=" + rows[0]["project_id"] + "&new=1&from=project&projectFocus=review")
        expect(title).to_be_focused()
        title.fill("Optional draft")
        more.click()
        description.fill("Keep this text when collapsing")
        form.get_by_label("Priority", exact=True).select_option("High")
        form.get_by_role("button", name="Fewer details", exact=True).click()
        expect(description).to_be_hidden()
        expect(title).to_have_value("Optional draft")
        more.click()
        expect(description).to_have_value("Keep this text when collapsing")
        expect(form.get_by_label("Priority", exact=True)).to_have_value("High")
        form.get_by_role("button", name="Cancel", exact=True).click()
        expect(page.get_by_role("heading", name="Project tasks", exact=True)).to_be_visible()
        expect(page).to_have_url(base + "projects/" + rows[0]["project_id"] + "?tab=tasks&focus=review")
        page.goto(base + "tasks?project=" + rows[0]["project_id"] + "&task=" + rows[0]["id"] + "&from=project&projectFocus=https%3A%2F%2Fexample.com")
        expect(detail).to_be_visible()
        detail.get_by_role("button", name="Close", exact=True).click()
        expect(page.get_by_role("link", name="Back to project", exact=True)).to_have_attribute("href", "#/projects/" + rows[0]["project_id"] + "?tab=tasks")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        print(f"{width}px: focus, explicit eligible project, locked scope, Enter once, defaults, draft and return PASS", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", required=True)
    parser.add_argument("--chromium")
    parser.add_argument("--existing", action="store_true")
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{server.server_port}/Flow-sync/#/"
        with sync_playwright() as p, p.chromium.launch(executable_path=args.chromium) as browser:
            for width in (320, 390, 1440):
                verify(browser, base, width)
                if args.existing and width != 320:
                    existing_project(browser, base, width)
                    existing_templates(browser, base, width)
        server.shutdown()
