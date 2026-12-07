"""Normal demo UI only: project assignment, Client projects and board, reload."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from smoke_account_tools import open_account_tool
from smoke_workflows import Handler


def choose_role(page, base, width, role):
    page.goto(base + "dashboard")
    if width < 1024:
        page.get_by_role("button", name="Open workspace navigation").click()
    open_account_tool(page, "Workspace guide")
    picker = page.get_by_label("Preview a demo role")
    picker.select_option(role)
    if picker.is_visible():
        page.keyboard.press("Escape")
    expect(picker).to_be_hidden()


def exercise(browser, base, width, baseline):
    with browser.new_context(viewport={"width": width, "height": 850}, reduced_motion="reduce") as context:
        page = context.new_page()
        page.set_default_timeout(12000)
        project = "FlowSync Web Platform"
        page.goto(base + "projects")
        card = page.get_by_role("button", name=project, exact=True)
        card.click()
        detail = page.get_by_role("dialog", name=project)
        detail.get_by_role("tab", name="Members", exact=True).click()
        detail.get_by_role("combobox").click()
        page.get_by_role("option", name="Asad Farooq", exact=False).click()
        detail.get_by_role("button", name="Add Member", exact=True).click()
        expect(detail.get_by_text("Asad Farooq", exact=True)).to_be_visible()

        choose_role(page, base, width, "Client")
        page.goto(base + "projects")
        if baseline:
            expect(page.get_by_text("No projects yet", exact=True)).to_be_visible()
            expect(card).to_have_count(0)
            print(f"{width}px baseline: Add Member persists in the panel, but Client Projects hides the shared project.")
            return
        expect(card).to_be_visible()
        expect(page.get_by_role("button", name="Mobile App Architecture", exact=True)).to_have_count(0)
        page.reload()
        expect(card).to_be_visible()
        card.click()
        detail.get_by_role("link", name="Open project workspace").click()
        expect(page.get_by_role("heading", name=project, level=1)).to_be_visible()
        page.reload()
        expect(page.get_by_role("heading", name=project, level=1)).to_be_visible()
        page.get_by_role("button", name="Open task board", exact=True).click()
        expect(page.get_by_role("heading", name="Finalize Kanban board interactive drag and drop", exact=True)).to_be_visible()
        expect(page.get_by_role("button", name="Add Column", exact=True)).to_have_count(0)

        choose_role(page, base, width, "Owner")
        page.goto(base + "projects")
        card.click()
        detail.get_by_role("tab", name="Members", exact=True).click()
        detail.get_by_role("button", name="Remove Asad Farooq from project", exact=True).click()
        expect(detail.get_by_role("button", name="Remove Asad Farooq from project", exact=True)).to_have_count(0)
        choose_role(page, base, width, "Client")
        page.goto(base + "projects")
        expect(page.get_by_text("No projects yet", exact=True)).to_be_visible()
        expect(card).to_have_count(0)
        print(f"{width}px: real Owner add/remove, exact Client list/board/deep-link and reload passed.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", required=True)
    parser.add_argument("--chromium")
    parser.add_argument("--baseline", action="store_true")
    args = parser.parse_args()
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root))
    Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as p, p.chromium.launch(executable_path=args.chromium) as browser:
            for width in (390, 1440):
                exercise(browser, f"http://127.0.0.1:{server.server_port}/Flow-sync/#/", width, args.baseline)
    finally:
        server.shutdown()
