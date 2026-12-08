"""Check that the screenshot-inspired neutral palette reaches the workspace."""
import argparse
import re
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from smoke_light_readability import check
from smoke_theme_toggle import set_theme
from smoke_workflows import Handler


ROUTES = {
    "dashboard": r"(Good|Hello|Welcome).+",
    "projects": "Projects",
    "tasks": "Tasks",
    "kanban": r"Task Board|.+ Tasks",
    "channels": "Channels",
    "messages": "Messages",
    "calendar": "Calendar",
    "video-recording": "Video Recording",
    "files": "Files & Documents",
    "ai": "FlowSync AI Assistant",
    "reminders": "Reminders",
    "notifications": "Notifications",
    "settings": "Settings",
    "integrations": "Integrations",
    "billing": "Plans & Billing",
    "sops": "SOPs & Knowledge",
    "reports": "Reports",
    "time-tracker": "Time Tracker",
    "timesheets": "Weekly timesheets",
    "leave": "Leave",
    "payroll": "Payroll",
}


def exercise(browser, base, width, theme, routes=ROUTES):
    with browser.new_context(viewport={"width": width, "height": 850}, reduced_motion="reduce") as context:
        page = context.new_page()
        page.set_default_timeout(12000)
        page.goto(base + "dashboard")
        set_theme(page, theme)
        accent = "rgb(85, 68, 183)" if theme == "Light" else "rgb(166, 154, 255)"
        action_color = "rgb(48, 48, 48)" if theme == "Light" else "rgb(229, 229, 229)"
        canvas = "rgb(247, 247, 247)" if theme == "Light" else "rgb(25, 25, 25)"
        surface = "rgb(255, 255, 255)" if theme == "Light" else "rgb(34, 34, 34)"
        for route, heading in routes.items():
            page.goto(base + route)
            main = page.locator("#workspace-main-content")
            expect(main.get_by_role("heading", level=1, name=re.compile(f"^(?:{heading})$"))).to_be_visible()
            expect(page.locator(".workspace-shell-root > main")).to_have_css("background-color", canvas)
            expect(page.locator(".workspace-content-toolbar")).to_have_css("background-color", surface)
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), route

        metrics = {}
        page.goto(base + "reports")
        active = page.get_by_role("button", name="My Time", exact=True)
        expect(active).to_have_attribute("aria-pressed", "true")
        expect(active).to_have_css("background-color",
            "rgb(234, 234, 234)" if theme == "Light" else "rgb(50, 50, 50)")
        check(metrics, "Report filter selection", active)

        page.goto(base + "projects")
        page.get_by_role("button", name="New Project", exact=True).click()
        dialog = page.get_by_role("dialog", name="Create New Project")
        field = dialog.get_by_label("Project Name")
        field.fill("Sample contrast check")
        action = dialog.get_by_role("button", name="Create Project", exact=True)
        expect(action).to_have_css("background-color", action_color)
        check(metrics, "Project action", action)
        check(metrics, "Control outline", field, minimum=3, property="borderTopColor", adjacent=True)
        page.keyboard.press("Escape")

        page.goto(base + "channels")
        sidebar = page.get_by_role("complementary", name="Channel list")
        expect(sidebar).to_have_css("background-color",
            "rgb(248, 248, 248)" if theme == "Light" else "rgb(32, 32, 32)")
        check(metrics, "Channels text", sidebar.get_by_role("heading", level=1))
        sidebar.get_by_role("button", name="New channel", exact=True).click()
        page.get_by_placeholder("e.g. marketing").fill("Theme QA")
        page.get_by_role("button", name="Create", exact=True).click()
        composer = page.get_by_role("textbox", name="Channel message")
        composer.fill("https://example.com/")
        send = page.get_by_role("button", name="Send channel message")
        expect(send).to_have_css("background-color", action_color)
        check(metrics, "Channel send action", send)
        send.click()
        link = page.get_by_role("link", name="https://example.com/", exact=True)
        expect(link).to_have_css("color", accent)
        check(metrics, "Channel link", link)

        for name, metric in metrics.items():
            assert metric["ratio"] >= metric["minimum"], (name, metric)
        print(f"{width}px {theme}: {len(routes)} screens, shared surfaces and CTA/link colors; "
              f"sample contrast {[(name, round(m['ratio'], 2)) for name, m in metrics.items()]}", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", required=True)
    parser.add_argument("--chromium")
    args = parser.parse_args()
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root))
    Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as p, p.chromium.launch(executable_path=args.chromium) as browser:
            base = f"http://127.0.0.1:{server.server_port}/Flow-sync/#/"
            for width in (390, 1180, 1440):
                for theme in ("Light", "Dark"):
                    exercise(browser, base, width, theme)
    finally:
        server.shutdown()
        server.server_close()
