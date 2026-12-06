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
    with browser.new_context(viewport={"width": width, "height": 850}) as context:
        page = context.new_page()
        page.goto(base + "dashboard")
        initial = page.get_by_role("button", name=re.compile(r"^Switch to (?:light|dark) theme$"))
        expect(initial).to_be_visible()
        target = initial.get_attribute("aria-label").split()[2]
        previous = "dark" if target == "light" else "light"
        initial.focus()
        initial.press("Enter")
        expect(page.locator("html")).to_have_class(target)
        expect(page.get_by_role("menu")).to_have_count(0)
        page.reload()
        expect(page.locator("html")).to_have_class(target)
        set_theme(page, previous)
        expect(page.get_by_role("menu")).to_have_count(0)
        page.get_by_role("button", name="Account menu").click()
        page.get_by_role("menuitem", name="Use workspace theme", exact=True).click()
        assert page.evaluate("localStorage.getItem('flowsync.theme.preference')") is None
        expect(page.locator("html")).to_have_class(previous)
        print(f"{width}px: immediate theme switching, keyboard, reload, workspace default passed", flush=True)
