"""Exercise browser-local personal Task views on a local FlowSync Pages build."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread
from playwright.sync_api import expect, sync_playwright
from smoke_workflows import Handler


def verify(browser, base, width):
    with browser.new_context(viewport={"width": width, "height": 840}, reduced_motion="reduce") as ctx:
        page = ctx.new_page()
        page.goto(base + "tasks")
        trigger = page.get_by_role("button", name="Saved views", exact=True)
        project_filter = page.get_by_label("Filter by project")
        due = page.get_by_label("Filter by due date")
        search = page.get_by_role("textbox", name="Search tasks")
        priority = page.get_by_label("Filter by priority")
        sort = page.get_by_label("Sort tasks")
        grid = page.get_by_role("group", name="Task layout").get_by_role("button", name="Grid")
        dlg = page.get_by_role("dialog", name="Saved task views")
        expect(trigger).to_be_visible()
        project = project_filter.select_option(index=1)[0]
        due.select_option("today")
        page.get_by_role("button", name="Review queue", exact=True).click()
        grid.click()
        page.get_by_role("button", name="Filters", exact=True).click()
        priority.select_option("High")
        sort.select_option("newest")
        search.fill("this text won't be saved")
        trigger.focus()
        page.keyboard.press("Enter")
        expect(dlg).to_be_visible()
        dlg.get_by_label("Name this view").fill("QA today's reviews")
        dlg.get_by_role("button", name="Save current view").click()
        expect(dlg.get_by_role("button", name="Apply QA today's reviews")).to_be_visible()

        page.goto(base + "tasks?scope=mine&view=list")
        page.reload()
        expect(trigger).to_be_visible()
        search.fill("Other temporary search")
        trigger.click()
        dlg.get_by_role("button", name="Rename QA today's reviews").click()
        rename = dlg.get_by_label("Rename view")
        expect(rename).to_be_focused()
        rename.fill("QA handoffs")
        dlg.get_by_role("button", name="Save name").click()
        dlg.get_by_role("button", name="Apply QA handoffs").click()
        expect(dlg).not_to_be_visible()
        expect(project_filter).to_have_value(project)
        expect(due).to_have_value("today")
        expect(grid).to_have_attribute("aria-pressed", "true")
        expect(page.get_by_role("button", name="Review queue", exact=True)).to_have_attribute("aria-pressed", "true")
        expect(priority).to_have_value("High")
        expect(sort).to_have_value("newest")
        expect(search).to_have_value("")

        # Removing a seeded demo project from this isolated browser simulates
        # renavigating after the source project was removed.
        page.evaluate("""project => {
          const key = "flowsync_local_db_v1";
          const data = JSON.parse(localStorage.getItem(key));
          data.projects = data.projects.filter(item => item.id !== project);
          localStorage.setItem(key, JSON.stringify(data));
        }""", project)
        page.goto(base + "tasks?scope=mine&view=list")
        page.reload()
        trigger.click()
        dlg.get_by_role("button", name="Apply QA handoffs").click()
        expect(dlg.get_by_text("The project in this view is no longer available.", exact=True)).to_be_visible()
        assert "scope=mine" in page.url and "project=" not in page.url
        dlg.get_by_role("button", name="Delete QA handoffs").click()
        expect(dlg.get_by_text("No saved views yet.", exact=True)).to_be_visible()
        page.reload()
        trigger.click()
        expect(dlg.get_by_text("No saved views yet.", exact=True)).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    print(f"{width}px: exact saved filters/layout, keyboard and rename, stale project rejection, deletion survives reload", flush=True)


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("--root", required=True)
    cli.add_argument("--chromium")
    args = cli.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as p:
                with p.chromium.launch(executable_path=args.chromium) as browser:
                    for width in (390, 1440):
                        verify(browser, f"http://127.0.0.1:{server.server_port}/Flow-sync/#/", width)
        finally:
            server.shutdown()
