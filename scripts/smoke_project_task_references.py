"""Verify personal cross-project references in the 300-person Pages demo."""
import argparse
import re
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from smoke_account_tools import open_account_tool
from smoke_workflows import Handler


def verify(page, base, width):
    page.set_default_timeout(8000)
    page.route("https://**/*", lambda route: route.abort())
    page.goto(base + "dashboard")
    if width < 1024:
        page.get_by_role("button", name="Open workspace navigation").click()
    open_account_tool(page, "Scale demo")
    sample = page.get_by_role("dialog", name="Explore a scale demo")
    sample.get_by_text("300 people", exact=False).click()
    sample.get_by_role("button", name="Open sample workspace", exact=True).click()
    expect(page.get_by_role("heading", name="Atlas Launch", exact=True).first).to_be_visible()

    target = base + "projects/sd300_p1"
    task_title = "Atlas: Verify mobile handoff"
    page.goto(target)
    expect(page.get_by_role("heading", name="Harbor Onboarding", exact=True)).to_be_visible()
    owned_tab = page.get_by_role("tab", name=re.compile(r"^Tasks · \d+$"))
    owned_label = owned_tab.inner_text()
    owned_tab.click()
    query = page.get_by_role("searchbox", name="Find an existing task")
    query.fill(task_title)
    page.get_by_role("button", name="Link " + task_title, exact=True).click()
    expect(page.get_by_text("Reference added. The original task is unchanged.", exact=True)).to_be_visible()
    expect(owned_tab).to_have_text(owned_label)

    page.reload()
    owned_tab.click()
    links = page.get_by_role("list", name="Linked tasks", exact=True)
    canonical = links.get_by_role("link", name=task_title + " From Atlas Launch", exact=True)
    expect(canonical).to_be_visible()
    href = canonical.get_attribute("href")
    assert "project=sd300_p0" in href and "task=" in href, href
    canonical.click()
    expect(page.get_by_role("dialog", name=task_title, exact=True)).to_be_visible()
    source_url = page.url

    page.goto(target)
    owned_tab.click()
    page.get_by_role("button", name="Unlink " + task_title, exact=True).click()
    expect(page.get_by_text("Reference removed. The original task is unchanged.", exact=True)).to_be_visible()
    expect(owned_tab).to_have_text(owned_label)
    page.reload()
    owned_tab.click()
    expect(page.get_by_text("No linked tasks available.", exact=True)).to_be_visible()
    page.goto(source_url)
    expect(page.get_by_role("dialog", name=task_title, exact=True)).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    print(f"{width}px: link → retained project count → reload → exact source → unlink → source unchanged PASS", flush=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", required=True)
    parser.add_argument("--chromium")
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{server.server_port}/Flow-sync/#/"
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(executable_path=args.chromium)
            for width in (390, 1440):
                with browser.new_context(viewport={"width": width, "height": 850}, reduced_motion="reduce") as ctx:
                    verify(ctx.new_page(), base, width)
            browser.close()
        server.shutdown()


if __name__ == "__main__":
    main()
