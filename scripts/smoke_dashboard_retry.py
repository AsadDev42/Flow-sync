"""Prove a failed Dashboard source stays distinct from a real empty result."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright

from smoke_workflows import Handler


def exercise(browser, base, width):
    with browser.new_context(viewport={"width": width, "height": 850}, reduced_motion="reduce") as context:
        page = context.new_page()
        page.route("https://**/*", lambda route: route.abort())
        page.goto(base + "dashboard")
        health = page.get_by_role("heading", name="Project Health", exact=True)
        active_projects = page.get_by_text("Active Projects", exact=True).locator("..")
        completed_tasks = page.get_by_text("Completed Tasks", exact=True).locator("..")
        expect(health).to_be_visible()
        active = active_projects.locator("h3").inner_text()
        assert active.isdigit() and int(active) > 0, active
        completed = completed_tasks.locator("h3").inner_text()
        assert completed.isdigit(), completed

        # Fault only the projects source in a disposable browser, allowing the
        # real local repository to surface the read failure.
        page.evaluate("""() => {
          const key = 'flowsync_local_db_v1';
          const data = JSON.parse(localStorage.getItem(key));
          data.projects = { unreadableFixture: true };
          localStorage.setItem(key, JSON.stringify(data));
        }""")
        page.reload()
        retry = page.get_by_role("button", name="Retry dashboard", exact=True)
        expect(retry).to_be_visible()
        expect(active_projects.locator("h3")).to_have_text("Unavailable")
        expect(page.get_by_text("Projects could not be loaded.", exact=True)).to_be_visible()
        expect(completed_tasks.locator("h3")).to_have_text(completed)
        expect(page.get_by_text("No projects.", exact=True)).to_have_count(0)

        # Successful zero and rejected reads must be visibly different.
        page.evaluate("""() => {
          const key = 'flowsync_local_db_v1';
          const data = JSON.parse(localStorage.getItem(key));
          data.projects = [];
          localStorage.setItem(key, JSON.stringify(data));
        }""")
        retry.click()
        expect(retry).to_have_count(0)
        expect(active_projects.locator("h3")).to_have_text("0")
        expect(page.get_by_text("No projects.", exact=True)).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        print(f"{width}px: failed projects isolated → retry → verified empty and independent KPI retained", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", required=True)
    parser.add_argument("--chromium")
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{server.server_port}/Flow-sync/#/"
        with sync_playwright() as play, play.chromium.launch(executable_path=args.chromium) as browser:
            for width in (390, 1440):
                exercise(browser, base, width)
