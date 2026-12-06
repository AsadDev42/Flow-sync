"""Check personal Settings layout, keyboard, safe saves, and disabled security controls."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from smoke_workflows import Handler


def verify(browser, base, width):
    with browser.new_context(viewport={"width": width, "height": 850}, reduced_motion="reduce") as context:
        page = context.new_page()
        page.goto(base + "settings?tab=profile")
        tabs = page.get_by_role("tablist", name="Settings sections")
        expect(tabs.get_by_role("tab", name="My Profile", exact=True)).to_have_attribute("aria-selected", "true")
        panel = page.get_by_role("tabpanel")
        editor = panel.get_by_role("textbox", name="Job Title", exact=True)
        title = f"Fictional layout role at {width}"
        editor.fill(title)
        switch = panel.get_by_role("switch", name="In-App Notifications", exact=True)
        switch.focus()
        selection = switch.get_attribute("aria-checked")
        page.keyboard.press("Space")
        expect(switch).to_have_attribute("aria-checked", "false" if selection == "true" else "true")
        panel.get_by_role("button", name="Save Profile", exact=True).click()
        expect(page.get_by_text("Profile Saved", exact=True)).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.reload()
        expect(editor).to_have_value(title)

        page.goto(base + "settings?tab=region")
        language = panel.get_by_role("combobox", name="Language", exact=True)
        language.focus()
        page.keyboard.press("Enter")
        page.get_by_role("option", name="English UK", exact=True).click()
        expect(language).to_have_text("English UK")
        expect(panel.get_by_role("group", name="Display formats", exact=True)).to_be_visible()
        panel.get_by_role("button", name="Save Preferences", exact=True).click()
        expect(page.get_by_text("Region settings updated", exact=True)).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.reload()
        expect(language).to_have_text("English UK")

        region = tabs.get_by_role("tab", name="Language & Region", exact=True)
        region.focus()
        if tabs.get_attribute("aria-orientation") == "vertical":
            page.keyboard.press("ArrowDown")
        else:
            page.keyboard.press("ArrowRight")
        expect(tabs.get_by_role("tab", name="Security", exact=True)).to_have_attribute("aria-selected", "true")
        assert page.url.endswith("?tab=security"), page.url
        expect(panel.get_by_label("Current Password", exact=True)).to_be_disabled()
        expect(panel.get_by_label("New Password", exact=True)).to_be_disabled()
        expect(panel.get_by_role("button", name="Update Password", exact=True)).to_be_disabled()
        expect(panel.get_by_role("button", name="Set up 2FA", exact=True)).to_be_disabled()
        expect(panel.get_by_role("button", name="Leave demo", exact=True)).to_be_enabled()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        print(f"{width}px: profile notification keyboard, profile and region save/reload, security controls and exact route PASS")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", required=True)
    parser.add_argument("--chromium")
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{server.server_port}/Flow-sync/#/"
        with sync_playwright() as playwright, playwright.chromium.launch(executable_path=args.chromium) as browser:
            for width in (320, 390, 1440):
                verify(browser, base, width)
        server.shutdown()
