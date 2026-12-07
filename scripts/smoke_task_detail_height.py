"""Keep all task details reachable without scrolling the desktop drawer itself."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from smoke_workflows import Handler


def verify(page, base, width, height):
    page.goto(base + "tasks?project=proj_01&task=task_01")
    drawer = page.get_by_role("dialog", name="Finalize Kanban board interactive drag and drop", exact=True)
    expect(drawer).to_be_visible()
    details = drawer.get_by_role("region", name="Task details", exact=True)
    activity = drawer.get_by_role("region", name="Task activity", exact=True)
    title = drawer.get_by_role("textbox", name="Task title", exact=True)
    attachments = details.get_by_role("heading", name="Attachments", exact=True)
    composer = activity.get_by_placeholder("Write a comment...")
    close = drawer.get_by_role("button", name="Close", exact=True)

    if width >= 768:
        assert abs(drawer.bounding_box()["height"] - height) < 2
        assert drawer.evaluate("el => getComputedStyle(el).overflowY") == "clip"
        expect(title).to_be_in_viewport(ratio=1)
        expect(composer).to_be_in_viewport(ratio=1)
        assert height - (composer.bounding_box()["y"] + composer.bounding_box()["height"]) < 72
        initial_composer = composer.bounding_box()

        details.hover(position={"x": 20, "y": height // 2})
        page.mouse.wheel(0, 5000)
        expect(attachments).to_be_in_viewport(ratio=1)
        assert details.evaluate("el => el.scrollTop > 0")
        assert drawer.evaluate("el => el.scrollTop === 0")
        assert composer.bounding_box() == initial_composer
        expect(close).to_be_in_viewport(ratio=1)

        page.mouse.wheel(0, -5000)
        expect(title).to_be_in_viewport(ratio=1)
        assert drawer.evaluate("el => el.scrollTop === 0")
    else:
        expect(activity).to_be_hidden()
        attachments.scroll_into_view_if_needed()
        expect(attachments).to_be_in_viewport(ratio=1)
        assert drawer.evaluate("el => el.scrollTop > 0")
        drawer.get_by_role("button", name="Activity & comments", exact=True).click()
        expect(attachments).to_be_hidden()

    composer.fill(f"Layout check {width}×{height}")
    activity.get_by_role("button", name="Post comment", exact=True).click()
    expect(activity.get_by_text(f"Layout check {width}×{height}", exact=True)).to_be_visible()

    if width >= 768:
        close.click()
    else:
        page.keyboard.press("Escape")
    expect(drawer).to_be_hidden()
    print(f"{width}×{height}: details scroll, composer works, drawer closes")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", required=True)
    parser.add_argument("--chromium")
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{server.server_port}/Flow-sync/#/"
        with sync_playwright() as playwright, playwright.chromium.launch(executable_path=args.chromium) as browser:
            for width, height in ((904, 1254), (1440, 650), (390, 750)):
                with browser.new_context(viewport={"width": width, "height": height}, reduced_motion="reduce") as context:
                    verify(context.new_page(), base, width, height)
