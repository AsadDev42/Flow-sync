"""Exercise a channel and return to it after reload on each supported layout."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import sync_playwright

from smoke_workflows import Handler


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", required=True)
    parser.add_argument("--chromium")
    args = parser.parse_args()
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root))
    Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{server.server_port}/Flow-sync/#/"
    with sync_playwright() as play:
        browser = play.chromium.launch(executable_path=args.chromium)
        for width in (390, 768, 1440):
            page = browser.new_page(viewport={"width": width, "height": 850}, reduced_motion="reduce")
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.set_default_timeout(10000)
            page.goto(base + "channels")
            page.get_by_role("heading", level=1, name="Channels", exact=True).wait_for()
            page.get_by_role("button", name="New channel", exact=True).click()
            page.get_by_placeholder("e.g. marketing").fill("Sample QA")
            page.get_by_role("button", name="Create", exact=True).click()
            page.get_by_role("heading", name="sample-qa", exact=True).wait_for()
            composer = page.get_by_role("textbox", name="Channel message")
            composer.fill("Sample channel hand-off")
            page.get_by_role("button", name="Send channel message").click()
            page.get_by_text("Sample channel hand-off", exact=True).wait_for()
            page.reload()
            page.get_by_role("heading", name="sample-qa", exact=True).wait_for()
            page.get_by_text("Sample channel hand-off", exact=True).wait_for()
            page.get_by_role("button", name="Reports", exact=True).click()
            page.get_by_role("heading", name="Channel Reports", exact=True).wait_for()
            assert "1" in page.get_by_text("Messages this week", exact=True).locator("..").inner_text()
            if page.get_by_role("button", name="Back to channels", exact=True).is_visible():
                page.get_by_role("button", name="Back to channels", exact=True).click()
            page.get_by_role("textbox", name="Find a channel").fill("sample-qa")
            page.get_by_role("button", name="sample-qa", exact=True).click()
            page.get_by_text("Sample channel hand-off", exact=True).wait_for()
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            assert not errors, errors
            print(f"{width}px channel created, sent, reloaded, checked report and returned via search", flush=True)
            page.close()
        browser.close()
    server.shutdown()


if __name__ == "__main__":
    main()
