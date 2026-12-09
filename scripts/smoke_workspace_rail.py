"""Check the workspace-first sidebar, per-icon menus, and mobile drawer."""
import argparse
import re
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from smoke_account_tools import open_account_tool
from smoke_workflows import Handler


def verify(browser, base):
    with browser.new_context(viewport={"width": 1440, "height": 850}, reduced_motion="reduce") as context:
        page = context.new_page()
        page.set_default_timeout(7000)
        page.route("https://**/*", lambda route: route.abort())
        page.goto(base + "dashboard")
        sidebar = page.locator("#desktop-workspace-sidebar")
        rail = page.locator("#desktop-section-shortcuts")
        nav = sidebar.get_by_role("navigation", name="Workspace pages")
        home_labels = ["Alerts", "Overview", "Project hub", "Tasks", "Project board", "My tasks", "AI Assistant"]
        expected = (
            ("Home", "dashboard", home_labels),
            ("Organize", "calendar", ["Calendar", "Reminders", "Files", "Video Recording"]),
            ("Time", "time-tracker", ["Time Tracker", "Reports", "Leave"]),
            ("Finance", "finance", ["Finance Overview", "Payroll", "Company Expenses"]),
            ("Settings", "settings", ["General", "Workspace", "Team Directory", "My Profile",
                                      "Appearance", "Roles & Permissions", "Integrations", "Language & Region", "Security"]),
        )

        def verify_menu(areas, pages, title, path, labels):
            link = areas.get_by_role("link", name=title, exact=True)
            link.press("Enter")
            expect(page).to_have_url(base + path)
            expect(link).to_have_attribute("aria-current", "location")
            expect(pages.locator("a > span:first-of-type")).to_have_text(labels)
            expect(pages.get_by_role("heading")).to_have_count(0)
            expect(pages.locator("[aria-current=page]")).to_have_count(1)

        def verify_pinned_ai(shell, pages):
            panel = shell.locator(".workspace-shell-panel")
            assistant = pages.get_by_role("link", name="AI Assistant", exact=True)
            expect(assistant).to_be_visible()
            expect(panel.locator(".workspace-shell-panel-bottom").get_by_role("link", name="AI Assistant", exact=True)).to_have_count(1)
            bounds, action = panel.bounding_box(), assistant.bounding_box()
            bottom_gap = bounds["y"] + bounds["height"] - action["y"] - action["height"]
            assert 0 <= bottom_gap <= 12, bottom_gap

        def verify_consolidated_rail(areas):
            for label in ("Projects", "Channels", "Direct Messages", "Planner", "Files", "AI"):
                expect(areas.get_by_role("link", name=label, exact=True)).to_have_count(0)
            expect(areas.get_by_role("link", name="Chat", exact=True)).to_have_count(1)
            links = areas.get_by_role("link")
            expect(links.nth(0)).to_have_accessible_name("Home")
            expect(links.nth(1)).to_have_accessible_name("Chat")

        def verify_bottom_settings(areas, shell):
            settings = areas.get_by_role("link", name="Settings", exact=True)
            expect(settings).to_be_in_viewport(ratio=1)
            expect(settings.locator("span.workspace-shell-icon svg")).to_have_count(1)
            rail_bounds = areas.bounding_box()
            settings_bounds = settings.bounding_box()
            assert rail_bounds and settings_bounds
            bottom_gap = (rail_bounds["y"] + rail_bounds["height"]) - (settings_bounds["y"] + settings_bounds["height"])
            assert 0 <= bottom_gap <= 10, bottom_gap
            assert areas.get_by_role("link").last.get_attribute("href").endswith("/settings")
            for label in ("Workspace guide", "Scale demo"):
                expect(shell.get_by_text(label, exact=True)).to_have_count(0)

        def verify_switcher(container, mobile=False):
            switcher = container.get_by_role("button", name="Switch workspace: FlowSync Workspace", exact=True)
            expect(switcher).to_be_visible()
            switcher.press("Enter")
            menu = container.locator("#mobile-workspace-options" if mobile else "#desktop-workspace-options")
            role = "button"
            current = menu.get_by_role(role, name="FlowSync Workspace", exact=True)
            expect(current).to_have_attribute("aria-current", "true")
            expect(menu.get_by_role(role, name="Add workspace", exact=True)).to_be_visible()
            current.press("Escape")
            expect(switcher).to_be_focused()

        verify_switcher(sidebar)
        assert sidebar.get_by_role("button", name=re.compile("Switch workspace:")).bounding_box()["y"] < rail.bounding_box()["y"]
        assert rail.bounding_box()["width"] == 58
        assert rail.locator(".workspace-shell-icon").first.bounding_box()["width"] == 38
        assert sidebar.locator(".workspace-shell-panel").bounding_box()["width"] == 252
        brand = rail.locator('.workspace-shell-rail-brand img[src*="favicon.svg?v=ribbon-1"]')
        expect(brand).to_be_visible()
        assert brand.bounding_box()["width"] == 28
        home_rail_link = rail.get_by_role("link", name="Home", exact=True)
        expect(home_rail_link.locator(".workspace-shell-shortcut-label")).to_be_hidden()
        mark = brand.bounding_box()
        top_gap = home_rail_link.bounding_box()["y"] - (mark["y"] + mark["height"])
        assert 0 <= top_gap <= 24, top_gap
        organize_rail_link = rail.get_by_role("link", name="Organize", exact=True)
        organize_rail_link.hover()
        expect(page.get_by_role("tooltip")).to_have_text("Organize")
        page.mouse.move(1000, 5)
        expect(page.get_by_role("tooltip")).to_be_hidden()
        organize_rail_link.focus()
        expect(page.get_by_role("tooltip")).to_have_text("Organize")
        page.keyboard.press("Escape")
        expect(page.get_by_role("tooltip")).to_be_hidden()
        verify_bottom_settings(rail, sidebar)
        verify_consolidated_rail(rail)
        verify_pinned_ai(sidebar, nav)
        for title, path, labels in expected:
            verify_menu(rail, nav, title, path, labels)

        # Finance reveals its contextual sidebar even after the user collapsed it.
        page.set_viewport_size({"width": 1024, "height": 725})
        finance = rail.get_by_role("link", name="Finance", exact=True)
        sidebar.get_by_role("button", name="Collapse workspace menu", exact=True).press("Enter")
        expect(nav).to_be_hidden()
        finance.press("Enter")
        expect(finance).to_be_focused()
        expect(page).to_have_url(base + "finance")
        expect(nav).to_be_visible()
        expect(sidebar.get_by_role("heading", name="Finance", exact=True)).to_be_visible()
        expect(sidebar.get_by_role("button", name="Create in workspace")).to_have_count(0)
        assert rail.bounding_box()["width"] == 58
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        expense_link = nav.get_by_role("link", name="Company Expenses", exact=True)
        expense_link.press("Enter")
        expect(page).to_have_url(base + "finance/expenses")
        expect(expense_link).to_have_attribute("aria-current", "page")
        expect(finance).to_have_attribute("aria-current", "location")
        expect(nav.get_by_role("link", name="Finance Overview", exact=True)).not_to_have_attribute("aria-current", "page")
        page.reload()
        expect(expense_link).to_have_attribute("aria-current", "page")
        page.go_back()
        expect(nav.get_by_role("link", name="Finance Overview", exact=True)).to_have_attribute("aria-current", "page")
        page.set_viewport_size({"width": 1440, "height": 850})
        expect(sidebar.get_by_role("button", name=re.compile("sidebar|section shortcuts", re.I))).to_have_count(0)
        home = rail.get_by_role("link", name="Home", exact=True)
        home.click()
        ai = nav.get_by_role("link", name="AI Assistant", exact=True)
        ai.click()
        expect(page).to_have_url(base + "ai")
        expect(home).to_have_attribute("aria-current", "location")
        expect(ai).to_have_attribute("aria-current", "page")
        page.reload()
        expect(ai).to_have_attribute("aria-current", "page")
        expect(rail.get_by_role("link", name="More", exact=True)).to_have_count(0)
        settings = rail.get_by_role("link", name="Settings", exact=True)
        settings.click()
        integrations = nav.get_by_role("link", name="Integrations", exact=True)
        expect(integrations).to_have_count(1)
        integrations.click()
        expect(page).to_have_url(base + "integrations")
        expect(settings).to_have_attribute("aria-current", "location")
        expect(integrations).to_have_attribute("aria-current", "page")
        page.go_back()
        expect(page).to_have_url(base + "settings")
        page.go_back()
        expect(home).to_have_attribute("aria-current", "location")
        expect(ai).to_have_attribute("aria-current", "page")
        home.click()
        sidebar.get_by_role("button", name="Create in workspace").click()
        page.get_by_role("menuitem", name="New task", exact=True).click()
        expect(page).to_have_url(base + "tasks?new=1")
        expect(page.get_by_role("dialog", name="Create New Task")).to_be_visible()
        page.keyboard.press("Escape")
        expect(page.get_by_role("dialog", name="Create New Task")).to_be_hidden()
        def verify_scale_opener():
            account = open_account_tool(page, "Scale demo")
            scale = page.get_by_role("dialog", name="Explore a scale demo", exact=True)
            expect(scale).to_be_visible()
            scale.get_by_role("button", name="Cancel", exact=True).click()
            expect(scale).to_be_hidden()
            expect(account).to_be_focused()

        verify_scale_opener()
        home = rail.get_by_role("link", name="Home", exact=True)
        home.click()
        for path, label in (("projects", "Project hub"), ("tasks?scope=mine", "My tasks"),
                            ("kanban", "Project board")):
            link = nav.get_by_role("link", name=label, exact=True)
            link.click()
            expect(page).to_have_url(base + path)
            expect(home).to_have_attribute("aria-current", "location")
            expect(link).to_have_attribute("aria-current", "page")
        expect(nav.get_by_role("link", name="Chat", exact=True)).to_have_count(0)
        chat_rail = rail.get_by_role("link", name="Chat", exact=True)
        chat_rail.press("Enter")
        expect(page).to_have_url(base + "channels")
        expect(chat_rail).to_have_attribute("aria-current", "location")
        expect(nav).to_have_count(0)
        assert rail.bounding_box()["width"] == 58
        view = page.get_by_role("navigation", name="Chat views", exact=True)
        expect(view.get_by_role("link", name="Channels")).to_have_attribute("aria-current", "page")
        view.get_by_role("link", name="Direct messages", exact=True).click()
        expect(page).to_have_url(base + "messages")
        expect(view.get_by_role("link", name="Direct messages")).to_have_attribute("aria-current", "page")
        page.reload()
        expect(chat_rail).to_have_attribute("aria-current", "location")
        organize = rail.get_by_role("link", name="Organize", exact=True)
        organize.click()
        for path, label in (("reminders", "Reminders"), ("files", "Files"), ("video-recording", "Video Recording")):
            link = nav.get_by_role("link", name=label, exact=False)
            link.click()
            expect(page).to_have_url(base + path)
            expect(organize).to_have_attribute("aria-current", "location")
            expect(link).to_have_attribute("aria-current", "page")
        page.goto(base + "projects/proj_01")
        expect(home).to_have_attribute("aria-current", "location")
        expect(nav.get_by_role("link", name="Project hub", exact=True)).to_have_attribute("aria-current", "location")
        for width in (320, 390):
            page.set_viewport_size({"width": width, "height": 850})
            trigger = page.get_by_role("button", name="Open workspace navigation", exact=True)
            trigger.click()
            drawer = page.get_by_role("dialog", name="Workspace navigation", exact=True)
            verify_switcher(drawer, mobile=True)
            drawer_nav = drawer.get_by_role("navigation", name="Workspace pages")
            drawer_rail = drawer.get_by_role("navigation", name="Workspace areas")
            assert drawer.evaluate("el => el.scrollWidth <= el.clientWidth")
            expect(drawer_rail.get_by_role("link", name="Home", exact=True).locator(".workspace-shell-shortcut-label")).to_be_visible()
            for title, path, labels in expected:
                verify_menu(drawer_rail, drawer_nav, title, path, labels)
                if title == "Home":
                    verify_pinned_ai(drawer, drawer_nav)
            verify_bottom_settings(drawer_rail, drawer)
            verify_consolidated_rail(drawer_rail)
            drawer_rail.get_by_role("link", name="Home", exact=True).click()
            drawer_nav.get_by_role("link", name="Alerts", exact=True).click()
            expect(drawer).to_be_hidden()
            expect(trigger).to_be_focused()
            assert page.url.endswith("/notifications")
            trigger.click()
            drawer_nav.get_by_role("link", name="AI Assistant", exact=True).click()
            expect(page).to_have_url(base + "ai")
            expect(drawer).to_be_hidden()
            trigger.click()
            expect(drawer_rail.get_by_role("link", name="Home", exact=True)).to_have_attribute("aria-current", "location")
            expect(drawer_nav.get_by_role("link", name="AI Assistant", exact=True)).to_have_attribute("aria-current", "page")
            drawer_nav.get_by_role("link", name="Project hub", exact=True).click()
            expect(drawer).to_be_hidden()
            expect(page).to_have_url(base + "projects")
            trigger.click()
            expect(drawer_rail.get_by_role("link", name="Home", exact=True)).to_have_attribute("aria-current", "location")
            drawer_rail.get_by_role("link", name="Chat", exact=True).click()
            expect(drawer).to_be_hidden()
            expect(page).to_have_url(base + "channels")
            page.get_by_role("navigation", name="Chat views").get_by_role("link", name="Direct messages", exact=True).click()
            expect(page).to_have_url(base + "messages")
            verify_scale_opener()

        trigger.click()
        drawer = page.get_by_role("dialog", name="Workspace navigation", exact=True)
        drawer.get_by_role("button", name="Close", exact=True).click()
        expect(drawer).to_be_hidden()
        expect(trigger).to_be_focused()
        trigger.click()
        drawer = page.get_by_role("dialog", name="Workspace navigation", exact=True)
        drawer.get_by_role("button", name="Switch workspace: FlowSync Workspace", exact=True).click()
        drawer.get_by_role("button", name="Add workspace", exact=True).click()
        create = page.get_by_role("dialog", name="Create Workspace", exact=True)
        expect(create.get_by_role("textbox", name="Workspace Name")).to_be_visible()
        create.get_by_role("button", name="Cancel", exact=True).click()
        expect(create).to_be_hidden()
        expect(trigger).to_be_focused()
        page.set_viewport_size({"width": 1440, "height": 850})
        baseline_switcher = sidebar.get_by_role("button", name="Switch workspace: FlowSync Workspace", exact=True)
        baseline_switcher.click()
        sidebar.get_by_role("button", name="Add workspace", exact=True).click()
        create = page.get_by_role("dialog", name="Create Workspace", exact=True)
        create.get_by_role("textbox", name="Workspace Name").fill("Sidebar QA Lab")
        create.get_by_role("button", name="Create Workspace", exact=True).click()
        expect(create).to_be_hidden()
        new_switcher = sidebar.get_by_role("button", name="Switch workspace: Sidebar QA Lab", exact=True)
        expect(new_switcher).to_be_visible()
        new_switcher.click()
        sidebar.get_by_role("button", name="FlowSync Workspace", exact=True).click()
        expect(baseline_switcher).to_be_visible()
        page.reload()
        expect(baseline_switcher).to_be_visible()
        for role in ("Member", "Manager", "Admin", "Super Admin", "Owner", "Team Lead", "Client"):
            account = open_account_tool(page, "Workspace guide")
            picker = page.get_by_role("combobox", name="Preview a demo role", exact=True)
            picker.select_option(role)
            picker.press("Escape")
            expect(picker).to_be_hidden()
            expect(account).to_be_focused()
            rail.get_by_role("link", name="Home", exact=True).click()
            expect(nav.get_by_role("link", name="Project hub", exact=True)).to_be_visible()
            if role != "Owner":
                expect(sidebar.get_by_text(f"Sample role: {role}", exact=True)).to_be_visible()
            expect(nav.get_by_role("link", name="Chat", exact=True)).to_have_count(0)
            chat = rail.get_by_role("link", name="Chat", exact=True)
            expect(chat).to_have_count(1)
            expect(chat).to_have_attribute("href", re.compile(r"/messages$" if role == "Client" else r"/channels$"))
            if role == "Client":
                expect(page).to_have_url(base + "projects")
                expect(nav.get_by_role("link", name="Channels", exact=True)).to_have_count(0)
                expect(nav.get_by_role("link", name="Alerts", exact=True)).to_have_count(0)
                expect(nav.get_by_role("link", name="AI Assistant", exact=True)).to_have_count(0)
                chat.click()
                expect(page).to_have_url(base + "messages")
                expect(page.get_by_role("complementary", name="Conversations")).to_be_visible()
                expect(page.get_by_role("navigation", name="Chat views")).to_have_count(0)
                rail.get_by_role("link", name="Organize", exact=True).click()
                expect(nav.locator("a > span:first-of-type")).to_have_text(["Calendar", "Files"])
            else:
                expect(nav.get_by_role("link", name="My tasks", exact=True)).to_have_attribute("href", re.compile(r"/tasks\?scope=mine$"))
            if role == "Client":
                expect(rail.get_by_role("link", name="More", exact=True)).to_have_count(0)
                expect(rail.get_by_role("link", name="Finance", exact=True)).to_have_count(0)
                expect(rail.get_by_role("link", name="Settings", exact=True)).to_have_count(0)
            else:
                expect(rail.get_by_role("link", name="More", exact=True)).to_have_count(0)
                admin = role in ("Admin", "Super Admin", "Owner")
                verify_menu(
                    rail, nav, "Finance", "finance" if admin else "payroll",
                    ["Finance Overview", "Payroll", "Company Expenses"] if admin else ["My payslips", "My expenses"],
                )
                expect(sidebar.get_by_role("heading", name="Finance", exact=True)).to_be_visible()
                expect(sidebar.get_by_role("button", name="Create in workspace")).to_have_count(0)
                expect(nav.get_by_role("link", name="Payroll" if admin else "My payslips", exact=True)).to_have_attribute("href", re.compile(r"/payroll$"))
                rail.get_by_role("link", name="Settings", exact=True).click()
                entered = "settings" if role in ("Admin", "Super Admin", "Owner") else "settings?tab=profile"
                expect(page).to_have_url(base + entered)
                expect(nav.get_by_role("link", name="Team Directory", exact=True)).to_be_visible()
                expect(nav.get_by_role("link", name="Appearance", exact=True)).to_have_count(
                    1 if role in ("Admin", "Super Admin", "Owner") else 0
                )
        print("Desktop and 320/390px: workspace-first switcher, keyboard, Projects, Chat and AI in Home, Calendar and Files in Organize, bottom Settings and account tools, direct-route highlighting, focus, and mobile create dialog PASS", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", required=True)
    parser.add_argument("--chromium")
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{server.server_port}/Flow-sync/#/"
        with sync_playwright() as playwright:
            with playwright.chromium.launch(executable_path=args.chromium) as browser:
                verify(browser, base)
