"""Run the complete first-project lifecycle on a local FlowSync Pages demo."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread
from urllib.parse import parse_qs, urlencode, urlparse

from playwright.sync_api import expect, sync_playwright

from smoke_workflows import Handler

PROJECT = "Sample lifecycle project"
TASK = "Prepare project handoff"
MEMBER = "Sarah Khan"
COMMENT = "The sample review file is ready to inspect."
ATTACHMENT = "handoff-qa.txt"
ATTACHMENT_BODY = b"Fictional project lifecycle evidence"


def persisted_projects(page):
    return page.evaluate("JSON.parse(localStorage.getItem('flowsync_local_db_v1')).projects.length")


def exercise(browser, base, width):
    with browser.new_context(viewport={"width": width, "height": 850}, locale="en-US",
                             reduced_motion="reduce", accept_downloads=True) as context:
        page = context.new_page()
        page.set_default_timeout(10000)
        page_errors = []
        page.on("pageerror", lambda error: page_errors.append(str(error)))
        page.goto(base + "projects")
        expect(page.get_by_role("heading", name="Projects", exact=True)).to_be_visible()
        # Begin with no projects while keeping the sample roster. This affects
        # only our disposable browser, never the checked-in or live workspace.
        page.evaluate("""() => {
          const key = 'flowsync_local_db_v1';
          const data = JSON.parse(localStorage.getItem(key));
          data.projects = [];
          data.project_members = [];
          data.tasks = [];
          localStorage.setItem(key, JSON.stringify(data));
        }""")
        page.reload()
        page.get_by_role("button", name="New Project", exact=True).click()
        create = page.get_by_role("dialog", name="Create New Project", exact=True)
        create.get_by_role("button", name="Create Project", exact=True).click()
        expect(create.get_by_role("alert")).to_have_text("Project name is required")
        expect(create).to_be_visible()
        assert persisted_projects(page) == 0
        create.get_by_label("Project Name").fill(PROJECT)
        create.get_by_label("Start Date", exact=True).fill("2099-01-10")
        create.get_by_label("Due Date", exact=True).fill("2099-01-09")
        create.get_by_role("button", name="Create Project", exact=True).click()
        expect(create.get_by_role("alert")).to_have_text("The due date cannot be before the start date.")
        expect(create).to_be_visible()
        assert persisted_projects(page) == 0
        create.get_by_label("Due Date", exact=True).fill("2099-01-20")
        create.get_by_label("Project Status", exact=True).select_option("Active")
        create.get_by_label("Project Description", exact=True).fill("A fictional brief for the complete journey.")
        create.get_by_label("Assign Team Members", exact=True).fill(MEMBER)
        create.get_by_role("checkbox", name=MEMBER, exact=False).check()
        expect(create.get_by_text("1 selected", exact=True)).to_be_visible()
        create.get_by_role("button", name="Create Project", exact=True).click()
        expect(create).not_to_be_visible()
        page.get_by_role("heading", name=PROJECT, exact=True).click()
        project = page.get_by_role("dialog", name=PROJECT, exact=True)
        project_url = page.url
        project_id = parse_qs(urlparse(project_url).fragment.split("?", 1)[1])["project"][0]
        assert persisted_projects(page) == 1
        expect(project.get_by_text("A fictional brief for the complete journey.", exact=True)).to_be_visible()
        project.get_by_role("tab", name="Members", exact=True).click()
        expect(project.get_by_role("listitem").filter(has_text=MEMBER)).to_have_count(1)
        project.get_by_role("tab", name="Tasks", exact=True).click()
        project.get_by_role("link", name="Open in Tasks", exact=True).click()

        expect(page.get_by_label("Filter by project")).to_have_value(project_id)
        page.get_by_role("button", name="New Task", exact=True).click()
        task_form = page.get_by_role("dialog", name="Create New Task", exact=True)
        expect(task_form.locator("#task-project")).to_have_value(project_id)
        task_form.get_by_label("Task Title").fill(TASK)
        task_form.get_by_role("button", name="More details", exact=True).click()
        task_form.get_by_label("Due Date", exact=True).fill("2099-01-17")
        task_form.get_by_label("Assignee", exact=True).select_option(label=MEMBER)
        task_form.get_by_role("button", name="Create Task", exact=True).click()
        expect(task_form).not_to_be_visible()
        page.get_by_role("button", name=TASK, exact=True).click()
        task = page.get_by_role("dialog", name=TASK, exact=True)
        task_url = page.url
        task_id = parse_qs(urlparse(task_url).fragment.split("?", 1)[1])["task"][0]
        expect(task.locator('input[type="date"]')).to_have_value("2099-01-17")
        expect(task.locator("select option:checked").filter(has_text=MEMBER)).to_have_count(1)
        task.get_by_role("button", name="Start work", exact=True).click()
        expect(task.get_by_role("button", name="Send to review", exact=True)).to_be_enabled()
        task.locator('input[type="file"]').set_input_files(
            {"name": ATTACHMENT, "mimeType": "text/plain", "buffer": ATTACHMENT_BODY}
        )
        expect(task.get_by_role("button", name="Download " + ATTACHMENT, exact=True)).to_be_visible()
        if width < 768:
            task.get_by_role("button", name="Activity & comments", exact=True).click()
        task.get_by_placeholder("Write a comment...").fill(COMMENT)
        task.get_by_role("button", name="Post comment", exact=True).click()
        expect(task.get_by_text(COMMENT, exact=True)).to_be_visible()
        task.get_by_role("button", name="Send to review", exact=True).click()
        expect(task.get_by_role("button", name="Mark done", exact=True)).to_be_enabled()

        page.goto(base + "tasks?" + urlencode({"project": project_id, "scope": "review"}))
        page.get_by_role("button", name=TASK, exact=True).click()
        assert parse_qs(urlparse(page.url).fragment.split("?", 1)[1])["task"] == [task_id]
        expect(task.get_by_role("button", name="Send back", exact=True)).to_be_enabled()
        with page.expect_download() as downloaded:
            task.get_by_role("button", name="Download " + ATTACHMENT, exact=True).click()
        assert downloaded.value.path().read_bytes() == ATTACHMENT_BODY
        task.get_by_role("button", name="Send back", exact=True).click()
        task.get_by_role("button", name="Send to review", exact=True).click()
        task.get_by_role("button", name="Mark done", exact=True).click()
        expect(task.get_by_role("button", name="Reopen task", exact=True)).to_be_enabled()
        task.get_by_role("button", name="Close", exact=True).click()
        expect(page.get_by_text("Nothing waiting for review", exact=True)).to_be_visible()

        page.goto(project_url)
        expect(project.get_by_text("100%", exact=True)).to_be_visible()
        expect(project.get_by_text("1 of 1 tasks done", exact=True)).to_be_visible()
        project.get_by_role("button", name="Edit project", exact=True).click()
        edit = page.get_by_role("dialog", name="Edit Project", exact=True)
        edit.get_by_label("Project Status", exact=True).select_option("Completed")
        edit.get_by_role("button", name="Save Changes", exact=True).click()
        expect(edit).not_to_be_visible()
        page.goto(project_url)
        page.reload()
        expect(project.get_by_text("Completed", exact=True).first).to_be_visible()
        expect(project.get_by_text("100%", exact=True)).to_be_visible()
        project.get_by_role("tab", name="Members", exact=True).click()
        expect(project.get_by_role("listitem").filter(has_text=MEMBER)).to_have_count(1)

        page.goto(task_url)
        page.reload()
        expect(task.get_by_role("button", name="Reopen task", exact=True)).to_be_enabled()
        expect(task.locator('input[type="date"]')).to_have_value("2099-01-17")
        expect(task.get_by_role("button", name="Download " + ATTACHMENT, exact=True)).to_be_visible()
        if width < 768:
            task.get_by_role("button", name="Activity & comments", exact=True).click()
        expect(task.get_by_text(COMMENT, exact=True)).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert not page_errors, page_errors
    print(f"{width}px: blank → validate → project & member → assigned task with due date → attachment/comment → review and send-back → done → close project at 100% → exact links and reload PASS", flush=True)


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("--root", required=True)
    cli.add_argument("--chromium")
    cli.add_argument("--widths", type=int, nargs="+", default=[390, 1440])
    args = cli.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as p:
                with p.chromium.launch(executable_path=args.chromium) as browser:
                    for width in args.widths:
                        exercise(browser, f"http://127.0.0.1:{server.server_port}/Flow-sync/#/", width)
        finally:
            server.shutdown()
