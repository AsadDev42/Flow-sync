"""Regression coverage for chat history and keyboard-accessible demo invites."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from smoke_chat_sidebar import seed_unread
from smoke_workflows import Handler


def chat_history(browser, base):
    with browser.new_context(viewport={"width": 390, "height": 850}, reduced_motion="reduce") as context:
        page = context.new_page()
        page.goto(base + "channels")
        expect(page.get_by_role("button", name="Chat Catch-up", exact=True)).to_be_visible()
        seed_unread(page)
        peer = page.evaluate("""() => JSON.parse(localStorage.getItem('flowsync_local_db_v1')).profiles.find(p => p.id !== 'usr_asad_01').name""")
        page.reload()
        for route, rail, row_name, back_name in [
            ("channels", "Channel list", "rail-channel-0", "Back to channels"),
            ("messages", "Conversations", peer, "Back to conversations"),
        ]:
            page.goto(base + route)
            listing = page.get_by_role("complementary", name=rail)
            listing.get_by_text(row_name, exact=True).first.click()
            back = page.get_by_role("button", name=back_name, exact=True)
            expect(back).to_be_visible()
            url = page.url
            assert "?" in url
            page.go_back()
            expect(listing).to_be_visible()
            expect(back).to_be_hidden()
            page.go_forward()
            expect(page).to_have_url(url)
            expect(back).to_be_visible()
            back.click()
            expect(listing).to_be_visible()
            page.go_back()
            expect(page).to_have_url(url)
            expect(back).to_be_visible()
    print("390px chat panes follow browser and in-app Back/Forward", flush=True)


def invite_focus(browser, base):
    with browser.new_context(viewport={"width": 320, "height": 300}, reduced_motion="reduce") as context:
        page = context.new_page()
        page.goto(base + "settings?tab=team")
        trigger = page.get_by_role("button", name="Invite Member", exact=True)
        trigger.click()
        form = page.get_by_role("dialog", name="Invite Team Member", exact=True)
        expect(form).to_contain_text("This demo sends no email.")
        expect(form).to_be_in_viewport(ratio=1)
        form.get_by_label("Full Name", exact=True).fill("FlowSync QA")
        form.get_by_label("Email Address", exact=True).fill("flow-settings-qa@example.test")
        form.get_by_role("button", name="Create Invite Link", exact=True).click()
        result = page.get_by_role("dialog", name="Invite link ready", exact=True)
        expect(result.get_by_role("textbox", name="Invite link for flow-settings-qa@example.test", exact=True)).to_be_focused()
        page.keyboard.press("Escape")
        expect(result).to_be_hidden()
        expect(trigger).to_be_focused()
    print("320x300 demo invite scrolls; generated link and restored trigger get focus", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", required=True)
    parser.add_argument("--chromium")
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{server.server_port}/Flow-sync/#/"
        with sync_playwright() as p, p.chromium.launch(executable_path=args.chromium) as browser:
            chat_history(browser, base)
            invite_focus(browser, base)
