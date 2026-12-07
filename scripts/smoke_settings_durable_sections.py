"""Exercise confirmed Workspace and Appearance saves in a disposable Pages demo."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from smoke_workflows import Handler


def verify(browser, base, width):
    with browser.new_context(viewport={"width": width, "height": 850}, reduced_motion="reduce") as context:
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(base + "settings?tab=workspace")
        settings = page.get_by_role("tablist", name="Settings sections")
        panel = page.get_by_role("tabpanel")
        name = panel.get_by_role("textbox", name="Workspace Name")
        save = panel.get_by_role("button", name="Save Changes", exact=True)
        expect(name).to_be_visible()
        name.fill("   ")
        expect(save).to_be_disabled()
        accepted_name = f"Fictional QA workspace {width}"
        name.fill(accepted_name)
        green = panel.get_by_role("button", name="Use emerald primary color")
        green.click()
        save.click()
        expect(page.get_by_text("Settings Saved", exact=True)).to_be_visible()
        page.reload()
        expect(name).to_have_value(accepted_name)
        expect(green).to_have_attribute("aria-pressed", "true")

        name.fill("Do not save this draft via Appearance")
        settings.get_by_role("tab", name="Appearance", exact=True).click()
        appearance_save = panel.get_by_role("button", name="Save Appearance", exact=True)
        density = panel.get_by_role("combobox", name="Density Options")
        density.click()
        page.get_by_role("option", name="Compact", exact=True).click()
        panel.get_by_role("button", name="Ocean Blue", exact=True).click()
        panel.get_by_role("button", name="Cosmic", exact=True).click()
        start = panel.get_by_label("Start Color", exact=True)
        expect(start).to_have_value("#8b5cf6")
        before = page.evaluate("""() => {
            const original = Storage.prototype.setItem;
            window.restoreDemoStorage = () => { Storage.prototype.setItem = original; };
            Storage.prototype.setItem = function (key, value) {
                if (key === "flowsync_local_db_v1") throw new DOMException("Test quota", "QuotaExceededError");
                return original.call(this, key, value);
            };
            return localStorage.getItem("flowsync_local_db_v1");
        }""")
        appearance_save.click()
        expect(panel.get_by_role("alert")).to_have_text("Browser storage is full. Free up space and try again.")
        expect(page.get_by_text("Appearance Saved", exact=True)).to_have_count(0)
        expect(start).to_have_value("#8b5cf6")
        assert page.evaluate('localStorage.getItem("flowsync_local_db_v1")') == before
        page.evaluate("window.restoreDemoStorage()")
        appearance_save.click()
        expect(page.get_by_text("Appearance Saved", exact=True)).to_be_visible()
        page.reload()
        expect(density).to_have_text("Compact")
        expect(start).to_have_value("#8b5cf6")
        expect(panel.get_by_label("Custom primary color")).to_have_value("#0ea5e9")

        open_reset = panel.get_by_role("button", name="Reset to Default", exact=True)
        open_reset.click()
        reset = page.get_by_role("dialog", name="Reset appearance settings to default?")
        reset.get_by_role("button", name="Cancel", exact=True).click()
        expect(start).to_have_value("#8b5cf6")
        open_reset.click()
        reset.get_by_role("button", name="Reset", exact=True).click()
        expect(panel.get_by_label("Start Color", exact=True)).to_have_value("#4f8cff")
        appearance_save.click()
        expect(page.get_by_text("Appearance Saved", exact=True)).to_be_visible()
        page.reload()
        expect(density).to_have_text("Compact")
        expect(start).to_have_value("#4f8cff")
        settings.get_by_role("tab", name="Workspace", exact=True).click()
        expect(name).to_have_value(accepted_name)
        assert not errors, errors
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        print(f"{width}px: Workspace save/reload, Appearance quota/retry/reload and reset, preserved density and workspace name PASS", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", required=True)
    parser.add_argument("--chromium")
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{server.server_port}/Flow-sync/#/"
        with sync_playwright() as playwright, playwright.chromium.launch(executable_path=args.chromium) as browser:
            for width in (320, 390, 1440):
                verify(browser, base, width)
        server.shutdown()
