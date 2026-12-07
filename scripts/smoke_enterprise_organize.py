"""Verify workspace file search, stable calendar links and SOP creator filters."""
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import argparse

from playwright.sync_api import expect, sync_playwright
from smoke_operations import Handler


def select(page, label, option):
    page.get_by_role("combobox", name=label, exact=True).click()
    page.get_by_role("option", name=option, exact=True).click()


def files(page, base):
    page.goto(base + "files")
    expect(page.get_by_role("heading", name="Files & Documents", exact=True)).to_be_visible()
    page.get_by_role("button", name="New", exact=True).click()
    page.get_by_role("menuitem", name="Create Folder", exact=True).click()
    dialog = page.get_by_role("dialog", name="Create Folder", exact=True)
    dialog.get_by_role("textbox", name="Folder Name", exact=True).fill("Reference assets")
    dialog.get_by_role("button", name="Create Folder", exact=True).click()
    page.get_by_role("button", name="Open folder Reference assets", exact=True).click()
    page.locator('input[type=file]').set_input_files({"name": "qa-notes.txt", "mimeType": "text/plain", "buffer": b"Fictional QA file."})
    card = page.get_by_text("qa-notes.txt", exact=True)
    expect(card).to_be_visible()
    page.get_by_role("button", name="All Files", exact=True).click()
    search = page.get_by_role("textbox", name="Search files", exact=True)
    search.fill("  qa-notes ")
    expect(card).to_be_visible()
    expect(page.get_by_title("All Files / Reference assets")).to_be_visible()
    select(page, "File search scope", "This folder")
    expect(page.get_by_text("No matching files or folders")).to_be_visible()
    select(page, "File search scope", "Entire workspace")
    select(page, "Filter files by item type", "Folders only")
    expect(card).to_have_count(0)
    select(page, "Filter files by item type", "Files only")
    page.get_by_role("button", name="List view", exact=True).click()
    expect(card).to_be_visible()
    expect(page.get_by_title("All Files / Reference assets")).to_be_visible()
    page.get_by_role("button", name="Clear filters", exact=True).click()
    expect(search).to_have_value("")
    expect(page.get_by_role("button", name="Open folder Reference assets", exact=True)).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")


def calendar(page, base):
    page.goto(base + "calendar?date=2025-01-21")
    select(page, "Calendar view", "Week View")
    next_week = page.get_by_role("button", name="Next week", exact=True)
    next_week.click()
    assert "date=2025-01-28" in page.url and "view=Week" in page.url
    page.reload()
    expect(next_week).to_be_visible()
    expect(page.get_by_role("combobox", name="Calendar view")).to_have_text("Week View")
    select(page, "Calendar view", "Month View")
    page.get_by_role("button", name="Open Tuesday, January 28, 2025", exact=True).click()
    assert "view=Day" in page.url and "date=2025-01-28" in page.url
    page.reload()
    expect(page.get_by_role("button", name="Next day", exact=True)).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")


def knowledge(page, base):
    page.goto(base + "sops")
    expect(page.get_by_role("heading", name="SOPs & Knowledge", exact=True)).to_be_visible()
    page.evaluate("""() => {
        const key = 'flowsync_local_db_v1', db = JSON.parse(localStorage.getItem(key));
        db.sop_documents = [
          {id:'mine-qa-sop', title:'QA runbook I wrote', content:'My notes', workspace_id:'ws_flowsync_main', created_by:'usr_asad_01', version:1},
          {id:'another-qa-sop', title:'QA runbook teammate wrote', content:'Team notes', workspace_id:'ws_flowsync_main', created_by:'usr_sarah_02', version:1}
        ];
        localStorage.setItem(key, JSON.stringify(db));
    }""")
    page.reload()
    team = page.get_by_text("QA runbook teammate wrote", exact=True)
    mine = page.get_by_text("QA runbook I wrote", exact=True)
    expect(team).to_be_visible()
    creator = page.get_by_role("button", name="Created by me", exact=True)
    creator.click()
    expect(mine).to_be_visible()
    expect(team).to_have_count(0)
    creator.click()
    expect(team).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")


def exercise(browser, base):
    for width in (390, 1180):
        with browser.new_context(viewport={"width":width,"height":850}, reduced_motion="reduce") as context:
            page = context.new_page()
            for case in (files, calendar, knowledge):
                case(page, base)
            print(f"{width}px: file scope/type/path, calendar reload and SOP creator filter PASS", flush=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", required=True, type=Path)
    parser.add_argument("--chromium")
    args = parser.parse_args()
    server = ThreadingHTTPServer(("127.0.0.1",0),partial(Handler,directory=args.root))
    Thread(target=server.serve_forever,daemon=True).start()
    try:
        with sync_playwright() as p, p.chromium.launch(executable_path=args.chromium) as browser:
            exercise(browser,f"http://127.0.0.1:{server.server_port}/Flow-sync/#/")
    finally:
        server.shutdown()


if __name__ == "__main__":
    main()
