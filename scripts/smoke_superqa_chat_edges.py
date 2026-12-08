"""Exercise stale, archived and deleted chat links with sample data only."""
import argparse
import re
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from smoke_workflows import Handler


def exercise(page, base, width):
    page.goto(base + "channels")
    rail = page.get_by_role("complementary", name="Channel list")
    general = rail.get_by_role("button", name=re.compile(r"^general(?:\s+\d+)?$"))
    general.click()
    expect(page.get_by_role("heading", name="general", exact=True)).to_be_visible()
    exact = page.url

    def action(label):
        page.get_by_role("button", name="Channel options", exact=True).click()
        page.get_by_role("menuitem", name=label, exact=True).click()

    action("Archive Channel")
    expect(page).to_have_url(base + "channels")
    expect(page.locator(".chat-pane")).to_have_count(0)
    page.goto(exact)
    expect(rail.get_by_role("status").filter(has_text="This channel isn’t available")).to_be_visible()
    expect(rail.get_by_role("button", name="Back to channel list")).to_be_visible()
    rail.get_by_role("button", name="Unarchive", exact=True).click()
    expect(page.get_by_role("heading", name="general", exact=True)).to_be_visible()

    action("Delete Channel")
    modal = page.get_by_role("alertdialog", name="Delete Channel")
    modal.get_by_role("button", name="Cancel", exact=True).click()
    expect(page.get_by_role("heading", name="general", exact=True)).to_be_visible()
    action("Delete Channel")
    modal.get_by_role("button", name="Delete", exact=True).click()
    expect(page).to_have_url(base + "channels")
    expect(page.locator(".chat-pane")).to_have_count(0)
    page.goto(exact)
    expect(rail.get_by_role("status").filter(has_text="This channel isn’t available")).to_be_visible()
    rail.get_by_role("button", name="Back to channel list").click()
    expect(page).to_have_url(base + "channels")

    page.goto(base + "messages?chat=unknown-demo-conversation&msg=unknown-message")
    dm_list = page.get_by_role("complementary", name="Conversations")
    expect(dm_list.get_by_role("status").filter(has_text="This conversation isn’t available")).to_be_visible()
    expect(page.locator(".chat-pane")).to_have_count(0)
    dm_list.get_by_role("button", name="Back to conversation list").click()
    expect(page).to_have_url(base + "messages")
    expect(dm_list.get_by_role("button", name="New direct message")).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    print(f"{width}px: archive/restore, cancel/delete, and unavailable Channel/DM links PASS", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", required=True)
    parser.add_argument("--chromium")
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{server.server_port}/Flow-sync/#/"
        with sync_playwright() as p, p.chromium.launch(executable_path=args.chromium) as browser:
            for width in (320, 1440):
                with browser.new_context(viewport={"width": width, "height": 720}, reduced_motion="reduce") as context:
                    context.route("https://**/*", lambda route: route.abort())
                    exercise(context.new_page(), base, width)
        server.shutdown()
