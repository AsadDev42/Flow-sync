"""Exercise the Workspace and Appearance settings redesign without changing real data."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from smoke_workflows import Handler


def verify(browser, base, width):
    with browser.new_context(viewport={"width": width, "height": 850}, reduced_motion="reduce") as context:
        page = context.new_page()
        page.goto(base + "settings?tab=workspace")
        nav = page.get_by_role("tablist", name="Settings sections")
        panel = page.get_by_role("tabpanel")
        expect(panel.get_by_role("heading", name="Workspace Customization", exact=True)).to_be_visible()
        expect(panel.get_by_role("textbox", name="Workspace Name", exact=True)).to_be_visible()
        chooser_button = panel.get_by_role("button", name="Choose File", exact=True)
        with page.expect_file_chooser() as opened:
            chooser_button.click()
        assert opened.value.element.get_attribute("accept") == "image/jpeg, image/png, image/webp"
        expect(panel.get_by_role("switch", name="Custom login page unavailable")).to_be_disabled()
        primary = panel.get_by_role("group", name="Brand Color (Primary)", exact=True)
        accent = panel.get_by_role("group", name="Accent Color", exact=True)
        primary.get_by_role("button", name="Use emerald primary color").click()
        expect(primary.get_by_role("button", name="Use emerald primary color")).to_have_attribute("aria-pressed", "true")
        primary.get_by_role("button", name="Reset", exact=True).click()
        expect(primary.get_by_role("button", name="Use blue primary color")).to_have_attribute("aria-pressed", "true")
        expect(accent.get_by_role("button", name="Use teal accent color")).to_be_visible()
        expect(panel.get_by_role("button", name="Save Changes", exact=True)).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")

        nav.get_by_role("tab", name="Appearance", exact=True).click()
        expect(page).to_have_url(base + "settings?tab=appearance")
        for heading in ("Interface", "Theme Colors & Gradients", "Theme Presets", "Gradient Themes"):
            expect(panel.get_by_role("heading", name=heading, exact=True)).to_be_visible()
        for control in ("Default workspace theme", "Font Selection", "Density Options", "Sidebar Layout", "Direction"):
            expect(panel.get_by_role("combobox", name=control, exact=True)).to_be_visible()
        expect(panel.get_by_role("button", name="Cosmic", exact=True)).to_be_visible()
        expect(panel.get_by_role("button", name="Save Appearance", exact=True)).to_be_visible()
        panel.get_by_role("button", name="Reset to Default", exact=True).click()
        confirmation = page.get_by_role("dialog", name="Reset appearance settings to default?", exact=True)
        expect(confirmation).to_be_visible()
        confirmation.get_by_role("button", name="Cancel", exact=True).click()
        expect(confirmation).to_be_hidden()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        print(f"{width}px Workspace chooser and palette, Appearance controls and reset cancel passed", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", required=True)
    parser.add_argument("--chromium")
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{server.server_port}/Flow-sync/#/"
        with sync_playwright() as playwright, playwright.chromium.launch(executable_path=args.chromium) as browser:
            for width in (320, 390, 1024, 1440):
                verify(browser, base, width)
        server.shutdown()
