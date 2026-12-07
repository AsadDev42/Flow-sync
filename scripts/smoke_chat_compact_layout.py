"""Verify Channels and DMs remain split when the workspace has enough room."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from smoke_chat_sidebar import seed_unread
from smoke_theme_toggle import set_theme
from smoke_workflows import Handler


def exercise(browser, base):
    with browser.new_context(viewport={"width": 1180, "height": 680}, reduced_motion="reduce") as context:
        page = context.new_page()
        page.set_default_timeout(10000)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(base + "channels")
        expect(page.get_by_role("heading", level=1, name="Channels", exact=True)).to_be_visible()
        first_peer = seed_unread(page)
        set_theme(page, "Dark")
        page.reload()
        cases = (
            ("channels", "Channel list", "No channel selected", "rail-channel-0",
             page.get_by_role("textbox", name="Channel message"), "Back to channels", "channel"),
            ("messages", "Conversations", "Open a conversation", first_peer,
             page.get_by_role("region", name="Conversation", exact=True), "Back to conversations", "chat"),
        )
        for route, list_name, empty, row_name, pane, back_label, param in cases:
            page.set_viewport_size({"width": 1180, "height": 680})
            page.goto(base + route)
            rail = page.get_by_role("complementary", name=list_name)
            back = page.get_by_role("button", name=back_label, exact=True)
            expect(rail).to_be_visible()
            expect(page.get_by_text(empty, exact=True)).to_be_visible()
            rail.get_by_role("button", name=row_name).click()
            expect(pane).to_be_visible()
            expect(rail).to_be_visible()
            expect(back).to_be_hidden()
            layout = page.locator(".chat-layout")
            compact = rail.bounding_box()["width"]
            assert 210 <= compact <= 263, (route, compact, layout.bounding_box())
            assert rail.evaluate("el => el.scrollWidth <= el.clientWidth"), (route, page.viewport_size, rail.evaluate("el => [el.scrollWidth, el.clientWidth]"))
            assert pane.bounding_box()["x"] >= rail.bounding_box()["x"] + compact - 1
            selected = page.url
            assert f"?{param}=" in selected
            page.set_viewport_size({"width": 1100, "height": 680})
            expect(pane).to_be_visible()
            expect(rail).to_be_visible()
            assert rail.evaluate("el => el.scrollWidth <= el.clientWidth"), (route, page.viewport_size, rail.evaluate("el => [el.scrollWidth, el.clientWidth]"))
            # Exercise a wider fallback font without changing the actual app scale.
            style = page.add_style_tag(content=".chat-list h1, .chat-list a { letter-spacing: 0.08em; }")
            link = rail.get_by_role("link", name="Direct messages" if route == "channels" else "Channels", exact=True)
            expect(link).to_be_in_viewport(ratio=1)
            assert link.evaluate("""el => {
                const box = el.getBoundingClientRect();
                const text = document.createRange();
                text.selectNodeContents(el.querySelector("span"));
                return [...text.getClientRects(), el.querySelector("svg").getBoundingClientRect()]
                    .every(rect => rect.left >= box.left - 1 && rect.right <= box.right + 1);
            }"""), route
            style.evaluate("el => el.remove()")
            page.set_viewport_size({"width": 1728, "height": 1000})
            expect(pane).to_be_visible()
            expect(rail).to_be_visible()
            page.wait_for_function(
                "([name, width]) => Math.abs(document.querySelector(`aside[aria-label=\"${name}\"]`).getBoundingClientRect().width - width) <= 1",
                arg=[list_name, 256 if route == "channels" else 288],
            )
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            page.set_viewport_size({"width": 390, "height": 740})
            expect(pane).to_be_visible()
            expect(rail).to_be_hidden()
            expect(back).to_be_visible()
            assert page.url == selected
            page.reload()
            expect(pane).to_be_visible()
            back.click()
            expect(rail).to_be_visible()
            expect(pane).to_be_hidden()
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            print(f"{route}: 1100/1180px split, 1728px unchanged, 390px Back and deep-link reload PASS", flush=True)
        assert not errors, errors


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", required=True)
    parser.add_argument("--chromium")
    args = parser.parse_args()
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root))
    Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as play:
            with play.chromium.launch(executable_path=args.chromium) as browser:
                exercise(browser, f"http://127.0.0.1:{server.server_port}/Flow-sync/#/")
    finally:
        server.shutdown()
        server.server_close()
