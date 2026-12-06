"""Verify the optional Dashboard guide in cold browser-local demos."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright

from smoke_workflows import Handler


def exercise(browser, base, width, role):
    page = browser.new_page(viewport={"width": width, "height": 820}, reduced_motion="reduce")
    page.set_default_timeout(15000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(base + "dashboard")
    region = page.get_by_role("region", name="Start here", exact=True)
    expect(region).to_be_visible()
    expect(page.get_by_text("This is a sample workspace. Pick any step to try it. Changes stay in this browser.", exact=True)).to_be_visible()
    expect(page.get_by_role("dialog")).to_have_count(0)

    if role == "Super Admin":
        expect(page.get_by_role("region", name="Workspace oversight", exact=True)).to_be_visible()
    else:
        if width < 1024:
            page.get_by_role("button", name="Open workspace navigation").click()
        guide_button = page.get_by_role("button", name="Workspace guide", exact=True)
        guide_button.click()
        role_choice = page.get_by_label("Preview a demo role")
        role_choice.select_option(role)
        if width >= 1024:
            dialog = role_choice.locator("xpath=ancestor::*[@role='dialog']")
            dialog.get_by_role("button", name="Close", exact=True).click()
            # Radix restores the opener in a deferred FocusScope cleanup.
            # Wait for keyboard interaction to return to the page, otherwise
            # the next Enter can be delivered to the opener and reopen it.
            expect(page.get_by_role("dialog")).to_have_count(0)
            expect(guide_button).to_be_focused()
        else:
            # The mobile app closes the parent Sheet when preview changes.
            expect(page.get_by_role("dialog", name="Workspace navigation", exact=True)).to_be_hidden()
    expect(region).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert region.evaluate("(region) => region.getBoundingClientRect().left >= 0 && region.getBoundingClientRect().right <= innerWidth")

    if role == "Member":
        label, target = "See my tasks", "tasks?scope=mine"
        expect(region.get_by_role("link", name="Review team access", exact=False)).to_have_count(0)
    elif role == "Admin":
        label, target = "Find my team", "settings?tab=team"
        expect(region.get_by_role("link", name="Check work in review", exact=False)).to_be_visible()
    else:
        label, target = "Review team access", "settings?tab=permissions"
        expect(region.get_by_role("link", name="Explore integrations", exact=False)).to_be_visible()

    hide = page.get_by_role("button", name="Hide guide", exact=True)
    expect(hide).to_have_attribute("aria-expanded", "true")
    hide.focus()
    hide.press("Enter")
    reopen = page.get_by_role("button", name="Start here", exact=True)
    expect(reopen).to_be_focused()
    expect(reopen).to_have_attribute("aria-expanded", "false")
    expect(region).not_to_be_visible()
    page.reload()
    expect(reopen).to_be_visible()
    reopen.press("Enter")
    expect(region).to_be_visible()
    expect(hide).to_be_focused()
    expect(hide).to_have_attribute("aria-expanded", "true")
    link = region.get_by_role("link", name=label, exact=False)
    link.focus()
    link.press("Enter")
    expect(page).to_have_url(base + target)
    if role == "Member":
        expect(page.get_by_role("heading", name="My Tasks", exact=True)).to_be_visible()
    elif role == "Admin":
        expect(page.get_by_role("heading", name="Team directory", exact=True)).to_be_visible()
        expect(page.get_by_role("tab", name="Team Directory", exact=True)).to_have_attribute("aria-selected", "true")
    else:
        expect(page.get_by_role("tab", name="Roles & Permissions", exact=True)).to_have_attribute("aria-selected", "true")

    page.go_back()
    expect(region.get_by_role("link", name=label, exact=False)).to_be_visible()
    assert not errors, errors
    print(f"{width}px {role}: cold sample, optional keyboard hide/reopen, reload and correct first route passed", flush=True)
    page.close()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", required=True)
    parser.add_argument("--chromium")
    args = parser.parse_args()
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root))
    Thread(target=server.serve_forever, daemon=True).start()
    try:
        base = f"http://127.0.0.1:{server.server_port}/Flow-sync/#/"
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(executable_path=args.chromium)
            for width in (320, 1024):
                for role in ("Member", "Admin", "Super Admin"):
                    exercise(browser, base, width, role)
            browser.close()
    finally:
        server.shutdown()


if __name__ == "__main__":
    main()
