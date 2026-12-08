"""Quick Find on the isolated 300-person demo; no concurrency or server-auth claims."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from smoke_account_tools import open_account_tool
from smoke_workflows import Handler


def exercise(page, base, width):
    issues = []
    page.on("pageerror", lambda error: issues.append(str(error)))
    page.goto(base + "dashboard")
    if width < 1024:
        page.get_by_role("button", name="Open workspace navigation").click()
    open_account_tool(page, "Scale demo")
    scale = page.get_by_role("dialog", name="Explore a scale demo")
    scale.get_by_text("300 people", exact=False).click()
    scale.get_by_role("button", name="Open sample workspace", exact=True).click()
    expect(page.get_by_role("heading", name="Atlas Launch", exact=True).first).to_be_visible()

    trigger = page.get_by_role("button", name="Search workspace", exact=True)
    trigger.focus()
    trigger.press("Enter")
    search = page.get_by_role("dialog", name="Quick find")
    field = search.get_by_role("searchbox", name="Search by name")
    expect(field).to_be_focused()
    field.fill("definitely-no-sample-match")
    expect(search.get_by_text("No matches.", exact=False)).to_be_visible()
    field.fill("Atlas Launch")
    project = search.get_by_role("link", name="Atlas Launch Project", exact=True)
    expect(project).to_be_visible()
    field.press("Tab")
    expect(project).to_be_focused()
    project.press("Enter")
    expect(page.get_by_role("dialog", name="Atlas Launch", exact=False)).to_be_visible()
    assert "project=sd300_p0" in page.url
    page.keyboard.press("Escape")

    trigger.click()
    field.fill("Atlas: Verify mobile handoff")
    search.get_by_role("link", name="Atlas: Verify mobile handoff Task · Atlas Launch").click()
    expect(page.get_by_role("dialog", name="Atlas: Verify mobile handoff", exact=False)).to_be_visible()
    assert "task=" in page.url
    page.keyboard.press("Escape")
    trigger.click()
    field.press("Escape")
    expect(trigger).to_be_focused()
    page.goto(base + "files")
    filename = "Three hundred demo QA note.txt"
    page.locator('input[type="file"]').set_input_files({
        "name": filename, "mimeType": "text/plain", "buffer": b"Sample file for scoped Quick Find",
    })
    expect(page.get_by_text("File uploaded successfully", exact=True)).to_be_visible()
    trigger.click()
    field.fill("Three hundred demo QA note")
    search.get_by_role("link", name=filename + " File", exact=True).click()
    expect(page.get_by_role("dialog", name=filename, exact=False)).to_be_visible()
    assert "#/files?file=" in page.url
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert not issues, issues
    print(f"{width}px: 300-person project/task/file Quick find, exact links, empty state and keyboard PASS", flush=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", required=True)
    parser.add_argument("--chromium")
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{server.server_port}/Flow-sync/#/"
        with sync_playwright() as p, p.chromium.launch(executable_path=args.chromium) as browser:
            for width in (390, 1440):
                with browser.new_context(viewport={"width": width, "height": 850}, reduced_motion="reduce") as ctx:
                    exercise(ctx.new_page(), base, width)
        server.shutdown()


if __name__ == "__main__":
    main()
