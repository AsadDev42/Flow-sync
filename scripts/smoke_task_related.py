"""Check browser-local task links with the Pages demo on small and wide screens."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright
from smoke_workflows import Handler


def exercise(page, base):
    first_title = "Finalize Kanban board interactive drag and drop"
    second_title = "Universal theme engine with CSS tokens"
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(base + "tasks?project=proj_01&task=task_01")
    first = page.get_by_role("dialog", name=first_title, exact=True)
    related = first.get_by_role("region", name="Related tasks")
    search = related.get_by_label("Find a task in this project")
    expect(search).to_be_visible()
    for title in ("Finalize Kanban", "Setup push notification"):
        search.fill(title)
        expect(related.get_by_text("No unlinked tasks match your search.")).to_be_visible()
    search.fill("Universal theme")
    related.get_by_role("button", name=f"Link {second_title}").click()
    expect(related.get_by_role("link", name=second_title)).to_be_visible()
    search.fill("Universal theme")
    expect(related.get_by_text("No unlinked tasks match your search.")).to_be_visible()
    page.reload()
    related.get_by_role("link", name=second_title).click()
    assert parse_qs(urlsplit(page.url).fragment.split("?", 1)[1]) == {"project": ["proj_01"], "task": ["task_02"]}
    second = page.get_by_role("dialog", name=second_title, exact=True)
    second_related = second.get_by_role("region", name="Related tasks")
    expect(second_related.get_by_role("link", name=first_title)).to_be_visible()
    page.go_back()
    expect(related.get_by_role("link", name=second_title)).to_be_visible()
    related.get_by_role("button", name=f"Unlink {second_title}").click()
    expect(related.get_by_text("No related tasks.")).to_be_visible()
    expect(first.get_by_role("region", name="Dependencies")).to_be_visible()
    page.reload()
    expect(related.get_by_text("No related tasks.")).to_be_visible()
    assert not errors, errors


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", required=True)
    parser.add_argument("--chromium")
    args = parser.parse_args()
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root))
    Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as play:
            browser = play.chromium.launch(executable_path=args.chromium)
            for width in (390, 1440):
                page = browser.new_page(viewport={"width": width, "height": 850}, reduced_motion="reduce")
                page.set_default_timeout(10000)
                try:
                    exercise(page, f"http://127.0.0.1:{server.server_port}/Flow-sync/#/")
                    print(f"{width}px passed: scoped search → link → reload → exact task → back → unlink → reload")
                finally:
                    page.close()
            browser.close()
    finally:
        server.shutdown()


if __name__ == "__main__":
    main()
