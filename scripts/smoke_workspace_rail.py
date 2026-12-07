"""Check both independent desktop sidebar controls, and the existing mobile drawer."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from smoke_workflows import Handler


def verify(browser, base):
    with browser.new_context(viewport={"width": 1440, "height": 850}, reduced_motion="reduce") as context:
        page = context.new_page()
        page.route("https://**/*", lambda route: route.abort())
        page.goto(base + "dashboard")
        main = page.get_by_role("main")
        sidebar = page.locator("#desktop-workspace-sidebar")
        rail = page.locator("#desktop-workspace-switcher")
        nav = sidebar.get_by_role("navigation", name="Workspace pages")
        close_rail = sidebar.get_by_role("button", name="Collapse workspace switcher", exact=True)
        open_rail = sidebar.get_by_role("button", name="Expand workspace switcher", exact=True)
        close_nav = page.get_by_role("button", name="Collapse sidebar", exact=True)
        open_nav = page.get_by_role("button", name="Expand sidebar", exact=True)

        def buttons_only(navigation):
            expect(navigation.get_by_role("link", name="Projects", exact=True)).to_be_visible()
            links = navigation.get_by_role("link")
            labels = links.evaluate_all("items => items.map(item => item.getAttribute('aria-label') || item.querySelector('span.flex-1')?.textContent?.trim())")
            for first, second in (("Channels", "Messages"), ("Calendar", "Reminders"),
                                  ("Time Tracker", "Reports"), ("Integrations", "Settings")):
                assert labels.index(second) == labels.index(first) + 1, labels
            assert labels[0] == "Home" and labels[-1] == "Settings", labels
            assert len(labels) == 17 and len(set(labels)) == 17, labels
            assert not {"Team Directory", "SOPs", "Billing"} & set(labels), labels
            expect(navigation.get_by_role("link", name="Home", exact=True)).to_have_attribute("aria-current", "page")
            categories = navigation.get_by_role("heading")
            assert categories.count() > 0
            assert categories.evaluate_all("""headings => headings.every(heading => {
                const rect = heading.getBoundingClientRect();
                return rect.width <= 1 && rect.height <= 1 &&
                    parseFloat(getComputedStyle(heading.parentElement).borderBottomWidth) === 0;
            })"""), "Category headings or group dividers are visible"

        expect(close_rail).to_have_attribute("aria-controls", "desktop-workspace-switcher")
        expect(close_rail).to_have_attribute("aria-expanded", "true")
        add = rail.get_by_role("button", name="Add workspace", exact=True)
        expect(add).to_be_visible()
        expect(close_nav).to_have_count(1)
        expect(rail.get_by_role("button", name="Collapse sidebar", exact=True)).to_be_visible()
        assert add.evaluate("(button) => button.nextElementSibling?.getAttribute('aria-label')") == "Collapse sidebar"
        expect(page.locator(".header-container").get_by_role("button", name="Collapse sidebar", exact=True)).to_have_count(0)
        expect(close_nav).to_have_attribute("aria-controls", "desktop-page-sidebar")
        buttons_only(nav)
        full_width = main.bounding_box()["width"]

        # When the rail is visible its toggle is the one under Add workspace.
        close_nav.press("Enter")
        expect(open_nav).to_be_focused()
        expect(open_nav).to_have_count(1)
        assert add.evaluate("(button) => button.nextElementSibling?.getAttribute('aria-label')") == "Expand sidebar"
        open_nav.press("Space")
        expect(close_nav).to_be_focused()
        page.wait_for_function("width => document.querySelector('main').getBoundingClientRect().width === width", arg=full_width)
        close_rail.focus()
        close_rail.press("Enter")
        expect(open_rail).to_be_focused()
        expect(open_rail).to_have_attribute("aria-expanded", "false")
        expect(rail).to_be_hidden()
        expect(close_nav).to_have_count(0)
        expect(open_nav).to_have_count(0)
        buttons_only(nav)
        assert main.bounding_box()["width"] == full_width + 72

        open_rail.press("Space")
        expect(close_rail).to_be_focused()
        expect(close_nav).to_be_visible()
        close_nav.press("Enter")
        expect(open_nav).to_be_focused()
        close_rail.press("Enter")
        expect(open_rail).to_be_focused()
        expect(open_nav).to_have_count(0)
        page.reload()
        expect(open_rail).to_be_visible()
        expect(rail).to_be_hidden()
        expect(open_nav).to_have_count(0)

        for width in (320, 390):
            page.set_viewport_size({"width": width, "height": 850})
            page.get_by_role("button", name="Open workspace navigation", exact=True).click()
            drawer = page.get_by_role("dialog", name="Workspace navigation", exact=True)
            expect(drawer.get_by_role("button", name="Add workspace", exact=True)).to_be_visible()
            expect(drawer.get_by_role("button", name="Switch to FlowSync Workspace", exact=True)).to_be_visible()
            expect(drawer.get_by_role("button", name="Expand workspace switcher", exact=True)).to_have_count(0)
            expect(page.get_by_role("button", name="Expand sidebar", exact=True)).to_have_count(0)
            buttons_only(drawer.get_by_role("navigation", name="Workspace pages"))
            drawer.get_by_role("button", name="Close", exact=True).click()
            expect(drawer).to_be_hidden()

        page.set_viewport_size({"width": 1440, "height": 850})
        expect(open_rail).to_be_visible()
        open_rail.press("Space")
        expect(close_rail).to_be_focused()
        expect(rail.get_by_role("button", name="Add workspace", exact=True)).to_be_visible()
        expect(open_nav).to_have_attribute("aria-expanded", "false")
        expect(open_nav).to_have_count(1)
        expect(rail.get_by_role("button", name="Expand sidebar", exact=True)).to_be_visible()
        open_nav.press("Enter")
        expect(close_nav).to_be_visible()
        page.wait_for_function("width => document.querySelector('main').getBoundingClientRect().width === width", arg=full_width)
        page.reload()
        expect(close_rail).to_be_visible()
        expect(close_nav).to_be_visible()
        print("1440px divider-free buttons, no duplicate control, collapse/restore, keyboard focus, 72px gain and reload; 320/390px workspace drawer unchanged PASS", flush=True)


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
