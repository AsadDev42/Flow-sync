"""Catch-up journey on the sample Pages build from the chat conversation list."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from smoke_workflows import Handler


def exercise(browser, base, width):
    with browser.new_context(viewport={"width": width, "height": 850}, reduced_motion="reduce") as context:
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.set_default_timeout(12000)
        page.goto(base + "channels")
        trigger = page.get_by_role("button", name="Chat Catch-up", exact=True)
        expect(trigger).to_be_visible()
        page.evaluate("""() => {
          const key = 'flowsync_local_db_v1';
          const db = JSON.parse(localStorage.getItem(key));
          const workspace = 'ws_flowsync_main';
          const me = 'usr_asad_01';
          db.messages = []; // Isolate this disposable demo context from default seed conversations.
          const add = (id, name, direct, restricted, myMembership, peer, minute) => {
            db.channels.push({id, name, workspace_id: workspace, is_direct: direct, is_private: restricted});
            if (myMembership) db.channel_members.push({id: id+'-mine', channel_id: id, user_id: me, workspace_id: workspace});
            if (direct) db.channel_members.push({id: id+'-peer', channel_id: id, user_id: peer, workspace_id: workspace});
            db.messages.push({id: id+'-first', channel_id: id, user_id: peer, content: id+' unread first',
              message_type: 'text', created_at: new Date(Date.UTC(2021,0,1,8,minute)).toISOString()});
            db.messages.push({id: id+'-latest', channel_id: id, user_id: peer, content: id+' unread latest',
              message_type: 'text', created_at: new Date(Date.UTC(2021,0,1,8,minute+1)).toISOString()});
          };
          add('catchup-channel', 'catchup-team', false, false, false, 'usr_sarah_02', 17);
          add('catchup-dm-a', 'Catch-up DM A', true, true, true, 'usr_sarah_02', 13);
          const other = db.profiles.find(profile => profile.id !== me && profile.id !== 'usr_sarah_02');
          add('catchup-dm-b', 'Catch-up DM B', true, true, true, other.id, 15);
          add('catchup-forbidden', 'not-in-my-channel', false, true, false, 'usr_sarah_02', 21);
          localStorage.setItem(key, JSON.stringify(db));
          sessionStorage.setItem('test-catchup-peer', other.name);
        }""")
        page.reload()
        peer = page.evaluate("sessionStorage.getItem('test-catchup-peer')")

        def show():
            trigger.click()
            dialog = page.get_by_role("dialog", name="Chat Catch-up", exact=True)
            expect(dialog).to_be_visible()
            return dialog

        dialog = show()
        expect(dialog.get_by_text("not-in-my-channel", exact=False)).to_have_count(0)
        dialog.get_by_role("button", name="Channels", exact=True).click()
        expect(dialog.get_by_role("button", name="Sarah", exact=False)).to_have_count(0)
        expect(dialog.get_by_role("button", name="#catchup-team", exact=False)).to_contain_text("2 unread")
        dialog.get_by_role("button", name="#catchup-team", exact=False).click()
        expect(page.locator("#channel-message-catchup-channel-first")).to_have_attribute("data-linked-message", "true")
        assert "msg=catchup-channel-first" in page.url

        dialog = show()
        expect(dialog.get_by_role("button", name="#catchup-team", exact=False)).to_have_count(0)
        dialog.get_by_role("button", name="Direct messages", exact=True).click()
        dialog.get_by_role("button", name="Sarah", exact=False).click()
        expect(page.locator("#dm-catchup-dm-a-first")).to_have_attribute("data-linked-message", "true")

        dialog = show()
        expect(dialog.get_by_role("button", name="Sarah", exact=False)).to_have_count(0)
        dialog.get_by_role("button", name=peer, exact=False).click()
        expect(page.locator("#dm-catchup-dm-b-first")).to_have_attribute("data-linked-message", "true")
        assert "msg=catchup-dm-b-first" in page.url

        dialog = show()
        expect(dialog.get_by_text("You’re caught up in this workspace.")).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert not errors, errors
        print(f"{width}px: scoped queue, counts, channels, same-route DM handoff and read completion PASS", flush=True)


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
