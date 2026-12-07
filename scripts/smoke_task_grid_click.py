"""Check whole-card task opening without stealing the Done and Actions buttons."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright
from smoke_workflows import Handler


def verify(browser, base, width):
    with browser.new_context(viewport={"width": width, "height": 830}, reduced_motion="reduce") as context:
        page = context.new_page()
        page.goto(base + "tasks?view=grid")
        card = page.locator("[data-task-card]").first
        expect(card).to_be_visible()
        key = card.get_attribute("data-task-card")
        card = page.locator(f'[data-task-card="{key}"]')
        title_button = card.locator("button").nth(1)
        title = title_button.inner_text().strip()
        detail = page.get_by_role("dialog", name=title, exact=True)

        def verify_open():
            expect(detail).to_be_visible()
            query = parse_qs(urlsplit(urlsplit(page.url).fragment).query)
            assert query.get("task") == [key] and query.get("view") == ["grid"], query
            detail.get_by_role("button", name="Close", exact=True).click()
            expect(detail).to_be_hidden()

        # Hit the bottom padding, away from the title and quick actions.
        bounds = card.bounding_box()
        page.mouse.click(bounds["x"] + bounds["width"] * 0.67, bounds["y"] + bounds["height"] - 5)
        verify_open()

        title_button.focus()
        expect(title_button).to_be_focused()
        title_button.press("Enter" if width >= 1024 else "Space")
        verify_open()

        menu_button = card.get_by_role("button", name=f"Actions for {title}", exact=True)
        menu_button.click()
        expect(page.get_by_role("menuitem", name="Open Task", exact=True)).to_be_visible()
        expect(detail).to_be_hidden()
        page.keyboard.press("Escape")
        expect(page.get_by_role("menu")).to_have_count(0)

        done = card.get_by_role("button", name="Mark task as Done", exact=True)
        undo = card.get_by_role("button", name="Mark task as To Do", exact=True)
        before, after = (done, undo) if done.is_visible() else (undo, done)
        before.click()
        expect(after).to_be_visible()
        expect(detail).to_be_hidden()
        after.click()
        expect(before).to_be_visible()
        assert "task=" not in page.url
        print(f"{width}px: whole card and keyboard open the exact task; other card actions distinct", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", required=True)
    parser.add_argument("--chromium")
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{server.server_port}/Flow-sync/#/"
        with sync_playwright() as p, p.chromium.launch(executable_path=args.chromium) as browser:
            for width in (390, 1024, 1440):
                verify(browser, base, width)
