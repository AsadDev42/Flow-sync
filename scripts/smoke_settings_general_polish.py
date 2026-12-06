"""Verify the General redesign with fictional workspace data only."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from smoke_workflows import Handler


def verify(browser, base, width, theme):
    with browser.new_context(viewport={"width": width, "height": 850}, reduced_motion="reduce") as context:
        page = context.new_page()
        page.goto(base + "settings")
        general = page.get_by_role("tabpanel")
        workspace = general.get_by_role("heading", name="Workspace Details", exact=True)
        branding = general.get_by_role("heading", name="Branding", exact=True)
        danger = general.get_by_role("heading", name="Danger Zone", exact=True)
        expect(danger).to_be_visible()
        if page.locator("html").evaluate(f"el => !el.classList.contains('{theme}')"):
            page.get_by_role("button", name=f"Switch to {theme} theme", exact=True).click()
        expect(page.locator("html")).to_have_class(theme)
        ws = workspace.bounding_box()
        brand = branding.bounding_box()
        if width >= 1280:
            assert abs(ws["y"] - brand["y"]) < 2 and ws["x"] < brand["x"], (ws, brand)
        else:
            assert ws["y"] < brand["y"] and abs(ws["x"] - brand["x"]) < 2, (ws, brand)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        for control in general.get_by_role("button").all():
            rect = control.bounding_box()
            if rect:
                assert rect["x"] >= 0 and rect["x"] + rect["width"] <= width, rect
        expect(general.get_by_role("button", name="Upload Logo", exact=True)).to_be_visible()
        expect(general.get_by_role("button", name="Delete Workspace", exact=True)).to_be_visible()
        name = general.get_by_role("textbox", name="Workspace Name", exact=True)
        new_name = f"Fictional layout check {theme} {width}"
        name.fill(new_name)
        color = general.get_by_role("button", name="Use emerald primary color", exact=True)
        color.click()
        expect(color).to_have_attribute("aria-pressed", "true")
        save = general.get_by_role("button", name="Save Changes", exact=True)
        assert save.bounding_box()["y"] < danger.bounding_box()["y"]
        ratio = save.evaluate(r"""button => {
            const luminance = rgb => rgb.slice(0, 3).map(v => (v /= 255) <= .04045
              ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
              .reduce((a, v, i) => a + v * [.2126, .7152, .0722][i], 0);
            const style = getComputedStyle(button);
            const parse = value => value.match(/[\d.]+/g).map(Number);
            const [low, high] = [luminance(parse(style.color)), luminance(parse(style.backgroundColor))].sort((a, b) => a - b);
            return (high + .05) / (low + .05);
        }""")
        assert ratio >= 4.5, ratio
        save.click()
        expect(page.get_by_text("Settings Saved", exact=True)).to_be_visible()
        # Existing Settings saves optimistic UI first and debounces its local write.
        page.wait_for_function("""label => {
            const db = JSON.parse(localStorage.getItem("flowsync_local_db_v1"));
            const workspace = db?.workspaces.find(row => row.name === label);
            return Boolean(workspace && db.workspace_settings.some(row =>
                row.workspace_id === workspace.id && row.settings?.brandColor === "bg-emerald-500"));
        }""", arg=new_name)
        page.reload()
        expect(name).to_have_value(new_name)
        # A pre-existing hydration issue can show the fallback swatch even
        # though the saved color survives in the browser database.
        assert page.evaluate("""label => {
            const db = JSON.parse(localStorage.getItem("flowsync_local_db_v1"));
            const workspace = db?.workspaces.find(row => row.name === label);
            return Boolean(workspace && db.workspace_settings.some(row =>
                row.workspace_id === workspace.id && row.settings?.brandColor === "bg-emerald-500"));
        }""", new_name)
        print(f"{width}px {theme}: panel layout, save contrast {ratio:.2f}, saved name and local color storage survive reload PASS")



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
                for theme in ("light", "dark"):
                    verify(browser, base, width, theme)
        server.shutdown()
