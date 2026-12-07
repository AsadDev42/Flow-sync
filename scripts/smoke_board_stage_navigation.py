"""Verify the Board toolbar and stage navigation across narrow and desktop screens."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright

from smoke_workflows import Handler


def verify(browser, base, width, height):
    with browser.new_context(viewport={"width": width, "height": height}, reduced_motion="reduce") as ctx:
        page = ctx.new_page()
        page.goto(base + "kanban?project=proj_01")
        stages = page.get_by_role("region", name="Board stages", exact=True)
        jump = page.get_by_role("group", name="Jump to board stage", exact=True)
        start = stages.get_by_role("region", name="Stage: To Do", exact=True)
        expect(start).to_be_visible()
        expect(page.get_by_role("group", name="Board views")).to_be_visible()

        filters = page.get_by_role("button", name="Filter", exact=True)
        filters.click()
        expect(filters).to_have_attribute("aria-expanded", "true")
        expect(page.get_by_role("combobox", name="Filter by priority")).to_be_visible()
        assert stages.bounding_box()["height"] >= 224
        assert page.evaluate("document.querySelector('main').scrollWidth <= document.querySelector('main').clientWidth")
        assert start.bounding_box()["width"] <= stages.bounding_box()["width"] + 1
        filters.click()
        expect(filters).to_have_attribute("aria-expanded", "false")

        go_end = jump.get_by_role("button", name="Jump to Done", exact=True)
        go_end.focus()
        go_end.press("Enter")
        end = stages.get_by_role("region", name="Stage: Done", exact=True)
        expect(end).to_be_visible()
        assert stages.evaluate("el => el.scrollLeft") > 0
        assert end.bounding_box()["x"] + end.bounding_box()["width"] <= stages.bounding_box()["x"] + stages.bounding_box()["width"] + 2
        expect(end).to_be_focused()
        task_title = "Universal theme engine with CSS tokens"
        existing = end.get_by_role("button", name=task_title, exact=True)
        expect(existing).to_be_visible()
        existing.press("Enter")
        expect(page.get_by_role("textbox", name="Task title", exact=True)).to_have_value(task_title)
        priority = page.get_by_role("combobox", name="Priority", exact=True)
        expect(priority).to_have_value("Medium")
        priority.focus()
        expect(priority).to_be_focused()
        expect(page.get_by_label("Due Date", exact=True)).to_be_visible()
        page.keyboard.press("Escape")

        jump.get_by_role("button", name="Jump to To Do", exact=True).click()
        assert stages.evaluate("el => el.scrollLeft") == 0
        search = page.get_by_role("textbox", name="Search board tasks", exact=True)
        search.fill("no task with this exact text")
        expect(existing).to_have_count(0)
        search.clear()
        expect(existing).to_be_visible()
        page.get_by_role("link", name="View task list", exact=True).click()
        expect(page).to_have_url(base + "tasks?project=proj_01")
        expect(page.get_by_role("combobox", name="Filter by project")).to_have_value("proj_01")
        print(f"{width}×{height}: filters retain board height, no page overflow, full stages, keyboard jump and scoped list PASS", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", required=True)
    parser.add_argument("--chromium")
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{server.server_port}/Flow-sync/#/"
        with sync_playwright() as playwright, playwright.chromium.launch(executable_path=args.chromium) as browser:
            for viewport in ((320, 568), (390, 640), (1440, 900)):
                verify(browser, base, *viewport)
