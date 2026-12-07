"""Use real demo role controls to verify Settings and the billing cycle switch."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread
from playwright.sync_api import expect, sync_playwright
from smoke_workflows import Handler

ROLES = ("Super Admin", "Owner", "Admin", "Manager", "Team Lead", "Member", "Client")
ADMIN_ROLES = ROLES[:3]
OWNER_ROLES = ROLES[:2]


def exercise(browser, base, width):
    with browser.new_context(viewport={"width": width, "height": 880}, reduced_motion="reduce") as context:
        page = context.new_page()
        page.set_default_timeout(10000)
        for role in ROLES:
            page.goto(base + "dashboard")
            if width < 1024:
                page.get_by_role("button", name="Open workspace navigation").click()
            page.get_by_role("button", name="Workspace guide", exact=True).click()
            picker = page.get_by_role("combobox", name="Preview a demo role")
            expect(picker.locator("option")).to_have_text(list(ROLES))
            picker.select_option(role)
            # The mobile drawer closes as the selection updates. On desktop
            # close the guide before testing focusable page controls.
            if width >= 1024 and picker.is_visible():
                page.keyboard.press("Escape")
            expect(picker).to_be_hidden()
            page.goto(base + "settings?tab=permissions")
            expect(page.get_by_text("Checking workspace permissions…")).to_be_hidden()
            if role in OWNER_ROLES:
                expect(page.get_by_role("tab", name="Roles & Permissions")).to_have_attribute("aria-selected", "true")
                expect(page.get_by_role("region", name="Role permissions matrix")).to_be_visible()
            else:
                expect(page).to_have_url(base + "settings?tab=profile")
                expect(page.get_by_role("tab", name="My Profile")).to_have_attribute("aria-selected", "true")
                expect(page.get_by_role("tab", name="Roles & Permissions")).to_have_count(0)
            for route, name in (("general", "General"), ("workspace", "Workspace"), ("appearance", "Appearance")):
                page.goto(base + "settings?tab=" + route)
                expect(page.get_by_text("Checking workspace permissions…")).to_be_hidden()
                tab = page.get_by_role("tab", name=name, exact=True)
                if role in ADMIN_ROLES:
                    expect(tab).to_have_attribute("aria-selected", "true")
                else:
                    expect(page).to_have_url(base + "settings?tab=profile")
                    expect(tab).to_have_count(0)
            page.reload()
            expect(page.get_by_role("tab", name="Appearance" if role in ADMIN_ROLES else "My Profile")).to_have_attribute("aria-selected", "true")
            page.goto(base + "settings?tab=team")
            expect(page.get_by_role("textbox", name="Find a team member")).to_be_visible()
            expect(page.get_by_role("tabpanel")).to_be_visible()
            invite = page.get_by_role("button", name="Invite Member", exact=True)
            if role in ADMIN_ROLES:
                expect(invite).to_be_enabled()
            elif invite.count():
                expect(invite).to_be_disabled()
            page.goto(base + "billing")
            cycle = page.get_by_role("switch", name="Annual billing")
            expect(cycle).to_be_visible()
            old = cycle.get_attribute("aria-checked")
            cycle.focus()
            cycle.press("Space")
            expect(cycle).to_have_attribute("aria-checked", "false" if old == "true" else "true")
            if role not in ADMIN_ROLES:
                expect(page.get_by_role("button", name="Edit Starter plan", exact=True)).to_have_count(0)
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            print(f"{width}px {role}: direct Settings policy/reload and Billing switch PASS", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", required=True)
    parser.add_argument("--chromium")
    args = parser.parse_args()
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root))
    Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as play, play.chromium.launch(executable_path=args.chromium) as browser:
            for viewport_width in (390, 1440):
                exercise(browser, f"http://127.0.0.1:{server.server_port}/Flow-sync/#/", viewport_width)
    finally:
        server.shutdown()
