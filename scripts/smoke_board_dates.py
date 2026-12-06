"""Exercise task-board dates, keyboard access and review state in the sample app."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread
from urllib.parse import urlencode

from playwright.sync_api import expect, sync_playwright

from smoke_workflows import Handler


def exercise(browser, base, width, tz):
    with browser.new_context(
        viewport={"width": width, "height": 850}, timezone_id=tz,
        reduced_motion="reduce", locale="en-US",
    ) as context:
        page = context.new_page()
        page.set_default_timeout(12000)
        page.goto(base + "kanban")
        expect(page.get_by_role("combobox", name="Select project")).not_to_have_value("")
        project = page.get_by_role("combobox", name="Select project").input_value()
        date, label = page.evaluate("""() => {
            const d = new Date();
            const parts = [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')];
            return [parts.join('-'), d.toLocaleDateString('en-US')];
        }""")
        page.get_by_role("button", name="List", exact=True).click()
        expect(page.get_by_role("button", name="List", exact=True)).to_have_attribute("aria-pressed", "true")
        titles = [f"Board due-date test {i}" for i in range(4)]
        for title in titles:
            page.get_by_role("button", name="New task", exact=True).click()
            form = page.get_by_role("dialog", name="Create Task", exact=True)
            form.get_by_label("Title", exact=False).fill(title)
            form.get_by_label("Due date", exact=True).fill(date)
            form.get_by_role("button", name="Create Task", exact=True).click()
            expect(form).not_to_be_visible()
        row = page.get_by_role("row").filter(has_text=titles[0])
        expect(row).to_contain_text(label)
        row.get_by_role("button", name=titles[0], exact=True).press("Enter")
        task = page.get_by_role("dialog", name=titles[0], exact=True)
        task.get_by_role("button", name="Start work", exact=True).click()
        task.get_by_role("button", name="Send to review", exact=True).click()
        task.get_by_role("button", name="Close", exact=True).click()
        page.get_by_role("button", name="Calendar", exact=True).click()
        day = page.locator(f'[data-board-day="{date}"]')
        day.locator("summary").click()
        for title in titles:
            expect(day.get_by_role("button", name=title, exact=True)).to_be_visible()
        page.get_by_role("button", name="Board", exact=True).click()
        page.get_by_role("button", name="Actions for In Review", exact=True).click()
        page.get_by_role("menuitem", name="Rename column", exact=True).click()
        dialog = page.get_by_role("dialog", name="Rename Column", exact=True)
        dialog.get_by_role("textbox").fill("QA review")
        dialog.get_by_role("button", name="Rename", exact=True).click()
        expect(page.get_by_role("heading", name="QA review", exact=True)).to_be_visible()
        page.goto(base + "tasks?" + urlencode({"project": project, "scope": "review"}))
        expect(page.get_by_role("button", name=titles[0], exact=True)).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        print(f"{width}px {tz}: local date in List and Calendar, +more, keyboard open and renamed Review queue passed", flush=True)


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
                for width, zone in [(390, "Asia/Karachi"), (1440, "America/Los_Angeles")]:
                    exercise(browser, base, width, zone)
        server.shutdown()


if __name__ == "__main__":
    main()
