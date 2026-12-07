"""Cold-start checks on small phone and compact desktop demo viewports."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from smoke_account_tools import open_account_tool

from smoke_workflows import Handler


def check(page, base, width):
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))

    def open_menu():
        if width < 1024:
            page.get_by_role("button", name="Open workspace navigation").click()

    page.goto(base + "dashboard")
    open_menu()
    open_account_tool(page, "Scale demo")
    scale = page.get_by_role("dialog", name="Explore a scale demo")
    scale.get_by_text("300 people", exact=False).click()
    scale.get_by_role("button", name="Open sample workspace", exact=True).click()
    page.get_by_role("button", name="Atlas Launch", exact=True).wait_for()

    open_menu()
    open_account_tool(page, "Workspace guide")
    page.get_by_label("Preview a demo role").select_option("Member")
    if width >= 1024:
        page.keyboard.press("Escape")
    page.goto(base + "dashboard")
    expect(page.get_by_text("Sample role: Member", exact=True).first).to_be_attached()
    home_action = page.get_by_role("main").get_by_role("link").filter(has_text="My tasks").first
    home_action.focus()
    home_action.press("Enter")
    expect(page.get_by_role("heading", name="My Tasks", exact=True)).to_be_visible()
    page.goto(base + "projects")
    expect(page.get_by_role("button", name="Atlas Launch", exact=True)).to_be_visible()
    expect(page.get_by_role("button", name="New Project", exact=True)).to_be_disabled()

    page.goto(base + "projects?project=missing-project")
    expect(page.get_by_text("This project is unavailable in your current workspace or role.")).to_be_visible()
    expect(page.get_by_role("button", name="Record Screen", exact=True)).to_have_count(0)
    open_menu()
    drawer = page.get_by_role("dialog", name="Workspace navigation")
    navigation = drawer if width < 1024 else page.locator("#desktop-workspace-sidebar")
    navigation.get_by_role("navigation", name="Workspace areas").get_by_role("link", name="Files", exact=True).click()
    navigation.get_by_role("navigation", name="Workspace pages").get_by_role("link", name="Video Recording", exact=True).click()
    expect(page).to_have_url(base + "video-recording")
    expect(page.locator("header button[title='Record Screen']")).to_have_count(0)
    page.get_by_role("button", name="Record Screen", exact=True).click()
    close = page.get_by_role("button", name="Close recorder", exact=True)
    expect(close).to_be_visible()
    bounds = close.evaluate("""e => {
      const box = e.closest('.glass').getBoundingClientRect();
      return [box.left, box.right, innerWidth];
    }""")
    assert 0 <= bounds[0] < bounds[1] <= bounds[2], bounds
    close.click()
    expect(close).to_have_count(0)

    open_menu()
    open_account_tool(page, "Workspace guide")
    page.get_by_role("button", name="Stop role preview", exact=True).click()
    expect(page.get_by_label("Preview a demo role")).to_have_value("Owner")
    page.keyboard.press("Escape")
    page.goto(base + "projects")
    expect(page.get_by_role("button", name="New Project", exact=True)).to_be_enabled()
    assert not errors, errors
    print(f"{width}px: 300-member preview survives reload, keyboard opens My Tasks, missing link explained, recorder fits, Stop preview restores Owner", flush=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", required=True)
    parser.add_argument("--chromium")
    args = parser.parse_args()
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root))
    Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{server.server_port}/Flow-sync/#/"
    with sync_playwright() as play:
        browser = play.chromium.launch(executable_path=args.chromium)
        for width in (320, 1024):
            page = browser.new_page(viewport={"width": width, "height": 740}, reduced_motion="reduce")
            try:
                check(page, base, width)
            finally:
                page.close()
        browser.close()
    server.shutdown()


if __name__ == "__main__":
    main()
