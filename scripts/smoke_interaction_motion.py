"""Verify shared motion treatments, system opt-out, and keyboard focus."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from smoke_workflows import Handler


def exercise(browser, base):
    for width in (320, 1180):
        for theme in ("light", "dark"):
            for preference in ("reduce", "no-preference"):
                with browser.new_context(
                    viewport={"width": width, "height": 850},
                    color_scheme=theme, reduced_motion=preference,
                ) as context:
                    page = context.new_page()
                    page.goto(base + "time-tracker")
                    expect(page.get_by_role("heading", level=1, name="Time Tracker", exact=True)).to_be_visible()

                    dark = page.locator("html").evaluate("(node) => node.classList.contains('dark')")
                    if dark != (theme == "dark"):
                        page.get_by_role("button", name=f"Switch to {theme} theme", exact=True).click()
                    assert page.locator("html").evaluate("(node) => node.classList.contains('dark')") == (theme == "dark")

                    def check_motion(locator, name, duration):
                        expect(locator).to_be_visible()
                        expect(locator).to_have_css("animation-name", name if preference == "no-preference" else "none")
                        if preference == "no-preference":
                            expect(locator).to_have_css("animation-duration", duration)

                    opener = page.get_by_role("button", name="Open workspace navigation", exact=True)
                    if width < 1024:
                        opener.focus()
                        opener.press("Enter")
                        sidebar = page.get_by_role("dialog", name="Workspace navigation", exact=True)
                        check_motion(sidebar, "fs-drawer-in", "0.18s")
                    else:
                        sidebar = page.locator("#desktop-workspace-sidebar")
                        selected = sidebar.get_by_role("link", name="Time Tracker", exact=True)
                        expect(selected).to_have_attribute("aria-current", "page")
                        if preference == "no-preference":
                            expect(selected).to_have_css("transition-duration", "0s")
                        reports = sidebar.get_by_role("link", name="Reports", exact=True)
                        if preference == "no-preference":
                            expect(reports).to_have_css("transition-property", "background-color")
                        page.keyboard.press("Tab")
                        reports.focus()
                        expect(reports).to_have_css("outline-style", "solid")
                        if preference == "no-preference":
                            expect(reports).to_have_css("transition-duration", "0s")

                    switcher = sidebar.get_by_role("button", name="Switch workspace", exact=False)
                    switcher.focus()
                    switcher.press("Enter")
                    options = page.locator("#mobile-workspace-options" if width < 1024 else "#desktop-workspace-options")
                    check_motion(options, "fs-reveal-in", "0.12s")
                    page.keyboard.press("Escape")
                    expect(options).to_be_hidden()
                    expect(switcher).to_be_focused()
                    if width < 1024:
                        page.keyboard.press("Escape")
                        expect(sidebar).to_be_hidden()
                        expect(opener).to_be_focused()

                    account = page.get_by_role("button", name="Account menu", exact=True)
                    account.focus()
                    account.press("Enter")
                    menu = page.get_by_role("menu")
                    check_motion(menu, "fs-layer-in", "0.12s")
                    page.keyboard.press("Escape")
                    expect(menu).to_be_hidden()
                    expect(account).to_be_focused()

                    find_button = page.get_by_role("button", name="Quick find", exact=True)
                    find_button.focus()
                    find_button.press("Enter")
                    dialog = page.get_by_role("dialog", name="Quick find", exact=True)
                    check_motion(dialog, "fs-layer-in", "0.18s")
                    expect(dialog.get_by_role("searchbox", name="Search by name")).to_be_focused()
                    page.keyboard.press("Escape")
                    expect(dialog).to_be_hidden()
                    expect(find_button).to_be_focused()
                    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
                    print(f"{width}px {theme} {preference}: shared motion and focus PASS", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", required=True)
    parser.add_argument("--chromium")
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{server.server_port}/Flow-sync/#/"
        with sync_playwright() as play, play.chromium.launch(executable_path=args.chromium) as browser:
            exercise(browser, base)
        server.shutdown()
