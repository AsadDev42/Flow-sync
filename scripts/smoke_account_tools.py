"""Shared Playwright interaction for tools now under the account menu."""
from playwright.sync_api import expect


def open_account_tool(page, label):
    drawer = page.get_by_role("dialog", name="Workspace navigation", exact=True)
    if drawer.is_visible():
        drawer.get_by_role("button", name="Close", exact=True).click()
        expect(drawer).to_be_hidden()
    account = page.get_by_role("button", name="Account menu", exact=True)
    account.click()
    page.get_by_role("menuitem", name=label, exact=True).click()
    return account
