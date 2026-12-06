"""Verify local follow, unread, reload, open and unfollow on mobile and desktop."""
import argparse
import re
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from smoke_workflows import Handler


def exercise(browser, base, width):
    with browser.new_context(viewport={"width": width, "height": 850}, reduced_motion="reduce") as context:
        page = context.new_page()
        page.set_default_timeout(10000)
        page.goto(base + "channels")
        page.get_by_role("button", name="New channel", exact=True).click()
        page.get_by_placeholder("e.g. marketing").fill("Follow example")
        page.get_by_role("button", name="Create", exact=True).click()
        message = "Northstar design reviews"
        page.get_by_role("textbox", name="Channel message").fill(message)
        page.get_by_role("button", name="Send channel message").click()
        row = page.locator('[id^="channel-message-"]').filter(has_text=message)
        row.hover()
        root_id = row.get_attribute("id").removeprefix("channel-message-")
        row.get_by_role("button", name="Message actions", exact=True).click()
        page.get_by_role("menuitem", name="Reply in thread", exact=True).click()
        thread = page.get_by_role("dialog", name="Thread", exact=True)
        thread.get_by_role("button", name="Follow thread", exact=True).click()
        expect(thread.get_by_role("button", name="Unfollow thread", exact=True)).to_be_visible()
        thread.get_by_role("textbox", name="Reply", exact=True).fill("Own reply is not unread")
        thread.get_by_role("button", name="Send reply", exact=True).click()
        expect(thread.get_by_text("Own reply is not unread", exact=True)).to_be_visible()
        thread.get_by_role("button", name="Close", exact=True).click()
        # Insert an inbound reply into the isolated sample backend; real device sync is out of scope.
        page.evaluate("""rootId => {
          const key = 'flowsync_local_db_v1';
          const db = JSON.parse(localStorage.getItem(key));
          const root = db.messages.find(m => m.id === rootId);
          const date = new Date(Date.now() + 5000).toISOString();
          db.messages.push({id: 'test-inbound-reply', channel_id: root.channel_id,
            user_id: 'usr_sarah_02', content: 'New feedback from another person',
            message_type: 'text', parent_id: rootId, thread_only: true, created_at: date});
          localStorage.setItem(key, JSON.stringify(db));
          const values = Object.entries(localStorage).filter(([key]) => key.startsWith('flowsync:thread-follows:'));
          if (values.length !== 1 || JSON.stringify(values).includes(root.content)) throw Error('Unexpected stored content');
        }""", root_id)
        page.reload()
        following = page.get_by_role("button", name="Following", exact=False)
        expect(following).to_contain_text("1 new")
        following.click()
        view = page.get_by_role("region", name="Followed threads")
        open_thread = view.get_by_role("button", name=re.compile(r"^" + re.escape(message)))
        expect(open_thread).to_contain_text("1 new")
        open_thread.click()
        expect(thread.get_by_text("New feedback from another person", exact=True)).to_be_visible()
        thread.get_by_role("button", name="Close", exact=True).click()
        expect(following).not_to_contain_text("new")
        expect(open_thread).not_to_contain_text("new")
        page.reload()
        following.click()
        expect(open_thread).not_to_contain_text("new")
        view.get_by_role("button", name=f"Unfollow {message}", exact=True).click()
        expect(view.get_by_text("No followed threads.", exact=False)).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        print(f"{width}px: follow, inbound-only count, reload, exact original/replies, mark seen, unfollow passed", flush=True)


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
