"""Verify default thread-only replies, optional posting, searchable/exact links, and old history."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from smoke_workflows import Handler


def exercise(browser, base, width):
    with browser.new_context(viewport={"width": width, "height": 850}, reduced_motion="reduce",
                             permissions=["clipboard-read", "clipboard-write"]) as context:
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.set_default_timeout(12000)
        page.goto(base + "channels")
        page.get_by_role("button", name="New channel", exact=True).click()
        page.get_by_placeholder("e.g. marketing").fill("Quiet thread example")
        page.get_by_role("button", name="Create", exact=True).click()
        composer = page.get_by_role("textbox", name="Channel message")
        send_main = page.get_by_role("button", name="Send channel message", exact=True)
        composer.fill("Original topic")
        send_main.click()
        original = page.locator('[id^="channel-message-"]').filter(has_text="Original topic")
        original.hover()
        original.get_by_role("button", name="Reply in channel", exact=True).click()
        composer.fill("Visible inline history")
        send_main.click()
        history = page.locator('[id^="channel-message-"]').filter(has_text="Visible inline history")
        expect(history).to_be_visible()

        original.get_by_role("button", name="1 reply", exact=True).click()
        thread = page.get_by_role("dialog", name="Thread", exact=True)
        expect(thread.get_by_text("Visible inline history", exact=True)).to_be_visible()
        posting = thread.get_by_role("checkbox", name="Also post in channel", exact=True)
        expect(posting).not_to_be_checked()
        composer_thread = thread.get_by_role("textbox", name="Reply", exact=True)
        send_thread = thread.get_by_role("button", name="Send reply", exact=True)
        composer_thread.fill("Quiet reply context")
        send_thread.click()
        quiet = thread.get_by_role("listitem").filter(has_text="Quiet reply context")
        expect(quiet).to_be_visible()

        posting.check()
        composer_thread.fill("Broadcast decision")
        send_thread.click()
        expect(thread.get_by_text("Broadcast decision", exact=True)).to_be_visible()
        expect(posting).not_to_be_checked()

        quiet.get_by_role("button", name="Thread reply actions").click()
        page.get_by_role("menuitem", name="Copy Link", exact=True).click()
        link = page.evaluate("navigator.clipboard.readText()")
        assert "thread=1" in link and "msg=" in link, link
        thread.get_by_role("button", name="Close", exact=True).click()
        expect(history).to_be_visible()
        expect(page.locator('[id^="channel-message-"]').filter(has_text="Broadcast decision")).to_be_visible()
        expect(page.locator('[id^="channel-message-"]').filter(has_text="Quiet reply context")).to_have_count(0)
        expect(original.get_by_role("button", name="3 replies", exact=True)).to_be_visible()

        page.get_by_role("button", name="Search this channel", exact=True).click()
        page.get_by_role("textbox", name="Search channel messages", exact=True).fill("Quiet reply context")
        page.get_by_role("button", name="Open thread reply", exact=True).click()
        expect(quiet).to_have_attribute("data-linked-thread-message", "true")
        thread.get_by_role("button", name="Close", exact=True).click()

        page.goto(link.replace("&thread=1", ""))
        expect(quiet).to_have_attribute("data-linked-thread-message", "true")
        page.reload()
        expect(quiet).to_have_attribute("data-linked-thread-message", "true")
        thread.get_by_role("button", name="Close", exact=True).click()
        expect(page.locator('[id^="channel-message-"]').filter(has_text="Quiet reply context")).to_have_count(0)
        original.hover()
        original.get_by_role("button", name="Message actions", exact=True).click()
        page.get_by_role("menuitem", name="Delete", exact=True).click()
        deletion = page.get_by_role("alertdialog", name="Delete Message", exact=True)
        deletion.get_by_role("button", name="Delete", exact=True).click()
        expect(original).to_have_count(0)
        expect(history).to_be_visible()
        expect(page.locator('[id^="channel-message-"]').filter(has_text="Quiet reply context")).to_have_count(0)
        page.goto(link)
        orphan = thread.get_by_role("article", name="Thread reply", exact=True)
        expect(orphan).to_have_attribute("data-linked-thread-message", "true")
        expect(orphan.get_by_text("Original message unavailable", exact=True)).to_be_visible()
        expect(orphan.get_by_text("Quiet reply context", exact=True)).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert not errors, errors
        print(f"{width}px: thread-only and broadcast, legacy/inline visibility, copy, search, reload and exact links PASS", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", required=True)
    parser.add_argument("--chromium")
    args = parser.parse_args()
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root))
    Thread(target=server.serve_forever, daemon=True).start()
    try:
        base = f"http://127.0.0.1:{server.server_port}/Flow-sync/#/"
        with sync_playwright() as play:
            with play.chromium.launch(executable_path=args.chromium) as browser:
                for width in (390, 1440):
                    exercise(browser, base, width)
    finally:
        server.shutdown()
        server.server_close()
