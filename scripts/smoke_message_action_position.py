"""Verify each action bar stays above its exact message, including short bubbles."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from smoke_workflows import Handler


def position(row):
    action = row.get_by_role("group", name="Actions for this message")
    bubble = row.locator("[data-message-bubble]")
    expect(action).to_be_visible()
    a, b = action.bounding_box(), bubble.bounding_box()
    assert a and b, (a, b)
    assert a["y"] + a["height"] <= b["y"] + 1, (a, b)
    assert b["y"] - a["y"] - a["height"] <= 12, (a, b)
    assert a["x"] >= b["x"] - 1 and a["x"] + a["width"] <= b["x"] + b["width"] + 1, (a, b)
    return action


def check(browser, base, width, touch):
    with browser.new_context(viewport={"width": width, "height": 850}, reduced_motion="reduce", has_touch=touch) as context:
        page = context.new_page()
        page.goto(base + "channels")
        page.get_by_role("button", name="New channel", exact=True).click()
        page.get_by_placeholder("e.g. marketing").fill("Message alignment QA")
        page.get_by_role("button", name="Create", exact=True).click()
        composer = page.get_by_role("textbox", name="Channel message")
        lines = ("QA ok", "QA: Quick heads-up: I moved the checklist review to tomorrow, but the other work is still on schedule.")
        for line in lines:
            composer.fill(line)
            page.get_by_role("button", name="Send channel message").click()
        for line in lines:
            row = page.locator('[id^="channel-message-"]').filter(has=page.get_by_text(line, exact=True))
            position(row).get_by_role("button", name="Reply in channel", exact=True).click()
            expect(page.get_by_text("Replying to Asad Farooq", exact=True)).to_be_visible()
        page.goto(base + "messages")
        page.get_by_role("button", name="New direct message", exact=True).click()
        dialog = page.get_by_role("dialog", name="New Direct Message", exact=True)
        dialog.locator("select").select_option(index=1)
        dialog.get_by_role("button", name="Start Conversation").click()
        composer = page.get_by_role("textbox", name="Message", exact=True)
        for line in lines:
            composer.fill(line)
            composer.press("Enter")
        for line in lines:
            row = page.locator('[id^="dm-"]').filter(has=page.get_by_text(line, exact=True))
            trigger = position(row).get_by_role("button", name="Message actions", exact=True)
            trigger.press("Enter")
            expect(trigger).to_have_attribute("aria-expanded", "true")
            menu = page.locator("[id=" + repr(trigger.get_attribute("aria-controls")) + "]")
            expect(menu.get_by_role("menuitem", name="Copy Link", exact=True)).to_be_visible()
            page.keyboard.press("Escape")
            expect(trigger).to_have_attribute("aria-expanded", "false")
            expect(menu).not_to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), width
        print(f"{width}px: both short and wrapped bubbles have their own toolbar above; reply and keyboard menu work", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", required=True)
    parser.add_argument("--chromium")
    args = parser.parse_args()
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root))
    Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as play, play.chromium.launch(executable_path=args.chromium) as browser:
            for width in (320, 390, 1440, 1772):
                check(browser, f"http://127.0.0.1:{server.server_port}/Flow-sync/#/", width, width < 768)
    finally:
        server.shutdown()
