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


def read_theme_surfaces(page, scheme, width):
    drawer = page.get_by_role("dialog", name="Workspace navigation", exact=True)
    if width < 1024:
        page.get_by_role("button", name="Open workspace navigation").click()
        expect(drawer).to_be_visible()

    # The class and icon change before the browser necessarily repaints the
    # panels. Wait for the actual themed surfaces, not just the class.
    surfaces = page.wait_for_function(r"""scheme => {
        const visible = selector => [...document.querySelectorAll(selector)].find(el => el.offsetWidth > 0);
        const style = selector => {
            const el = visible(selector);
            return el ? getComputedStyle(el) : null;
        };
        const main = style('main');
        const toolbar = style('.workspace-content-toolbar');
        const rail = style('.workspace-shell-rail');
        const panel = style('.workspace-shell-panel');
        if (!main || !toolbar || !rail || !panel) return false;
        const brightness = color => {
            const [r, g, b] = color.match(/[\d.]+/g).map(Number);
            return .2126 * r + .7152 * g + .0722 * b;
        };
        const tones = [main.backgroundColor, toolbar.backgroundColor, panel.backgroundColor].map(brightness);
        if (!tones.every(value => scheme === 'dark' ? value < 90 : value > 190)) return false;
        return {
            main: main.backgroundColor,
            toolbar: toolbar.backgroundColor,
            panel: panel.backgroundColor,
            rail: [rail.backgroundColor, rail.backgroundImage, rail.borderColor],
        };
    }""", arg=scheme).json_value()

    if width < 1024:
        page.keyboard.press("Escape")
        expect(drawer).to_be_hidden()
    return surfaces


def read_workspace_data(page):
    return page.evaluate("""() => {
        const workspace = localStorage.getItem('oneflow_activeWorkspaceId');
        const snapshot = JSON.parse(localStorage.getItem('flowsync_local_db_v1') || '{}');
        const projects = (snapshot.projects || []).filter(p => p.workspace_id === workspace);
        return [workspace, projects.map(p => p.id).sort()];
    }""")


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
        light = read_theme_surfaces(page, "light", width)
        workspace_data = read_workspace_data(page)
        assert workspace_data[0] and workspace_data[1], workspace_data
        initial.focus()
        initial.press("Enter")
        expect(page.locator("html")).to_have_class("dark")
        expect(page.get_by_role("menu")).to_have_count(0)
        dark = read_theme_surfaces(page, "dark", width)
        assert dark["rail"] != light["rail"], (dark, light)
        page.reload()
        expect(page.locator("html")).to_have_class("dark")
        assert read_theme_surfaces(page, "dark", width) == dark
        assert read_workspace_data(page) == workspace_data
        set_theme(page, "light")
        assert read_theme_surfaces(page, "light", width) == light
        expect(page.get_by_role("menu")).to_have_count(0)
        page.get_by_role("button", name="Account menu").click()
        page.get_by_role("menuitem", name="Use workspace theme", exact=True).click()
        assert page.evaluate("localStorage.getItem('flowsync.theme.preference')") == "workspace"
        # The existing default demo workspace has a saved Dark theme.
        # Explicitly opting into it must not change or ignore that record.
        expect(page.locator("html")).to_have_class("dark")
        page.reload()
        expect(page.locator("html")).to_have_class("dark")
        assert read_theme_surfaces(page, "dark", width) == dark
        assert read_workspace_data(page) == workspace_data
        page.get_by_role("button", name="Account menu").click()
        expect(page.get_by_role("menuitem", name="Use workspace theme", exact=True)).to_have_count(0)
        print(f"{width}px: new mark loads; Light starts on dark OS; themed surfaces and workspace data survive reload", flush=True)
