"""Check the workspace-first sidebar, grouped navigation, and mobile drawer."""
import argparse
import re
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from smoke_workflows import Handler


def verify(browser, base):
    with browser.new_context(viewport={"width": 1440, "height": 850}, reduced_motion="reduce") as context:
        page = context.new_page()
        page.set_default_timeout(7000)
        page.route("https://**/*", lambda route: route.abort())
        page.goto(base + "dashboard")
        main = page.get_by_role("main")
        sidebar = page.locator("#desktop-workspace-sidebar")
        rail = page.locator("#desktop-section-shortcuts")
        nav = sidebar.get_by_role("navigation", name="Workspace pages")
        hide_rail = sidebar.get_by_role("button", name="Hide section shortcuts", exact=True)
        show_rail = sidebar.get_by_role("button", name="Show section shortcuts", exact=True)
        close_nav = sidebar.get_by_role("button", name="Collapse sidebar", exact=True)
        open_nav = sidebar.get_by_role("button", name="Expand sidebar", exact=True)

        def verify_navigation(navigation):
            labels = navigation.get_by_role("link").evaluate_all(
                "items => items.map(item => item.getAttribute('aria-label') || item.querySelector('span.flex-1')?.textContent?.trim())"
            )
            assert labels[0] == "Home" and labels[-1] == "Settings", labels
            assert len(labels) == 17 and len(set(labels)) == 17, labels
            assert not {"Team Directory", "SOPs", "Billing"} & set(labels), labels
            assert navigation.get_by_role("heading").all_text_contents() == [
                "Work", "Chat", "Plan", "Resources", "Operations", "Workspace setup",
            ]
            expect(navigation.get_by_role("heading", name="Operations")).to_be_visible()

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
        expect(sidebar.get_by_role("heading", name="Home", exact=True)).to_be_visible()
        expect(nav.get_by_role("link", name="Home", exact=True)).to_have_attribute("aria-current", "page")
        expect(nav.get_by_role("link", name="Inbox", exact=True)).to_have_count(1)
        expect(nav.get_by_role("heading", name="Channels", exact=True)).to_be_visible()
        expect(nav.get_by_role("heading", name="Direct Messages", exact=True)).to_be_visible()
        assert rail.get_by_role("link").all_text_contents() == ["Home", "Planner", "AI", "More"]
        assert sidebar.get_by_role("button", name=re.compile("Switch workspace:")).bounding_box()["y"] < rail.bounding_box()["y"]
        rail.get_by_role("link", name="Planner", exact=True).press("Enter")
        expect(page).to_have_url(base + "calendar")
        expect(nav.get_by_role("link", name="Calendar", exact=True)).to_have_attribute("aria-current", "page")
        rail.get_by_role("link", name="AI", exact=True).click()
        expect(page).to_have_url(base + "ai")
        expect(nav.get_by_role("link", name="AI Assistant", exact=True)).to_be_visible()
        rail.get_by_role("link", name="More", exact=True).click()
        expect(page).to_have_url(base + "files")
        expect(nav.get_by_role("link", name="Settings", exact=True)).to_be_visible()
        page.go_back()
        expect(rail.get_by_role("link", name="AI", exact=True)).to_have_attribute("aria-current", "location")
        rail.get_by_role("link", name="Home", exact=True).click()
        sidebar.get_by_role("button", name="Create in workspace").click()
        page.get_by_role("menuitem", name="New task", exact=True).click()
        expect(page).to_have_url(base + "tasks?new=1")
        expect(page.get_by_role("dialog", name="Create New Task")).to_be_visible()
        page.keyboard.press("Escape")
        expect(page.get_by_role("dialog", name="Create New Task")).to_be_hidden()
        expect(hide_rail).to_have_attribute("aria-controls", "desktop-section-shortcuts")
        expect(close_nav).to_have_attribute("aria-controls", "desktop-page-sidebar")
        full_width = main.bounding_box()["width"]
        hide_rail.press("Enter")
        expect(show_rail).to_be_focused()
        expect(rail).to_be_hidden()
        verify_navigation(nav)
        page.wait_for_function("w => document.querySelector('main').getBoundingClientRect().width === w", arg=full_width + 56)

        close_nav.press("Enter")
        expect(open_nav).to_be_focused()
        expect(rail).to_be_hidden()
        verify_switcher(sidebar)
        page.reload()
        expect(open_nav).to_be_visible()
        expect(rail).to_be_hidden()
        open_nav.press("Space")
        expect(close_nav).to_be_focused()
        expect(show_rail).to_be_visible()
        expect(rail).to_be_hidden()
        show_rail.press("Space")
        expect(hide_rail).to_be_focused()
        expect(rail).to_be_visible()

        page.goto(base + "projects")
        expect(nav.get_by_role("link", name="Projects", exact=True)).to_have_attribute("aria-current", "page")
        for width in (320, 390):
            page.set_viewport_size({"width": width, "height": 850})
            trigger = page.get_by_role("button", name="Open workspace navigation", exact=True)
            trigger.click()
            drawer = page.get_by_role("dialog", name="Workspace navigation", exact=True)
            verify_switcher(drawer, mobile=True)
            drawer_nav = drawer.get_by_role("navigation", name="Workspace pages")
            verify_navigation(drawer_nav)
            expect(drawer.get_by_role("button", name="Hide section shortcuts", exact=True)).to_have_count(0)
            assert drawer.evaluate("el => el.scrollWidth <= el.clientWidth")
            guide = drawer.get_by_role("button", name="Workspace guide", exact=True)
            expect(guide).to_be_in_viewport(ratio=1)
            expect(drawer.get_by_role("button", name="Scale demo", exact=True)).to_be_in_viewport(ratio=1)
            drawer_nav.get_by_role("link", name="Home", exact=True).click()
            expect(drawer).to_be_hidden()
            expect(trigger).to_be_focused()
            assert page.url.endswith("/dashboard")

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
            sidebar.get_by_role("button", name="Workspace guide", exact=True).click()
            page.get_by_role("combobox", name="Preview a demo role", exact=True).select_option(role)
            page.keyboard.press("Escape")
            if role != "Owner":
                expect(sidebar.get_by_text(f"Sample role: {role}", exact=True)).to_be_visible()
            rail.get_by_role("link", name="Home", exact=True).click()
            expect(nav.get_by_role("link", name="Projects", exact=True)).to_be_visible()
            if role == "Client":
                expect(nav.get_by_role("link", name="Inbox", exact=True)).to_have_count(0)
                expect(rail.get_by_role("link", name="AI", exact=True)).to_have_count(0)
            else:
                expect(nav.get_by_role("link", name="My tasks", exact=True)).to_have_attribute("href", re.compile(r"/tasks\?scope=mine$"))
            rail.get_by_role("link", name="More", exact=True).click()
            if role == "Client":
                expect(nav.get_by_role("link", name="Settings", exact=True)).to_have_count(0)
            else:
                pay_link = "Payroll" if role in ("Admin", "Super Admin", "Owner") else "My payslips"
                expect(nav.get_by_role("link", name=pay_link, exact=True)).to_have_attribute("href", re.compile(r"/payroll$"))
        print("Desktop and 320/390px: workspace-first switcher, keyboard and rail collapse persistence, 17 unchanged links, direct-route highlighting, focus, and mobile create dialog PASS", flush=True)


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
