"""Use real demo role controls to verify Settings and the billing cycle switch."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread
from settings_nav_test import assert_settings_current, close_settings_nav_on_mobile, settings_nav
from playwright.sync_api import expect, sync_playwright
from smoke_account_tools import open_account_tool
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
            open_account_tool(page, "Workspace guide")
            picker = page.get_by_role("combobox", name="Preview a demo role")
            expect(picker.locator("option")).to_have_text(list(ROLES))
            picker.select_option(role)
            # The guide closes on mobile after selecting a role. On desktop,
            # close it before testing focusable page controls.
            if width >= 1024 and picker.is_visible():
                picker.press("Escape")
            expect(picker).to_be_hidden()

            def workspace_navigation(area):
                if width < 1024:
                    drawer = page.get_by_role("dialog", name="Workspace navigation")
                    if not drawer.is_visible():
                        page.get_by_role("button", name="Open workspace navigation").click()
                    container = drawer
                else:
                    container = page.locator("#desktop-workspace-sidebar")
                link = container.get_by_role("navigation", name="Workspace areas").get_by_role("link", name=area, exact=True)
                if role == "Client":
                    expect(link).to_have_count(0)
                elif link.get_attribute("aria-current") != "location":
                    link.click()
                return container.get_by_role("navigation", name="Workspace pages")

            navigation = workspace_navigation("Settings")
            expect(page.get_by_role("navigation", name="Workspace areas").get_by_role("link", name="More", exact=True)).to_have_count(0)
            for title in ("SOPs", "Billing", "Settings"):
                expect(navigation.get_by_role("link", name=title, exact=True)).to_have_count(0)
            if role != "Client":
                integrations = navigation.get_by_role("link", name="Integrations", exact=True)
                expect(integrations).to_have_count(1)
                integrations.click()
                expect(page).to_have_url(base + "integrations")
                assert_settings_current(page, "Integrations")
                page.get_by_role("link", name="SOPs & knowledge").click()
                expect(page).to_have_url(base + "sops")
                expect(page.get_by_role("heading", name="SOPs & Knowledge")).to_be_visible()
            else:
                expect(navigation.get_by_role("link", name="Integrations", exact=True)).to_have_count(0)

            navigation = workspace_navigation("Settings")
            team_link = navigation.get_by_role("link", name="Team Directory", exact=True)
            if role != "Client":
                team_link.click()
                expect(page).to_have_url(base + "settings?tab=team")
                assert_settings_current(page, "Team Directory")
                expect(page.get_by_role("textbox", name="Find a team member")).to_be_visible()
                team_link = workspace_navigation("Settings").get_by_role("link", name="Team Directory", exact=True)
                expect(team_link).to_have_attribute("aria-current", "page")
            else:
                expect(team_link).to_have_count(0)
            if width < 1024:
                page.keyboard.press("Escape")
            page.goto(base + "settings?tab=permissions")
            expect(page.get_by_text("Checking workspace permissions…")).to_be_hidden()
            if role in OWNER_ROLES:
                assert_settings_current(page, "Roles & Permissions")
                expect(page.get_by_role("region", name="Role permissions matrix")).to_be_visible()
            else:
                expect(page).to_have_url(base + "settings?tab=profile")
                assert_settings_current(page, "My Profile")
                expect(settings_nav(page).get_by_role("link", name="Roles & Permissions", exact=True)).to_have_count(0)
                close_settings_nav_on_mobile(page)
            for route, name in (("general", "General"), ("workspace", "Workspace"), ("appearance", "Appearance")):
                page.goto(base + "settings?tab=" + route)
                expect(page.get_by_text("Checking workspace permissions…")).to_be_hidden()
                link = settings_nav(page).get_by_role("link", name=name, exact=True)
                if role in ADMIN_ROLES:
                    expect(link).to_have_attribute("aria-current", "page")
                else:
                    expect(page).to_have_url(base + "settings?tab=profile")
                    expect(link).to_have_count(0)
                close_settings_nav_on_mobile(page)
            page.reload()
            assert_settings_current(page, "Appearance" if role in ADMIN_ROLES else "My Profile")
            page.goto(base + "settings?tab=team")
            expect(page.get_by_role("textbox", name="Find a team member")).to_be_visible()
            expect(page.locator("[data-settings-panel]")).to_be_visible()
            invite = page.get_by_role("button", name="Invite Member", exact=True)
            if role in ADMIN_ROLES:
                expect(invite).to_be_enabled()
            elif invite.count():
                expect(invite).to_be_disabled()
            page.goto(base + "settings")
            billing = page.get_by_role("link", name="Plans & Billing", exact=True)
            expect(page.get_by_text("Checking workspace permissions…")).to_be_hidden()
            if role == "Client":
                expect(billing).to_have_count(0)
                page.goto(base + "billing")
            else:
                billing.click()
                expect(page).to_have_url(base + "billing")
            cycle = page.get_by_role("switch", name="Annual billing")
            expect(cycle).to_be_visible()
            old = cycle.get_attribute("aria-checked")
            cycle.focus()
            cycle.press("Space")
            expect(cycle).to_have_attribute("aria-checked", "false" if old == "true" else "true")
            if role not in ADMIN_ROLES:
                expect(page.get_by_role("button", name="Edit Starter plan", exact=True)).to_have_count(0)
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            print(f"{width}px {role}: sidebar and Settings/Integrations routes, policy/reload and Billing switch PASS", flush=True)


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
