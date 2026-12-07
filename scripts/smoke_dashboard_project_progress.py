"""Keep Dashboard's project numbers in sync with the same project's overview."""
import argparse
from threading import Thread
from functools import partial
from http.server import ThreadingHTTPServer

from playwright.sync_api import expect, sync_playwright
from smoke_account_tools import open_account_tool
from smoke_workflows import Handler


def exercise(browser, base, width):
    context = browser.new_context(viewport={"width": width, "height": 850}, reduced_motion="reduce")
    page = context.new_page()
    page.goto(base + "dashboard")
    expect(page.get_by_role("heading", name="Start here")).to_be_visible()
    if width < 1024:
        page.get_by_role("button", name="Open workspace navigation").click()
    open_account_tool(page, "Scale demo")
    demo = page.get_by_role("dialog", name="Explore a scale demo")
    demo.get_by_text("300 people", exact=False).click()
    demo.get_by_role("button", name="Open sample workspace", exact=True).click()
    expect(page.get_by_role("heading", name="Atlas Launch", exact=True)).to_be_visible()
    page.goto(base + "dashboard")
    atlas = page.get_by_role("link", name="Atlas Launch Active 40% (4 of 10 tasks done)", exact=True)
    expect(atlas).to_be_visible()
    atlas.click()
    dialog = page.get_by_role("dialog", name="Atlas Launch")
    expect(dialog.get_by_text("4 of 10 tasks done", exact=False)).to_be_visible()
    dialog.get_by_role("link", name="Open project workspace").click()
    expect(page.get_by_text("4 of 10 tasks complete", exact=True)).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    context.close()
    print(f"{width}px: Dashboard card, project overview and workspace agree (40%, 4/10).")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", required=True)
    parser.add_argument("--executable")
    args = parser.parse_args()
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root))
    Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as play:
            with play.chromium.launch(executable_path=args.executable) as browser:
                for width in (320, 390, 1440):
                    exercise(browser, f"http://127.0.0.1:{server.server_port}/Flow-sync/#/", width)
    finally:
        server.shutdown()
