"""Verify linked Project details and task layouts in the Pages scale demo."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import sync_playwright, expect
from smoke_account_tools import open_account_tool

from smoke_workflows import Handler


def run(browser, base, width):
    page = browser.new_page(viewport={"width": width, "height": 850}, reduced_motion="reduce")
    page.set_default_timeout(15000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(base + "dashboard")
    if width < 1024:
        page.get_by_role("button", name="Open workspace navigation").click()
    open_account_tool(page, "Scale demo")
    scale = page.get_by_role("dialog", name="Explore a scale demo")
    scale.get_by_text("1,000 people", exact=False).click()
    scale.get_by_role("button", name="Open sample workspace", exact=True).click()

    page.get_by_role("heading", name="Atlas Launch", exact=True).first.click()
    project = page.get_by_role("dialog", name="Atlas Launch")
    expect(project.get_by_role("heading", name="Project brief", exact=True)).to_be_visible()
    expect(project.get_by_text("Created by", exact=True)).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    project_url = page.url
    assert parse_qs(urlparse(project_url).fragment.split("?", 1)[1]).get("project")
    page.reload()
    expect(project).to_be_visible()

    project.get_by_role("button", name="Edit project", exact=True).click()
    edit = page.get_by_role("dialog", name="Edit Project", exact=True)
    edit.get_by_label("Start Date").fill("2026-05-01")
    edit.get_by_label("Due Date").fill("2026-05-02")
    edit.get_by_label("Project Description").fill("Atlas scope notes after review.")
    edit.get_by_placeholder("Find team members by name or email").fill("Mira Vale")
    expect(edit.get_by_text("Mira Vale", exact=True)).to_be_visible()
    edit.get_by_role("button", name="Save Changes", exact=True).click()
    expect(project.get_by_text("Atlas scope notes after review.", exact=True)).to_be_visible()
    page.reload()
    expect(project.get_by_text("Atlas scope notes after review.", exact=True)).to_be_visible()
    expect(project.get_by_text("May 1, 2026", exact=True)).to_be_visible()

    project.get_by_role("tab", name="Tasks", exact=True).click()
    project.get_by_role("textbox", name="Search this project's tasks").fill("Verify mobile handoff")
    project.get_by_role("link", name="Atlas: Verify mobile handoff", exact=True).click()
    task = page.get_by_role("dialog", name="Atlas: Verify mobile handoff")
    expect(task).to_be_visible()
    page.go_back()
    expect(project).to_be_visible()

    project.get_by_role("tab", name="Members", exact=True).click()
    expect(project.get_by_role("textbox", name="Find a member to add")).to_be_visible()
    page.goto(base + "projects?project=missing-project")
    expect(page.get_by_text("This project is unavailable in your current workspace or role.")).to_be_visible()
    expect(page.get_by_role("dialog")).to_have_count(0)

    page.goto(base + "tasks")
    expect(page.get_by_text("Showing 30 of 600 tasks", exact=True)).to_be_visible()
    chooser = page.get_by_role("group", name="Task layout")
    expect(chooser.get_by_role("button", name="List", exact=True)).to_have_attribute("aria-pressed", "true")
    chooser.get_by_role("button", name="Grid", exact=True).click()
    expect(page.locator("[data-task-layout=grid]")).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.get_by_role("button", name="Show more tasks", exact=True).click()
    expect(page.get_by_text("Showing 60 of 600 tasks", exact=True)).to_be_visible()
    page.get_by_placeholder("Search tasks...").fill("Atlas: Verify mobile handoff")
    expect(page.get_by_text("1 task", exact=True)).to_be_visible()
    page.get_by_role("button", name="Atlas: Verify mobile handoff", exact=True).click()
    expect(task).to_be_visible()
    task.get_by_role("button", name="Close", exact=True).click()
    page.reload()
    expect(chooser.get_by_role("button", name="Grid", exact=True)).to_have_attribute("aria-pressed", "true")
    page.goto(base + "tasks?scope=mine")
    expect(page.get_by_role("heading", name="My Tasks", exact=True)).to_be_visible()
    expect(chooser.get_by_role("button", name="Grid", exact=True)).to_have_attribute("aria-pressed", "true")
    chooser.get_by_role("button", name="List", exact=True).click()
    expect(page.locator("[data-task-layout=list]")).to_be_visible()
    assert "scope=mine" in page.url and "view=list" in page.url
    assert not errors, errors
    page.close()
    print(f"{width}px: project link and reload, edit persistence, task/member handoff, grid/list, search and incremental tasks passed", flush=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", required=True)
    parser.add_argument("--chromium")
    parser.add_argument("--widths", nargs="+", type=int, default=[390, 768, 1440])
    args = parser.parse_args()
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root))
    Thread(target=server.serve_forever, daemon=True).start()
    try:
        base = f"http://127.0.0.1:{server.server_port}/Flow-sync/#/"
        with sync_playwright() as play:
            browser = play.chromium.launch(executable_path=args.chromium)
            for width in args.widths:
                run(browser, base, width)
            browser.close()
    finally:
        server.shutdown()


if __name__ == "__main__":
    main()
