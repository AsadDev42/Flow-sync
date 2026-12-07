"""Check Start here card illustrations and motion on a local Pages demo."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
import re
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from smoke_account_tools import open_account_tool

from smoke_dashboard_guide import exercise
from smoke_theme_toggle import set_theme
from smoke_workflows import Handler


def owner_cards(browser, base, width, reduced_motion, screenshots):
    phone = width < 1024
    with browser.new_context(viewport={"width": width, "height": 840}, is_mobile=phone,
                             has_touch=phone, reduced_motion=reduced_motion) as context:
        page = context.new_page()
        page.goto(base + "dashboard")
        if phone:
            page.get_by_role("button", name="Open workspace navigation").click()
        open_account_tool(page, "Workspace guide")
        choice = page.get_by_label("Preview a demo role")
        choice.select_option("Owner")
        if phone:
            expect(page.get_by_role("dialog", name="Workspace navigation", exact=True)).to_be_hidden()
        else:
            choice.locator("xpath=ancestor::*[@role='dialog']").get_by_role("button", name="Close", exact=True).click()

        guide = page.get_by_role("region", name="Start here", exact=True)
        expect(guide.get_by_role("link")).to_have_count(3)
        expect(guide.get_by_role("img")).to_have_count(0)
        expected = [
            ("Open a project", "project", "/projects"),
            ("Find my team", "team", "/settings?tab=team"),
            ("Review team access", "access", "/settings?tab=permissions"),
        ]
        for label, kind, path in expected:
            link = guide.get_by_role("link", name=label, exact=False)
            expect(link).to_have_attribute("href", re.compile(r"#" + re.escape(path) + "$"))
            expect(link.locator("svg")).to_have_count(1)
            art = link.locator(f'[data-start-guide-art="{kind}"]')
            expect(art).to_be_visible()
            expect(art).to_have_attribute("aria-hidden", "true")
            expect(art).to_have_attribute("focusable", "false")

        first = guide.get_by_role("link", name="Open a project", exact=False)
        illustration = first.locator('[data-start-guide-art="project"]')
        if not phone:
            first.hover()
            if reduced_motion == "reduce":
                expect(illustration).to_have_css("transform", "none")
                duration = illustration.evaluate("(svg) => parseFloat(getComputedStyle(svg).transitionDuration)")
                assert duration <= 0.001, duration
            else:
                expect(illustration).to_have_css("transform", re.compile(r"^matrix\("))
                expect(illustration).to_have_css("transition-duration", "0.2s")
            page.get_by_role("heading", name="Start here", exact=True).hover()

        for color in ("Dark", "Light"):
            set_theme(page, color)
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            assert guide.evaluate("(guide) => guide.getBoundingClientRect().right <= innerWidth")
            if screenshots and reduced_motion == "no-preference":
                guide.screenshot(path=str(screenshots / f"start-here-{width}-{color.lower()}.png"))
        first.focus()
        expect(first).to_be_focused()
        first.press("Enter")
        expect(page).to_have_url(base + "projects")
        expect(page.get_by_role("heading", name="Projects", exact=True)).to_be_visible()
    print(f"{width}px Owner: three contextual images and exact routes, {reduced_motion}, dark/light, keyboard navigation PASS", flush=True)


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("--root", required=True)
    cli.add_argument("--chromium")
    cli.add_argument("--screenshots", type=Path)
    args = cli.parse_args()
    if args.screenshots:
        args.screenshots.mkdir(parents=True, exist_ok=True)
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{server.server_port}/Flow-sync/#/"
        try:
            with sync_playwright() as p:
                with p.chromium.launch(executable_path=args.chromium) as browser:
                    for width, motion in ((390, "no-preference"), (1440, "no-preference"), (1440, "reduce")):
                        owner_cards(browser, base, width, motion, args.screenshots)
                    for width in (320, 1024):
                        for role in ("Member", "Admin", "Super Admin"):
                            exercise(browser, base, width, role)
        finally:
            server.shutdown()
