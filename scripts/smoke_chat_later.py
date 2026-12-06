"""Demo-only chat filtering and private saved-message round trips."""
import argparse
import json
import re
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread
from urllib.parse import parse_qs

from playwright.sync_api import expect, sync_playwright

from smoke_workflows import Handler


def save_message(page, kind, body):
    row = page.locator(f'[id^="{kind}"]').filter(has_text=body)
    expect(row).to_be_visible()
    row.hover()
    row.get_by_role("button", name="Message actions", exact=True).click()
    page.get_by_role("menuitem", name="Save for later", exact=True).click()
    expect(page.get_by_text("Saved for later", exact=True)).to_be_visible()
    keys = page.evaluate("""() => Object.entries(localStorage)
      .filter(([key]) => key.startsWith("flowsync:chat-later:"))
      .map(([, value]) => value)""")
    assert keys and body not in str(keys), keys
    assert all(set(row) == {"messageId", "conversationId"} for value in keys for row in json.loads(value))
    return row


def save_reopen_remove(page, *, kind, body, back_label, route_key, keep=False):
    row = save_message(page, kind, body)
    button = page.get_by_role("button", name=back_label, exact=True)
    if button.is_visible():
        button.click()
    page.get_by_role("button", name=re.compile(r"^Later(?: ?[0-9]+)?$")).click()
    dialog = page.get_by_role("dialog", name="Saved for later", exact=True)
    expect(dialog.get_by_text(body)).to_have_count(0)
    dialog.get_by_role("button", name="Open saved message", exact=False).click()
    expect(dialog).not_to_be_visible()
    params = parse_qs(page.url.split("?", 1)[1])
    assert params[route_key] and params["msg"], page.url
    expect(row).to_have_attribute("data-linked-message", "true")
    page.reload()
    expect(row).to_have_attribute("data-linked-message", "true")
    if keep:
        return params["msg"][0]
    if button.is_visible():
        button.click()
    page.get_by_role("button", name=re.compile(r"^Later(?: ?[0-9]+)?$")).click()
    dialog.get_by_role("button", name="Remove saved message 1", exact=True).click()
    expect(dialog.get_by_text("Nothing saved yet.", exact=False)).to_be_visible()
    dialog.get_by_role("button", name="Close", exact=True).click()


def open_later(page, back_label):
    back = page.get_by_role("button", name=back_label, exact=True)
    if back.is_visible():
        back.click()
    page.get_by_role("button", name=re.compile(r"^Later(?: ?[0-9]+)?$")).click()
    return page.get_by_role("dialog", name="Saved for later", exact=True)


def cross_type(page, base, dm_message_id):
    # Existing exact-reopen tests already created both source conversations.
    page.goto(base + "channels")
    page.get_by_role("button", name="later-demo", exact=False).first.click()
    channel_body = "Sample channel content"
    channel_row = save_message(page, "channel-message-", channel_body)
    channel_message_id = channel_row.get_attribute("id").removeprefix("channel-message-")

    page.goto(base + "messages")
    dialog = open_later(page, "Back to conversations")
    expect(dialog.get_by_role("button", name="Open saved message", exact=False)).to_have_count(2)
    expect(dialog.get_by_text(channel_body)).to_have_count(0)
    dialog.get_by_role("button", name="Direct messages", exact=True).click()
    expect(dialog.get_by_role("button", name="Open saved message", exact=False)).to_have_count(1)
    dialog.get_by_role("button", name="Channels", exact=True).click()
    dialog.get_by_role("button", name="Open saved message", exact=False).click()
    expect(dialog).not_to_be_visible()
    assert "/channels?" in page.url
    expect(page.locator(f"#channel-message-{channel_message_id}")).to_have_attribute("data-linked-message", "true")

    dm_body = "Private sample content that should not be saved"
    page.goto(base + "channels")
    dialog = open_later(page, "Back to channels")
    expect(dialog.get_by_role("button", name="Open saved message", exact=False)).to_have_count(2)
    expect(dialog.get_by_text(dm_body)).to_have_count(0)
    dialog.get_by_role("button", name="Direct messages", exact=True).click()
    expect(dialog.get_by_role("button", name="Open saved message", exact=False)).to_have_count(1)
    dialog.get_by_role("button", name="Open saved message", exact=False).click()
    expect(dialog).not_to_be_visible()
    assert "/messages?" in page.url
    expect(page.locator(f"#dm-{dm_message_id}")).to_have_attribute("data-linked-message", "true")
    dialog = open_later(page, "Back to conversations")
    dialog.get_by_role("button", name="Channels", exact=True).click()
    dialog.get_by_role("button", name="Remove saved message 1", exact=True).click()
    expect(dialog.get_by_text("No saved channel messages.")).to_be_visible()
    dialog.get_by_role("button", name="Direct messages", exact=True).click()
    expect(dialog.get_by_role("button", name="Open saved message", exact=False)).to_have_count(1)


def exercise(browser, base, width):
    context = browser.new_context(viewport={"width": width, "height": 852}, reduced_motion="reduce")
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.set_default_timeout(10000)
    page.goto(base + "channels")
    filters = page.get_by_role("group", name="Conversation filters")
    unread = filters.get_by_role("button", name="Unread", exact=False)
    unread.click()
    expect(unread).to_have_attribute("aria-pressed", "true")
    filters.get_by_role("button", name="All", exact=True).click()
    expect(unread).to_have_attribute("aria-pressed", "false")
    page.get_by_role("button", name="New channel", exact=True).click()
    page.get_by_placeholder("e.g. marketing").fill("Later demo")
    page.get_by_role("button", name="Create", exact=True).click()
    composer = page.get_by_role("textbox", name="Channel message")
    composer.fill("Sample channel content")
    page.get_by_role("button", name="Send channel message").click()
    save_reopen_remove(page, kind="channel-message-", body="Sample channel content", back_label="Back to channels", route_key="channel")

    page.goto(base + "messages")
    unread = page.get_by_role("group", name="Conversation filters").get_by_role("button", name="Unread", exact=False)
    unread.click()
    expect(unread).to_have_attribute("aria-pressed", "true")
    page.get_by_role("group", name="Conversation filters").get_by_role("button", name="All", exact=True).click()
    page.get_by_role("button", name="New direct message", exact=True).click()
    conversation = page.get_by_role("dialog", name="New Direct Message", exact=True)
    conversation.locator("select").select_option(index=1)
    conversation.get_by_role("button", name="Start Conversation").click()
    composer = page.get_by_role("textbox", name="Message", exact=True)
    composer.fill("Private sample content that should not be saved")
    composer.press("Enter")
    dm_message_id = save_reopen_remove(page, kind="dm-", body="Private sample content that should not be saved", back_label="Back to conversations", route_key="chat", keep=True)
    cross_type(page, base, dm_message_id)
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert not errors, errors
    print(f"{width}px: channel and DM unread filters, save, exact reopening, reload, removal and shared cross-type Later PASS", flush=True)
    context.close()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", required=True)
    parser.add_argument("--chromium")
    args = parser.parse_args()
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root))
    Thread(target=server.serve_forever, daemon=True).start()
    try:
        base = f"http://127.0.0.1:{server.server_port}/Flow-sync/#/"
        with sync_playwright() as play:
            browser = play.chromium.launch(executable_path=args.chromium)
            for width in (390, 1440):
                exercise(browser, base, width)
            browser.close()
    finally:
        server.shutdown()


if __name__ == "__main__":
    main()
