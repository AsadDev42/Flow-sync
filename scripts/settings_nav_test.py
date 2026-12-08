"""Exercise the real Settings sub-sidebar on desktop and mobile."""
from playwright.sync_api import expect


def settings_nav(page):
    if page.viewport_size["width"] >= 1024:
        container = page.locator("#desktop-workspace-sidebar")
        expand = container.get_by_role("button", name="Expand workspace menu", exact=True)
        if expand.is_visible():
            expand.click()
    else:
        container = page.get_by_role("dialog", name="Workspace navigation", exact=True)
        if not container.is_visible():
            page.get_by_role("button", name="Open workspace navigation", exact=True).click()
    nav = container.get_by_role("navigation", name="Workspace pages", exact=True)
    expect(nav.get_by_role("link", name="My Profile", exact=True)).to_be_visible()
    return nav


def assert_settings_current(page, label):
    nav = settings_nav(page)
    expect(nav.get_by_role("link", name=label, exact=True)).to_have_attribute("aria-current", "page")
    close_settings_nav_on_mobile(page)


def close_settings_nav_on_mobile(page):
    if page.viewport_size["width"] < 1024:
        drawer = page.get_by_role("dialog", name="Workspace navigation", exact=True)
        page.keyboard.press("Escape")
        expect(drawer).to_be_hidden()


def visit_settings_section(page, label, keyboard=False):
    link = settings_nav(page).get_by_role("link", name=label, exact=True)
    if keyboard:
        link.focus()
        page.keyboard.press("Enter")
    else:
        link.click()
    if page.viewport_size["width"] < 1024:
        expect(page.get_by_role("dialog", name="Workspace navigation", exact=True)).to_be_hidden()
    else:
        expect(link).to_have_attribute("aria-current", "page")
