"""Run on a local FlowSync Pages build with fictional browser data."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import expect, sync_playwright

from smoke_workflows import Handler


def verify(browser, base, width):
    page = browser.new_page(viewport={"width": width, "height": 770}, reduced_motion="reduce")
    page.set_default_timeout(15000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(base + "projects")
    page.get_by_role("button", name="New Project", exact=True).click()
    project_form = page.get_by_role("dialog", name="Create New Project")
    project_form.get_by_label("Project Name").fill("Template QA project")
    project_form.get_by_role("button", name="Create Project", exact=True).click()
    page.get_by_role("heading", name="Template QA project", exact=True).click()
    page.get_by_role("tab", name="Tasks", exact=True).click()
    scoped_link = page.get_by_role("link", name="Open in Tasks", exact=True)
    href = urlparse(scoped_link.get_attribute("href") or "")
    destination = urlparse(href.fragment) if href.fragment else href
    project = parse_qs(destination.query).get("project", [""])[0]
    assert destination.path.endswith("/tasks") and project and project != "All"
    scoped_link.click()
    # The select can initially contain only All while the project list loads.
    # Keep the exact project assertion, but wait for the options to settle.
    expect(page.get_by_role("combobox", name="Filter by project")).to_have_value(project)
    page.get_by_role("button", name="New Task", exact=True).click()
    form = page.get_by_role("dialog", name="Create New Task")
    form.get_by_role("button", name="More details", exact=True).click()
    choice = form.get_by_label("Start with", exact=True)
    field = form.get_by_label("Task Description", exact=True)
    title = form.get_by_label("Task Title", exact=False)
    priority = form.get_by_label("Priority", exact=True)
    tags = form.get_by_label("Tags", exact=False)
    expect(choice).to_have_value("")
    expect(field).to_have_value("")
    assert form.locator("#task-project").input_value() == project
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert form.evaluate("(form) => form.getBoundingClientRect().left >= 0 && form.getBoundingClientRect().right <= innerWidth")
    for label in ("Review a draft", "Fix a bug", "Plan a handoff"):
        expect(choice.locator("option", has_text=label)).to_have_count(1)

    title.fill("Fix the sample save button")
    priority.select_option("High")
    tags.fill("demo, ui")
    draft = "We already checked the save button on mobile."
    field.fill(draft)
    choice.select_option("bug")
    expect(field).to_have_value(draft)
    before = page.evaluate("JSON.parse(localStorage.getItem('flowsync_local_db_v1')).tasks.length")
    form.get_by_role("button", name="Add starter notes", exact=True).click()
    expect(form.get_by_role("button", name="Starter notes added", exact=True)).to_be_disabled()
    note = field.input_value()
    assert note.startswith(draft + "\n\n")
    assert "How will we check the fix?" in note
    assert page.evaluate("JSON.parse(localStorage.getItem('flowsync_local_db_v1')).tasks.length") == before
    choice.select_option("")
    expect(field).to_have_value(note)
    expect(title).to_have_value("Fix the sample save button")
    expect(priority).to_have_value("High")
    expect(tags).to_have_value("demo, ui")
    field.fill(note + " Try saving the same draft again.")
    form.get_by_role("button", name="Create Task", exact=True).click()
    expect(form).not_to_be_visible()
    expect(page.get_by_role("button", name="Fix the sample save button", exact=True)).to_be_visible()
    page.get_by_role("button", name="Fix the sample save button", exact=True).click()
    item = page.get_by_role("dialog", name="Fix the sample save button")
    expect(item).to_be_visible()
    expect(item.locator("textarea").first).to_have_value(note + " Try saving the same draft again.")
    assert parse_qs(urlparse(page.url).fragment.split("?", 1)[1]).get("task")
    page.reload()
    expect(item).to_be_visible()
    expect(item.locator("textarea").first).to_have_value(note + " Try saving the same draft again.")
    item.get_by_role("button", name="Close", exact=True).click()

    page.get_by_role("button", name="New Task", exact=True).click()
    form.get_by_role("button", name="More details", exact=True).click()
    expect(choice).to_have_value("")
    expect(field).to_have_value("")
    form.get_by_role("button", name="Cancel", exact=True).click()

    # Ensure a genuinely empty assignment list and a deliberately filtered one
    # are explained differently, while the workspace has tasks to choose from.
    page.evaluate("""() => {
        const key = "flowsync_local_db_v1";
        const data = JSON.parse(localStorage.getItem(key));
        data.tasks.forEach((task) => { task.assignee_id = null; });
        localStorage.setItem(key, JSON.stringify(data));
    }""")
    page.goto(base + "tasks?scope=mine")
    page.reload()
    expect(page.get_by_text("No tasks assigned to you yet", exact=True)).to_be_visible()
    page.get_by_placeholder("Search tasks...").fill("inexistent sample search")
    expect(page.get_by_text("No tasks match this view", exact=True)).to_be_visible()
    page.get_by_placeholder("Search tasks...").fill("")
    page.get_by_role("button", name="See all tasks", exact=True).click()
    expect(page.get_by_role("button", name="Fix the sample save button", exact=True)).to_be_visible()
    assert not errors, errors
    print(f"{width}px: no task written before Create, draft preserved, created issue reopens after reload, empty next step works", flush=True)
    page.close()


def main():
    options = argparse.ArgumentParser()
    options.add_argument("--root", required=True)
    options.add_argument("--chromium")
    options.add_argument("--widths", type=int, nargs="+", default=[320, 1024])
    args = options.parse_args()
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root))
    Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(executable_path=args.chromium)
            for width in args.widths:
                verify(browser, f"http://127.0.0.1:{server.server_port}/Flow-sync/#/", width)
            browser.close()
    finally:
        server.shutdown()


if __name__ == "__main__":
    main()
