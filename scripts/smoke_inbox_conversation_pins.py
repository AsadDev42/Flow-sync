"""Demo-only pin, unpin, exact reopen and isolated conversation search."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from smoke_chat_sidebar import seed_unread
from smoke_workflows import Handler


def exercise(browser, base, width):
    with browser.new_context(viewport={"width": width, "height": 720}, reduced_motion="reduce") as context:
        page = context.new_page()
        context.route("https://**/*", lambda route: route.abort())
        page.goto(base + "channels")
        peer = seed_unread(page)
        page.reload()
        for route, list_name, id_prefix, search_action, search_field in (
            ("channels", "Channel list", "channel-message-", "Search this channel", "Search channel messages"),
            ("messages", "Conversations", "dm-", "Search this conversation", "Search conversation messages"),
        ):
            page.goto(base + route)
            rail = page.get_by_role("complementary", name=list_name)
            if route == "channels":
                rail.get_by_role("button", name="rail-channel-0").click()
            else:
                rail.get_by_role("button", name=peer).click()
            pane = page.locator(".chat-pane")
            pins_tab = pane.get_by_role("button", name="Pins", exact=True)
            pins_tab.click()
            pins = pane.get_by_role("region", name="Pinned messages")
            expect(pins.get_by_text("No pins yet.", exact=False)).to_be_visible()
            pane.get_by_role("button", name="Chat", exact=True).click()
            bubble = pane.locator(f"[id^='{id_prefix}']").first
            expect(bubble).to_be_visible()
            message_dom_id = bubble.get_attribute("id")
            assert message_dom_id
            bubble.hover()
            bubble.get_by_role("button", name="Message actions", exact=True).click()
            page.get_by_role("menuitem", name="Pin Message", exact=True).click()
            expect(bubble.get_by_text("Pinned", exact=True)).to_be_visible()
            page.reload()
            pins_tab.click()
            button = pins.get_by_role("button")
            expect(button).to_have_count(1)
            button.press("Enter")
            expect(bubble).to_have_attribute("data-linked-message", "true")
            assert page.url.endswith("msg=" + message_dom_id.removeprefix(id_prefix))
            bubble.hover()
            bubble.get_by_role("button", name="Message actions", exact=True).click()
            page.get_by_role("menuitem", name="Unpin Message", exact=True).click()
            pins_tab.click()
            expect(pins.get_by_text("No pins yet.", exact=False)).to_be_visible()

            pane.get_by_role("button", name=search_action, exact=True).click()
            search = pane.get_by_role("textbox", name=search_field)
            search.fill("not-a-match")
            if route == "channels":
                back = pane.get_by_role("button", name="Back to channels", exact=True)
                if back.is_visible():
                    back.click()
                rail.get_by_role("button", name="rail-channel-1").click()
                expect(pane.get_by_role("textbox", name=search_field)).to_have_count(0)
            print(f"{width}px {route}: pin, reload, exact keyboard reopen, unpin and empty state passed", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", required=True)
    parser.add_argument("--chromium")
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        with sync_playwright() as p, p.chromium.launch(executable_path=args.chromium) as browser:
            for width in (320, 1180, 1440):
                exercise(browser, f"http://127.0.0.1:{server.server_port}/Flow-sync/#/", width)
        server.shutdown()
