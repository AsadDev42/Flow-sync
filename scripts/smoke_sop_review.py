"""Exercise the browser-local SOP review lifecycle with a disposable fixture."""
import argparse
from datetime import date, timedelta
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from smoke_operations import Handler


def check(page, base):
    page.goto(base + "sops")
    expect(page.get_by_role("heading", name="SOPs & Knowledge")).to_be_visible()
    page.evaluate("""() => {
        const key = 'flowsync_local_db_v1', db = JSON.parse(localStorage.getItem(key));
        db.sop_documents = [{ id:'sop-review-qa', title:'Sample support runbook', content:'Original support instructions',
          version:1, workspace_id:'ws_flowsync_main' }];
        localStorage.setItem(key, JSON.stringify(db));
    }""")
    page.goto(base + "sops/sop-review-qa")
    pane = page.get_by_role("region", name="SOP review")
    expect(pane.get_by_text("Review not scheduled")).to_be_visible()
    pane.get_by_role("button", name="Set review plan").click()
    pane.get_by_label("Review owner").select_option("usr_asad_01")
    pane.get_by_label("Review by").fill((date.today() + timedelta(days=14)).isoformat())
    pane.get_by_role("button", name="Save review plan").click()
    expect(pane.get_by_text("Needs review", exact=True)).to_be_visible()

    page.reload()
    expect(pane.get_by_text("Needs review", exact=True)).to_be_visible()
    pane.get_by_role("button", name="Mark reviewed").click()
    pane.get_by_label("Next review date").fill((date.today() + timedelta(days=30)).isoformat())
    pane.get_by_role("button", name="Confirm review").click()
    expect(pane.get_by_text("Reviewed", exact=True)).to_be_visible()
    expect(pane.get_by_text("Last reviewed:", exact=False)).to_be_visible()
    expect(page.get_by_text("Original support instructions", exact=True)).to_be_visible()

    page.get_by_role("button", name="Edit", exact=True).click()
    dialog = page.get_by_role("dialog", name="Edit SOP")
    dialog.get_by_label("Content", exact=True).fill("Updated support instructions")
    dialog.get_by_role("button", name="Save changes").click()
    expect(pane.get_by_text("Needs review", exact=True)).to_be_visible()
    expect(page.get_by_text("Updated support instructions", exact=True)).to_be_visible()

    page.goto(base + "sops")
    page.get_by_role("button", name="Needs review", exact=True).click()
    expect(page.get_by_text("Sample support runbook", exact=True)).to_be_visible()

    page.evaluate("""() => {
        const key = 'flowsync_local_db_v1', db = JSON.parse(localStorage.getItem(key));
        db.sop_documents[0].review_due_on = '2000-01-01';
        db.workspace_members.find(row => row.user_id === 'usr_asad_01' && row.workspace_id === 'ws_flowsync_main').role = 'Member';
        localStorage.setItem(key, JSON.stringify(db));
    }""")
    page.goto(base + "sops/sop-review-qa")
    page.reload()
    expect(pane.get_by_text("Review overdue")).to_be_visible()
    expect(pane.get_by_role("button", name="Set review plan")).to_have_count(0)
    expect(page.get_by_text("Updated support instructions", exact=True)).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", type=Path, required=True)
    parser.add_argument("--chromium")
    args = parser.parse_args()
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root))
    Thread(target=server.serve_forever, daemon=True).start()
    host = f"http://127.0.0.1:{server.server_port}/"
    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(executable_path=args.chromium)
            for width in (390, 1440):
                page = browser.new_page(viewport={"width": width, "height": 850})
                page.route("**/*", lambda route: route.continue_() if route.request.url.startswith(host) else route.abort())
                try:
                    check(page, host + "Flow-sync/#/")
                    print(f"{width}px: SOP owner/date, persisted review, content revision, queue and overdue visibility passed", flush=True)
                finally:
                    page.close()
            browser.close()
    finally:
        server.shutdown()
        server.server_close()


if __name__ == "__main__":
    main()
