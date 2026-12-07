"""Keep narrow project content and long real-world labels readable without clipping."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from smoke_workflows import Handler


def assert_fits(locator):
    assert locator.evaluate("(node) => node.scrollWidth <= node.clientWidth + 1"), (
        f"Horizontal overflow: {locator.evaluate('(node) => [node.clientWidth,node.scrollWidth]')}"
    )


def exercise(browser, base, width):
    with browser.new_context(viewport={"width": width, "height": 720}, reduced_motion="reduce") as context:
        page = context.new_page()
        target = base + "projects/proj_01"
        page.goto(target)
        expect(page.get_by_role("heading", name="FlowSync Web Platform", exact=True)).to_be_visible()
        assert_fits(page.get_by_text("Completed", exact=True).locator(".."))
        original = "FlowSync Web Platform"
        name = "AcmeRegionalOperationsPlatformLaunch" * 2
        token = "AnnualCampaignTrackingReference" * 4
        task_title = "LocalisationDeliverable" * 5
        page.evaluate("""([name, token, title]) => {
            const key = 'flowsync_local_db_v1';
            const db = JSON.parse(localStorage.getItem(key));
            const p = db.projects.find(x => x.id === 'proj_01');
            p.name = name;
            p.description = token;
            db.tasks.find(x => x.project_id === p.id).title = title;
            localStorage.setItem(key, JSON.stringify(db));
        }""", [name, token, task_title])
        page.reload()
        expect(page.get_by_role("heading", name=original, exact=True)).to_have_count(0)
        project_title = page.get_by_role("heading", name=name, exact=True)
        expect(project_title).to_be_visible()
        assert_fits(project_title)
        assert_fits(page.get_by_text(token, exact=True).last)
        page.get_by_role("tab", name="Tasks", exact=False).click()
        row = page.get_by_role("link", name=task_title, exact=False)
        expect(row).to_be_visible()
        assert_fits(row)
        row.click()
        task = page.get_by_role("dialog", name=task_title, exact=True)
        expect(task).to_be_visible()
        task.get_by_role("button", name="Close", exact=True).click()
        page.get_by_role("link", name="Back to project", exact=True).click()
        expect(page).to_have_url(target + "?tab=tasks")
        page.get_by_role("tab", name="Members", exact=False).click()
        page.get_by_role("combobox", name="Add project member").select_option(label="Sarah Khan")
        page.get_by_role("button", name="Add member", exact=True).click()
        remove = page.get_by_role("button", name="Remove Sarah Khan from project", exact=True)
        expect(remove).to_be_visible()
        remove.click()
        expect(remove).to_have_count(0)
        expect(page.get_by_role("combobox", name="Add project member")).to_be_visible()
        print(f"{width}px: readable metrics, wrapped long labels, task route and exact add/remove PASS")


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--root", required=True)
    cli.add_argument("--chromium")
    args = cli.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{server.server_port}/Flow-sync/#/"
        with sync_playwright() as p, p.chromium.launch(executable_path=args.chromium) as browser:
            for width in (320, 390, 1440):
                exercise(browser, base, width)
