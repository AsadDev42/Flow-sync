"""Local Pages demo: emoji reactions in channels, threads and direct messages."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright

from smoke_workflows import Handler


def choose(page, row, emoji, query=None, category=None, use_touch=False):
    row.hover()
    trigger = row.get_by_role("button", name="Add reaction", exact=True)
    if use_touch:
        trigger.tap()
    else:
        trigger.press("Enter")
    dialog = page.get_by_role("dialog", name="React to message")
    search = dialog.get_by_role("searchbox", name="Search emojis")
    if query is not None:
        if not use_touch:
            expect(search).to_be_focused()
        search.fill("unmatchable-demo-reaction")
        expect(dialog.get_by_text("No emojis found.", exact=False)).to_be_visible()
        search.fill(query)
        if category is not None:
            dialog.get_by_role("combobox", name="Emoji category").select_option(category)
        picker = dialog.get_by_role("group", name="Emoji search results")
    else:
        picker = dialog.get_by_role("group", name="Emoji reactions")
    expect(picker).to_be_visible()
    assert picker.evaluate("node => node.getBoundingClientRect().left >= 0 && node.getBoundingClientRect().right <= innerWidth")
    choice = picker.get_by_role("button", name=emoji, exact=True)
    expect(choice).to_have_attribute("aria-pressed", "false")
    if query is not None and not use_touch:
        search.press("ArrowDown")
        expect(choice).to_be_focused()
        choice.press("Enter")
    else:
        choice.tap() if use_touch else choice.click()
    expect(dialog).not_to_be_visible()
    chip = row.get_by_role("button", name=f"{emoji}, 1 reaction", exact=True)
    expect(chip).to_have_attribute("aria-pressed", "true")
    return chip


def exercise(browser, base, width):
    with browser.new_context(viewport={"width": width, "height": 850}, has_touch=width < 1024, reduced_motion="reduce") as context:
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.set_default_timeout(12000)
        page.goto(base + "channels")
        page.get_by_role("button", name="New channel", exact=True).click()
        page.get_by_placeholder("e.g. marketing").fill("Reaction demo")
        page.get_by_role("button", name="Create", exact=True).click()
        composer = page.get_by_role("textbox", name="Channel message")
        for message in ("Sample channel reaction", "Separate channel message"):
            composer.fill(message)
            page.get_by_role("button", name="Send channel message").click()
        channel = page.locator('[id^="channel-message-"]').filter(has_text="Sample channel reaction")
        other = page.locator('[id^="channel-message-"]').filter(has_text="Separate channel message")
        celebrate = choose(page, channel, "Celebrate")
        rocket = choose(page, channel, "Rocket", query="rocket", category="5", use_touch=width < 1024)
        expect(other.get_by_role("group", name="Message reactions")).to_have_count(0)
        page.reload()
        expect(celebrate).to_have_attribute("aria-pressed", "true")
        expect(rocket).to_have_attribute("aria-pressed", "true")
        channel.hover()
        channel.get_by_role("button", name="Message actions", exact=True).click()
        page.get_by_role("menuitem", name="Reply in thread", exact=True).click()
        thread = page.get_by_role("dialog", name="Thread", exact=True)
        original = thread.get_by_role("article", name="Original message")
        expect(original.get_by_role("button", name="Celebrate, 1 reaction")).to_have_attribute("aria-pressed", "true")
        choose(page, original, "Eyes")
        choose(page, original, "Flag: Pakistan", query="flag: pakistan", category="9")
        original.get_by_role("button", name="Celebrate, 1 reaction").click()
        expect(original.get_by_role("button", name="Celebrate, 1 reaction")).to_have_count(0)
        thread.get_by_role("button", name="Close", exact=True).click()
        expect(celebrate).to_have_count(0)
        expect(channel.get_by_role("button", name="Eyes, 1 reaction")).to_have_attribute("aria-pressed", "true")

        page.goto(base + "messages")
        page.get_by_role("button", name="New direct message", exact=True).click()
        dialog = page.get_by_role("dialog", name="New Direct Message", exact=True)
        dialog.locator("select").select_option(index=1)
        dialog.get_by_role("button", name="Start Conversation").click()
        composer = page.get_by_role("textbox", name="Message", exact=True)
        composer.fill("Sample direct reaction")
        composer.press("Enter")
        dm = page.locator('[id^="dm-"]').filter(has_text="Sample direct reaction")
        heart = choose(page, dm, "Heart")
        tone = choose(page, dm, "Thumbs up: medium skin tone", query="thumbs up: medium skin tone")
        page.reload()
        expect(heart).to_have_attribute("aria-pressed", "true")
        expect(tone).to_have_attribute("aria-pressed", "true")
        tone.click()
        expect(tone).to_have_count(0)
        heart.press("Enter")
        expect(heart).to_have_count(0)
        page.reload()
        expect(dm).to_be_visible()
        expect(heart).to_have_count(0)
        expect(tone).to_have_count(0)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert not errors, errors
        print(f"{width}px: Channels, thread, DMs, keyboard, add/remove, exact isolation and reload passed", flush=True)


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
