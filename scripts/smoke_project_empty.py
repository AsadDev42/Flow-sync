"""Verify the Projects first-use and filtered-empty actions on a local demo build."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright

from smoke_workflows import Handler


def verify(browser, base, width):
    with browser.new_context(viewport={"width": width, "height": 840}, reduced_motion="reduce") as context:
        page = context.new_page()
        page.goto(base + "projects")
        new_project = page.get_by_role("button", name="New Project", exact=True)
        expect(new_project).to_have_count(1)
        page.evaluate("""() => {
            const key = 'flowsync_local_db_v1';
            const store = JSON.parse(localStorage.getItem(key));
            store.projects = [];
            localStorage.setItem(key, JSON.stringify(store));
        }""")
        page.reload()
        empty = page.get_by_role("heading", name="No projects yet", exact=True)
        expect(empty).to_be_visible()
        expect(new_project).to_have_count(1)
        expect(empty.locator("..").get_by_role("button", name="New Project", exact=True)).to_be_visible()
        new_project.click()
        dialog = page.get_by_role("dialog", name="Create New Project")
        dialog.get_by_label("Project Name").fill("First project QA")
        dialog.get_by_role("button", name="Create Project", exact=True).click()
        expect(page.get_by_role("heading", name="First project QA", exact=True)).to_be_visible()
        search = page.get_by_placeholder("Search projects...")
        search.fill("does-not-match-any-project")
        filtered = page.get_by_role("heading", name="No projects match", exact=True)
        expect(filtered).to_be_visible()
        expect(new_project).to_have_count(1)
        expect(filtered.locator("..").get_by_role("button", name="New Project", exact=True)).to_have_count(0)
        if width <= 600:
            confirmation = page.locator('[data-sonner-toast][data-type="success"]').filter(has_text="Project created")
            expect(confirmation).to_be_visible()
            expect(confirmation).to_have_css("pointer-events", "none")
            expect(confirmation.get_by_role("button", name="Open project")).to_have_css("pointer-events", "auto")
        page.get_by_role("button", name="Clear filters", exact=True).click(timeout=1800)
        if width <= 600:
            expect(confirmation).to_be_visible()
        expect(search).to_have_value("")
        expect(page.get_by_role("heading", name="First project QA", exact=True)).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    print(f"{width}px: first project has one CTA, create works, filtered-empty has one header CTA and clears filters", flush=True)


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("--root", required=True)
    cli.add_argument("--chromium")
    args = cli.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as playwright:
                with playwright.chromium.launch(executable_path=args.chromium) as browser:
                    for width in (390, 1440):
                        verify(browser, f"http://127.0.0.1:{server.server_port}/Flow-sync/#/", width)
        finally:
            server.shutdown()
