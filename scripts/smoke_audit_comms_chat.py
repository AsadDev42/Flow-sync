"""Verify files, reports and labelled composer controls in compact chat."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from smoke_chat_sidebar import seed_unread
from smoke_workflows import Handler


def fits(control, pane):
    box, target = pane.bounding_box(), control.bounding_box()
    assert target["x"] >= box["x"] - 1, target
    assert target["x"] + target["width"] <= box["x"] + box["width"] + 1, (box, target)


def exercise(browser, base, width):
    with browser.new_context(viewport={"width": width, "height": 760}, reduced_motion="reduce") as context:
        page = context.new_page()
        page.goto(base + "channels")
        expect(page.get_by_role("heading", name="Channels", exact=True, level=1)).to_be_visible()
        first_peer = seed_unread(page)
        page.reload()
        for route, rail, row, reports, send in (
            ("channels", "Channel list", "rail-channel-0", "Channel Reports", "Send channel message"),
            ("messages", "Conversations", first_peer, "Conversation Reports", "Send direct message"),
        ):
            page.goto(base + route)
            page.get_by_role("complementary", name=rail).get_by_role("button", name=row).click()
            pane = page.locator(".chat-pane")
            attachments = pane.get_by_role("button", name="Attach files", exact=True)
            expect(attachments).to_be_visible()
            attachments.press("Enter")
            expect(page.get_by_role("menuitem", name="Upload Document")).to_be_visible()
            page.keyboard.press("Escape")
            expect(pane.get_by_role("button", name="Add emoji", exact=True)).to_be_visible()
            expect(pane.get_by_role("button", name="Record voice note", exact=True)).to_be_visible()
            expect(pane.get_by_role("button", name="@", exact=True)).to_have_count(0)

            filename = "very_long_unbroken_attachment_filename_for_chat_panel_layout.txt"
            pane.get_by_role("button", name="Files", exact=True).click()
            file_button = pane.get_by_role("button", name="Attach to message", exact=True)
            fits(file_button, pane)
            with page.expect_file_chooser() as chooser:
                file_button.click()
            chooser.value.set_files({"name": filename, "mimeType": "text/plain", "buffer": b"Sample test content"})
            pane.get_by_role("button", name=send).click()
            pane.get_by_role("button", name="Files", exact=True).click()
            link = pane.get_by_role("link", name=filename, exact=False)
            expect(link).to_be_visible()
            assert link.evaluate("el => el.scrollWidth <= el.clientWidth")
            fits(link, pane)

            pane.get_by_role("button", name="Reports", exact=True).click()
            expect(pane.get_by_role("heading", name=reports, exact=True)).to_be_visible()
            if route == "messages":
                for action in ("SOD Report", "EOD Report"):
                    button = pane.get_by_role("button", name=action, exact=True)
                    fits(button, pane)
                    button.click()
                    expect(page.get_by_role("dialog")).to_be_visible()
                    page.keyboard.press("Escape")
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            print(f"{width}px {route}: labelled composer tools, file attach/send, report actions and viewport fit PASS", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", required=True)
    parser.add_argument("--chromium")
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        with sync_playwright() as p, p.chromium.launch(executable_path=args.chromium) as browser:
            for width in (320, 390, 1180, 1440):
                exercise(browser, f"http://127.0.0.1:{server.server_port}/Flow-sync/#/", width)
        server.shutdown()
