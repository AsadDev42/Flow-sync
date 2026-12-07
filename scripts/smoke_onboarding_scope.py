"""Check the demo login and onboarding use the signed-in sample membership."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright

from smoke_workflows import Handler


DEMO_DB = "flowsync_local_db_v1"


def exercise(browser, base, width):
    with browser.new_context(viewport={"width": width, "height": 850}, reduced_motion="reduce") as context:
        page = context.new_page()
        page.route("https://**/*", lambda route: route.abort())
        page.goto(base + "login")
        expect(page.get_by_role("heading", name="Explore the FlowSync demo")).to_be_visible()
        expect(page.locator("input[type=password], input[type=email]")).to_have_count(0)
        page.get_by_role("link", name="Open sample workspace").click()
        expect(page).to_have_url(base + "dashboard")
        expect(page.get_by_role("heading", name="Project Health", exact=True)).to_be_visible()

        # Existing member goes straight to their Workspace dashboard, even
        # without an organization-membership record.
        page.goto(base + "onboarding")
        expect(page).to_have_url(base + "dashboard")

        # An unreadable membership is not permission to start a new setup.
        page.evaluate("""key => {
          const data = JSON.parse(localStorage.getItem(key));
          sessionStorage.setItem('onboarding_test_members_backup', JSON.stringify(data.workspace_members));
          data.workspace_members = { unreadableFixture: true };
          localStorage.setItem(key, JSON.stringify(data));
        }""", DEMO_DB)
        page.goto(base + "onboarding")
        expect(page.get_by_role("alert").filter(has_text="No workspace was created")).to_be_visible()
        expect(page.get_by_role("heading", name="Create Workspace", exact=True)).to_have_count(0)
        page.evaluate("""key => {
          const data = JSON.parse(localStorage.getItem(key));
          // Keep a real workspace and organization, but only an orphaned
          // membership for the signed-in sample user.
          const original = JSON.parse(sessionStorage.getItem('onboarding_test_members_backup'));
          const current = original.find(row => row.user_id === 'usr_asad_01');
          data.workspace_members = [ { ...current, workspace_id: 'missing_sample_workspace' },
            ...original.filter(row => row.user_id !== 'usr_asad_01') ];
          data.organization_members = [{ profile_id: current.user_id, organization_id: 'sample_org' }];
          localStorage.setItem(key, JSON.stringify(data));
        }""", DEMO_DB)
        page.get_by_role("button", name="Retry workspace check").click()
        expect(page.get_by_role("heading", name="Create Workspace", exact=True)).to_be_visible()
        expect(page.get_by_text("Use fictional names and sample details only.", exact=False)).to_be_visible()
        expect(page).to_have_url(base + "onboarding")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        print(f"{width}px: demo login → verified Workspace; unreadable and orphaned membership handled", flush=True)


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
