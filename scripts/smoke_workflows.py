"""Repeat FlowSync's sample-data task workflow against a local Pages build.

Requires Python Playwright and Chromium. Run after building the Pages demo:
python scripts/smoke_workflows.py --root /tmp/flow-preview --loops 3
The directory must contain Flow-sync/index.html. Tests use isolated browsers.
"""
import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import parse_qs, urlencode, urlparse

from playwright.sync_api import expect, sync_playwright


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


def exercise(page, base, width, iteration, screenshots):
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(base + "projects")
    page.get_by_role("button", name="New Project", exact=True).click()
    project = page.get_by_role("dialog", name="Create New Project")
    project.get_by_label("Project Name").fill("Sample workflow project")
    project.get_by_role("button", name="Create Project", exact=True).click()
    page.goto(base + "dashboard")
    project_health = page.get_by_role("heading", name="Project Health", exact=True).locator("xpath=../..")
    exact_link = project_health.get_by_role("link").filter(has_text="Sample workflow project")
    href = urlparse(exact_link.get_attribute("href") or "")
    target = urlparse(href.fragment) if href.fragment else href
    project_id = parse_qs(target.query).get("project", [""])[0]
    assert project_id and project_id != "All"
    exact_link.click()
    expect(page).to_have_url(base + "projects?" + urlencode({"project": project_id}))
    page.get_by_role("tab", name="Tasks", exact=True).click()
    scoped_link = page.get_by_role("link", name="Open in Tasks", exact=True)
    href = urlparse(scoped_link.get_attribute("href") or "")
    target = urlparse(href.fragment) if href.fragment else href
    assert target.path.endswith("/tasks") and parse_qs(target.query).get("project") == [project_id]
    scoped_link.click()
    # The options initially show All while the workspace's projects are loading.
    expect(page.get_by_role("combobox", name="Filter by project")).to_have_value(project_id)
    page.get_by_role("button", name="New Task", exact=True).click()
    create = page.get_by_role("dialog", name="Create New Task")
    expect(create.locator("#task-project")).to_have_value(project_id)
    create.get_by_label("Task Title").fill("Prepare sample hand-off")
    create.get_by_role("button", name="Create Task", exact=True).click()
    page.get_by_role("button", name="Prepare sample hand-off", exact=True).click()
    task = page.get_by_role("dialog", name="Prepare sample hand-off")
    task.get_by_role("button", name="Start work", exact=True).click()
    task.get_by_role("button", name="Send to review", exact=True).wait_for()
    task.locator('input[type="file"]').set_input_files(
        {"name": "sample-review.txt", "mimeType": "text/plain", "buffer": b"Test hand-off evidence"}
    )
    task.get_by_role("button", name="Download sample-review.txt", exact=True).wait_for()
    if width < 768:
        task.get_by_role("button", name="Activity & comments", exact=True).click()
    task.get_by_placeholder("Write a comment...").fill("Sample draft is ready for review.")
    task.get_by_role("button", name="Post comment", exact=True).click()
    task.get_by_text("Sample draft is ready for review.", exact=True).wait_for()
    task.get_by_role("button", name="Send to review", exact=True).click()
    task.get_by_role("button", name="Mark done", exact=True).wait_for()
    task.get_by_role("button", name="Close", exact=True).click()

    queue = base + "tasks?" + urlencode({"project": project_id, "scope": "review"})
    page.goto(queue)
    page.get_by_role("button", name="Review queue", exact=True).wait_for()
    assert page.get_by_role("button", name="Review queue", exact=True).get_attribute("aria-pressed") == "true"
    if screenshots and iteration == 0:
        page.screenshot(path=str(screenshots / f"tasks-{width}.png"), full_page=True)
    page.get_by_role("button", name="Prepare sample hand-off", exact=True).click()
    task = page.get_by_role("dialog", name="Prepare sample hand-off")
    if screenshots and iteration == 0:
        page.screenshot(path=str(screenshots / f"review-{width}.png"), full_page=True)
    with page.expect_download() as download:
        task.get_by_role("button", name="Download sample-review.txt", exact=True).click()
    assert download.value.path().read_bytes() == b"Test hand-off evidence"
    task.get_by_role("button", name="Send back", exact=True).click()
    task.get_by_role("button", name="Send to review", exact=True).click()
    task.get_by_role("button", name="Mark done", exact=True).click()
    task.get_by_role("button", name="Reopen task", exact=True).wait_for()
    task.get_by_role("button", name="Close", exact=True).click()
    page.get_by_text("Nothing waiting for review", exact=True).wait_for()
    page.reload()
    page.get_by_text("Nothing waiting for review", exact=True).wait_for()
    page.get_by_role("link", name="Task board", exact=True).click()
    done = page.get_by_role("heading", name="Done", exact=True).locator("xpath=../../..")
    done.get_by_text("Prepare sample hand-off", exact=True).wait_for()
    assert page.evaluate("document.documentElement.scrollWidth === innerWidth")
    assert not errors, errors
    print(f"{width}px pass {iteration + 1}: project → task → attachment and comment → review → send back → done → board/reload", flush=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", required=True)
    parser.add_argument("--loops", type=int, default=3)
    parser.add_argument("--chromium")
    parser.add_argument("--screenshots", type=Path)
    args = parser.parse_args()
    if args.screenshots:
        args.screenshots.mkdir(parents=True, exist_ok=True)
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root))
    Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{server.server_port}/Flow-sync/#/"
    with sync_playwright() as play:
        browser = play.chromium.launch(executable_path=args.chromium)
        for width in (390, 768, 1440):
            for iteration in range(args.loops):
                page = browser.new_page(viewport={"width": width, "height": 850}, reduced_motion="reduce")
                page.set_default_timeout(10000)
                try:
                    exercise(page, base, width, iteration, args.screenshots)
                finally:
                    page.close()
        browser.close()
    server.shutdown()


if __name__ == "__main__":
    main()
