"""Sample data only: verify workspace files, SOP links, and Settings capabilities."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from smoke_operations import Handler


def check(page, base):
    page.goto(base + "files")
    expect(page.get_by_role("heading", name="Files", exact=True)).to_be_visible()
    page.evaluate("""() => {
      const key = 'flowsync_local_db_v1';
      const db = JSON.parse(localStorage.getItem(key));
      const ws = 'ws_flowsync_main';
      db.sop_documents = [
        { id: 'sample-sop', title: 'Sample SOP', content: 'Sample local documentation', workspace_id: ws },
        { id: 'other-sop', title: 'Other workspace SOP', content: 'Other workspace sample', workspace_id: 'sample-other' },
      ];
      db.files.push({ id: 'other-file', name: 'other-workspace-file.txt', workspace_id: 'sample-other' });
      localStorage.setItem(key, JSON.stringify(db));
    }""")
    page.reload()
    expect(page.get_by_text("FlowSync_Roadmap_2026.pdf", exact=True).first).to_be_visible()
    expect(page.get_by_text("other-workspace-file.txt", exact=True)).to_have_count(0)
    page.get_by_role("button", name="Preview FlowSync_Roadmap_2026.pdf").press("Enter")
    expect(page.get_by_role("dialog", name="FlowSync_Roadmap_2026.pdf")).to_be_visible()
    page.get_by_role("dialog").get_by_role("button", name="Close").press("Enter")
    page.get_by_role("button", name="New", exact=True).press("Enter")
    page.get_by_role("menuitem", name="Create Folder").press("Enter")
    create = page.get_by_role("dialog", name="Create Folder")
    create.get_by_label("Folder Name", exact=True).fill("Keyboard folder")
    create.get_by_role("button", name="Create Folder", exact=True).press("Enter")
    folder = page.get_by_role("button", name="Open folder Keyboard folder")
    folder.press("Enter")
    expect(page.get_by_role("heading", name="This folder is empty")).to_be_visible()
    page.get_by_role("button", name="All Files", exact=True).press("Enter")
    page.get_by_role("button", name="List view").press("Enter")
    expect(page.get_by_role("button", name="List view")).to_have_attribute("aria-pressed", "true")
    title = page.get_by_role("button", name="Preview FlowSync_Roadmap_2026.pdf")
    expect(title).to_be_visible()
    if page.viewport_size["width"] < 768:
        assert title.bounding_box()["width"] >= 135, "file title is squeezed into an unreadable column"
    title.click()
    expect(page.get_by_role("dialog", name="FlowSync_Roadmap_2026.pdf")).to_be_visible()
    page.get_by_role("dialog").get_by_role("button", name="Close").click()
    title.press("Enter")
    expect(page.get_by_role("dialog", name="FlowSync_Roadmap_2026.pdf")).to_be_visible()
    page.get_by_role("dialog").get_by_role("button", name="Close").press("Enter")
    # Both mobile and grid users have a direction toggle; observe actual list order.
    sort = page.get_by_role("combobox", name="Sort files by")
    sort.click()
    page.get_by_role("option", name="Name", exact=True).click()
    page.get_by_role("button", name="Change file sort to ascending").click()
    expect(page.get_by_role("button", name="Change file sort to descending")).to_be_visible()
    expect(page.get_by_role("button", name="Preview", exact=False).first).to_have_accessible_name("Preview FlowSync_Roadmap_2026.pdf")
    page.get_by_role("button", name="Change file sort to descending").click()
    expect(page.get_by_role("button", name="Preview", exact=False).first).to_have_accessible_name("Preview Platform_Architecture_Diagram.png")
    folder.press("Space")
    expect(page.get_by_role("heading", name="This folder is empty")).to_be_visible()
    page.goto(base + "files?file=file_01")
    expect(page.get_by_role("dialog", name="FlowSync_Roadmap_2026.pdf")).to_be_visible()
    page.goto(base + "files?file=other-file")
    expect(page.get_by_text("This file isn’t available in the current workspace.")).to_be_visible()
    expect(page.get_by_role("dialog")).to_have_count(0)
    page.goto(base + "sops")
    sop_search = page.get_by_role("textbox", name="Search SOPs")
    sop_search.fill("nothing-should-match")
    expect(page.get_by_text("No documents match these filters.")).to_be_visible()
    page.get_by_role("button", name="Clear filters").press("Enter")
    expect(sop_search).to_have_value("")
    if page.viewport_size["width"] < 768:
        category = page.get_by_role("combobox", name="Filter SOPs by category")
        category.click()
        page.get_by_role("option", name="Onboarding Documents", exact=False).click()
    else:
        onboarding = page.get_by_role("button", name="Onboarding Documents", exact=False)
        onboarding.press("Enter")
        expect(onboarding).to_have_attribute("aria-pressed", "true")
    expect(page.get_by_text("No documents match these filters.")).to_be_visible()
    page.get_by_role("button", name="Clear filters").press("Enter")
    expect(page.get_by_text("Sample SOP", exact=True)).to_be_visible()
    read_sop = page.get_by_role("button", name="Read Sample SOP", exact=True)
    actions = page.get_by_role("button", name="Actions for Sample SOP")
    expect(actions).to_have_count(1)
    assert not actions.evaluate("button => button.parentElement.closest('[role=button], button')"), "nested SOP action button"
    actions.click()
    expect(page.get_by_role("menuitem", name="Read", exact=True)).to_be_visible()
    page.keyboard.press("Escape")
    actions.click()
    page.get_by_role("menuitem", name="Delete", exact=True).click()
    page.get_by_role("alertdialog").get_by_role("button", name="Cancel").click()
    # A modal menu competing with the confirmation dialog can leave pointer events disabled
    # after Cancel. Require a real follow-up mouse click (not force-click or keyboard).
    actions.click()
    expect(page.get_by_role("menuitem", name="Read", exact=True)).to_be_visible()
    page.keyboard.press("Escape")
    read_sop.press("Enter")
    expect(page).to_have_url(base + "sops/sample-sop")
    expect(page.get_by_role("heading", name="Sample SOP", exact=True)).to_be_visible()
    page.goto(base + "sops/other-sop")
    expect(page.get_by_role("heading", name="SOP not found", exact=True)).to_be_visible()
    expect(page.get_by_text("Other workspace sample", exact=True)).to_have_count(0)
    page.goto(base + "settings?tab=team")
    expect(page.get_by_role("button", name="Invite Member", exact=True)).to_be_enabled()
    page.goto(base + "settings?tab=security")
    expect(page.get_by_role("button", name="Set up 2FA", exact=True)).to_be_disabled()
    expect(page.get_by_role("button", name="Leave demo", exact=True)).to_be_enabled()

    page.evaluate("""() => {
      const key = 'flowsync_local_db_v1';
      const db = JSON.parse(localStorage.getItem(key));
      db.workspace_members.find(row => row.user_id === 'usr_asad_01').role = 'Member';
      localStorage.setItem(key, JSON.stringify(db));
    }""")
    page.goto(base + "settings?tab=team")
    page.reload()
    expect(page.get_by_role("button", name="Invite Member", exact=True)).to_be_disabled()
    expect(page.get_by_role("navigation", name="Workspace pages").get_by_role("link", name="Roles & Permissions", exact=True)).to_have_count(0)
    expect(page.get_by_role("button", name="Manage Sarah Khan", exact=True)).to_have_count(0)
    page.evaluate("""() => {
      const key = 'flowsync_local_db_v1';
      const db = JSON.parse(localStorage.getItem(key));
      const owner = db.workspace_members.find(row => row.user_id === 'usr_asad_01');
      owner.role = 'Owner';
      owner.status = 'Active';
      owner.id = 'sample-owner-membership';
      const successor = db.workspace_members.find(row => row.user_id === 'usr_sarah_02');
      successor.role = 'Admin';
      successor.status = 'Active';
      successor.id = 'sample-successor-membership';
      localStorage.setItem(key, JSON.stringify(db));
    }""")
    page.reload()
    page.get_by_role("button", name="Manage Sarah Khan", exact=True).click()
    page.get_by_role("menuitem", name="Transfer Ownership", exact=True).click()
    page.get_by_role("alertdialog").get_by_role("button", name="Transfer ownership").click()
    expect(page.get_by_text("Demo ownership transferred", exact=True)).to_be_visible()
    assert page.evaluate("""() => {
      const members = JSON.parse(localStorage.getItem('flowsync_local_db_v1')).workspace_members;
      return members.find(row => row.id === 'sample-owner-membership').role === 'Admin'
        && members.find(row => row.id === 'sample-successor-membership').role === 'Owner';
    }""")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", type=Path, required=True)
    parser.add_argument("--chromium")
    args = parser.parse_args()
    if not (args.root / "Flow-sync" / "index.html").is_file():
        parser.error("--root must contain Flow-sync/index.html")
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root))
    Thread(target=server.serve_forever, daemon=True).start()
    host = f"http://127.0.0.1:{server.server_port}/"
    try:
        with sync_playwright() as play:
            browser = play.chromium.launch(executable_path=args.chromium)
            for width in (320, 390, 1440):
                page = browser.new_page(viewport={"width": width, "height": 850}, reduced_motion="reduce")
                page.route("**/*", lambda route: route.continue_() if route.request.url.startswith(host) else route.abort())
                try:
                    check(page, host + "Flow-sync/#/")
                    print(f"{width}px: Files, SOP and Settings scopes passed", flush=True)
                finally:
                    page.close()
            browser.close()
    finally:
        server.shutdown()


if __name__ == "__main__":
    main()
