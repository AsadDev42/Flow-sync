"""Verify the one-click theme switch and preserve workspace-default behavior."""
import re

from playwright.sync_api import expect


def set_theme(page, scheme):
    target = scheme.lower()
    expect(page.get_by_role("button", name=re.compile(r"^Switch to (?:light|dark) theme$"))).to_be_visible()
    switch = page.get_by_role("button", name=f"Switch to {target} theme", exact=True)
    if switch.is_visible():
        switch.click()
    expect(page.locator("html")).to_have_class(target)


def exercise(browser, base, width):
    with browser.new_context(viewport={"width": width, "height": 850}, color_scheme="dark") as context:
        page = context.new_page()
        page.goto(base + "dashboard")
        initial = page.get_by_role("button", name=re.compile(r"^Switch to (?:light|dark) theme$"))
        expect(initial).to_be_visible()
        expect(page.locator("html")).to_have_class("light")
        expect(initial).to_have_attribute("aria-label", "Switch to dark theme")
        # Brand must be visible in the sidebar or the equivalent mobile drawer.
        if width < 1024:
            page.get_by_role("button", name="Open workspace navigation").click()
        mark = page.locator('img[src*="/favicon.svg?v=ribbon-1"]:visible').first
        favicon = page.locator('link[rel="icon"]')
        assert favicon.get_attribute("href").endswith("/favicon.svg?v=ribbon-1")
        expect(mark).to_be_visible()
        assert mark.evaluate("(image) => image.complete && image.naturalWidth > 0")
        if width < 1024:
            page.keyboard.press("Escape")
        initial.focus()
        initial.press("Enter")
        expect(page.locator("html")).to_have_class("dark")
        expect(page.get_by_role("menu")).to_have_count(0)
        page.reload()
        expect(page.locator("html")).to_have_class("dark")
        set_theme(page, "light")
        expect(page.get_by_role("menu")).to_have_count(0)
        page.get_by_role("button", name="Account menu").click()
        page.get_by_role("menuitem", name="Use workspace theme", exact=True).click()
        assert page.evaluate("localStorage.getItem('flowsync.theme.preference')") == "workspace"
        # The existing default demo workspace has a saved Dark theme.
        # Explicitly opting into it must not change or ignore that record.
        expect(page.locator("html")).to_have_class("dark")
        page.reload()
        expect(page.locator("html")).to_have_class("dark")
        page.get_by_role("button", name="Account menu").click()
        expect(page.get_by_role("menuitem", name="Use workspace theme", exact=True)).to_have_count(0)
        print(f"{width}px: new mark loads; Light starts on dark OS; Dark and workspace modes survive reload", flush=True)
