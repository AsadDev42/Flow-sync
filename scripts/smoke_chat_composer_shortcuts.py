"""Test real chat composer shortcuts on isolated Pages demo fixtures."""
import argparse
from base64 import b64decode
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from smoke_chat_sidebar import seed_unread
from smoke_workflows import Handler


def exercise(browser, base, width):
    with browser.new_context(viewport={"width": width, "height": 825}, reduced_motion="reduce") as context:
        page = context.new_page()
        page.goto(base + "channels")
        expect(page.get_by_role("heading", name="Channels", exact=True, level=1)).to_be_visible()
        person = seed_unread(page)
        for route, rail, row, input_name, send in (
            ("channels", "Channel list", "rail-channel-0", "Channel message", "Send channel message"),
            ("messages", "Conversations", person, "Message", "Send direct message"),
        ):
            page.goto(base + route)
            page.reload()
            page.get_by_role("complementary", name=rail).get_by_role("button", name=row).click()
            pane = page.locator(".chat-pane")
            composer = pane.get_by_role("textbox", name=input_name, exact=True)
            composer.fill("Please review")
            composer.evaluate("input => input.setSelectionRange(7, 7)")
            expect(pane.get_by_role("button", name="Add emoji", exact=True)).to_be_visible()
            mention = pane.get_by_role("button", name="Mention someone", exact=True)
            mention.focus()
            mention.press("Enter")
            picker = page.get_by_role("dialog", name="Mention someone", exact=True)
            search = picker.get_by_role("textbox", name="Find someone to mention", exact=True)
            expect(search).to_be_focused()
            search.fill("no matching teammate")
            expect(picker.get_by_text("No matching participants.")).to_be_visible()
            search.fill(person)
            picker.get_by_role("button", name=person, exact=True).click()
            expect(picker).to_be_hidden()
            expect(composer).to_be_focused()
            expect(composer).to_have_value(f"Please @{person} review")
            exact = f"{route} mention and quick attachment.txt"
            with page.expect_file_chooser() as chooser:
                pane.get_by_role("button", name="Choose attachment", exact=True).click()
            chooser.value.set_files({"name": exact, "mimeType": "text/plain", "buffer": b"Sample composer action"})
            expect(pane.get_by_role("button", name=f"Remove attachment {exact}")).to_be_visible()
            pane.get_by_role("button", name=send, exact=True).click()
            expect(pane.get_by_text(f"Please @{person} review", exact=True)).to_be_visible()
            expect(pane.get_by_role("link", name=exact)).to_be_visible()
            expect(pane.get_by_role("button", name="Record voice note", exact=True)).to_be_visible()
            expect(pane.get_by_role("button", name="Record video", exact=True)).to_have_count(int(route == "messages"))

            gif = pane.get_by_role("button", name="Attach GIF", exact=True)
            send_button = pane.get_by_role("button", name=send, exact=True)
            assert gif.bounding_box()["x"] + gif.bounding_box()["width"] <= send_button.bounding_box()["x"]
            expect(pane.locator('input[type="file"][accept="image/gif,.gif"]')).to_have_count(1)
            composer.fill("GIF draft stays")
            with page.expect_file_chooser() as cancelled:
                gif.focus()
                gif.press("Enter")
            cancelled.value.set_files([])
            expect(composer).to_have_value("GIF draft stays")
            with page.expect_file_chooser() as rejected:
                gif.click()
            rejected.value.set_files({"name": "wrong.gif", "mimeType": "image/gif", "buffer": b"not actually a gif format"})
            expect(page.get_by_text("Choose a valid .gif image.", exact=True)).to_be_visible()
            expect(pane.get_by_role("button", name="Remove attachment wrong.gif")).to_have_count(0)
            expect(composer).to_have_value("GIF draft stays")
            payload = {"name": f"{route}-example.gif", "mimeType": "image/gif",
                       "buffer": b64decode("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7")}
            with page.expect_file_chooser() as retry:
                gif.click()
            retry.value.set_files(payload)
            expect(pane.get_by_role("button", name=f"Remove attachment {payload['name']}")).to_be_visible()
            send_button.click()
            expect(pane.get_by_text("GIF draft stays", exact=True)).to_be_visible()
            rendered = pane.locator('img[alt="attachment"]').last
            expect(rendered).to_be_visible()
            rendered.evaluate("image => image.decode()")
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        print(f"{width}px: channel and DM scoped mentions, composer focus, attachment, GIF cancel/reject/retry/send, audio/video affordances PASS")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", required=True)
    parser.add_argument("--chromium")
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        with sync_playwright() as play, play.chromium.launch(executable_path=args.chromium) as browser:
            base = f"http://127.0.0.1:{server.server_port}/Flow-sync/#/"
            for width in (320, 390, 1180):
                exercise(browser, base, width)
        server.shutdown()
