"""Exercise real local demo task-to-time navigation with synthetic records."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread
from urllib.parse import urlencode

from playwright.sync_api import expect, sync_playwright
from smoke_workflows import Handler


def exercise(browser, base, width):
    with browser.new_context(viewport={"width": width, "height": 850}, reduced_motion="reduce") as context:
        page = context.new_page()
        page.set_default_timeout(15000)
        page.goto(base + "kanban")
        board_project = page.get_by_role("combobox", name="Select project")
        expect(board_project).not_to_have_value("")
        project = board_project.locator("option:checked").inner_text()
        name = f"QA only: task handoff {width}"
        page.get_by_role("button", name="List", exact=True).click()
        page.get_by_role("button", name="New task", exact=True).click()
        create = page.get_by_role("dialog", name="Create Task", exact=True)
        create.get_by_label("Title", exact=False).fill(name)
        create.get_by_role("button", name="Create Task", exact=True).click()
        expect(create).not_to_be_visible()
        page.get_by_role("button", name=name, exact=True).click()
        sheet = page.get_by_role("dialog", name=name, exact=True)
        link = sheet.get_by_role("link", name="Track time", exact=True)
        href = link.get_attribute("href")
        query = href.split("?", 1)[1]
        link.click()
        task_input = page.get_by_role("combobox", name="Task (optional)", exact=True)
        project_input = page.get_by_role("combobox", name="Project (optional)", exact=True)
        expect(task_input).to_have_text(name)
        expect(project_input).to_have_text(project)
        expect(page.get_by_role("button", name="Stop", exact=True)).not_to_be_visible()
        page.get_by_role("link", name="Back to task", exact=True).click()
        expect(sheet).to_be_visible()
        sheet.get_by_role("link", name="Track time", exact=True).click()
        date = "2025-01-08"
        page.goto(base + "time-tracker?" + query + "&" + urlencode({"date": date}))
        expect(page.get_by_label("Entry date")).to_have_value(date)
        expect(task_input).to_have_text(name)
        page.get_by_role("button", name="Add manual entry", exact=True).click()
        manual = page.get_by_role("dialog", name="Add manual entry")
        expect(manual.get_by_role("combobox", name="Task (optional)")).to_have_text(name)
        expect(manual.get_by_role("combobox", name="Project (optional)")).to_have_text(project)
        expect(manual.get_by_label("Start date")).to_have_value(date)
        manual.get_by_role("button", name="Cancel").click()
        page.goto(base + "time-tracker?" + urlencode({"task": "not-a-valid-task-id", "date": date}))
        expect(page.get_by_text("This task is unavailable in this workspace.")).to_be_visible()
        expect(page.get_by_role("link", name="Back to task")).not_to_be_visible()
        expect(task_input).to_have_text("None")
        page.get_by_role("button", name="Clear task link").click()
        expect(page.get_by_text("This task is unavailable in this workspace.")).not_to_be_visible()
        expect(page.get_by_label("Entry date")).to_have_value(date)
        page.get_by_label("Description", exact=True).fill("QA only: existing unlinked timer")
        page.get_by_role("button", name="Start", exact=True).click()
        expect(page.get_by_text("QA only: existing unlinked timer", exact=True).first).to_be_visible()
        page.goto(base + "time-tracker?" + query)
        expect(page.get_by_text("Your existing timer is unchanged.", exact=False)).to_be_visible()
        expect(page.get_by_text("QA only: existing unlinked timer", exact=True).first).to_be_visible()
        expect(page.get_by_role("button", name="Start", exact=True)).not_to_be_visible()
        page.get_by_role("button", name="Stop", exact=True).click()
        expect(task_input).to_have_text(name)
        page.get_by_role("button", name="Start", exact=True).click()
        expect(page.get_by_text(name, exact=True).first).to_be_visible()
        page.get_by_role("button", name="Stop", exact=True).click()
        page.reload()
        expect(page.get_by_text(name, exact=True).last).to_be_visible()
        page.get_by_role("button", name="Edit entry", exact=True).first.click()
        entry = page.get_by_role("dialog", name="Edit time entry")
        expect(entry.get_by_role("combobox", name="Task (optional)")).to_have_text(name)
        expect(entry.get_by_role("combobox", name="Project (optional)")).to_have_text(project)
        entry.get_by_role("button", name="Cancel").click()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        print(f"{width}px: exact task/project, explicit Start, active timer preserved, return link, manual date, invalid fallback", flush=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", required=True)
    parser.add_argument("--chromium")
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        with sync_playwright() as playwright:
            with playwright.chromium.launch(executable_path=args.chromium) as browser:
                base = f"http://127.0.0.1:{server.server_port}/Flow-sync/#/"
                for width in (390, 1440):
                    exercise(browser, base, width)
        server.shutdown()


if __name__ == "__main__":
    main()
