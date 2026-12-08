"""Verify Settings team navigation and the responsive permission matrix."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from smoke_workflows import Handler


def verify(browser, base, width):
    with browser.new_context(viewport={"width": width, "height": 850}, reduced_motion="reduce") as context:
        page = context.new_page()
        page.goto(base + "settings?tab=team")
        panel = page.locator("[data-settings-panel]")
        expect(panel.get_by_role("heading", name="Members", exact=True)).to_be_visible()
        search = panel.get_by_role("textbox", name="Find a team member")
        role = panel.get_by_role("combobox", name="Filter team by role")
        expect(role).to_be_visible()
        expect(panel.get_by_role("button", name="Invite Member", exact=True)).to_be_enabled()
        search.fill("there-is-no-demo-match-112")
        expect(panel.get_by_text("No members match this search.")).to_be_visible()
        panel.get_by_role("button", name="Clear team filters").click()
        expect(search).to_be_focused()
        expect(search).to_have_value("")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        panel.get_by_role("button", name="Invite Member", exact=True).click()
        invite = page.get_by_role("dialog", name="Invite Team Member")
        expect(invite.get_by_role("button", name="Create Invite Link")).to_be_visible()
        page.keyboard.press("Escape")
        expect(invite).to_be_hidden()

        page.goto(base + "settings?tab=permissions")
        expect(panel.get_by_role("heading", name="Role Permissions", exact=True)).to_be_visible()
        matrix = panel.get_by_role("region", name="Role permissions matrix")
        locked = matrix.get_by_role("switch", name="Super Admin: Manage Workspace", exact=True)
        expect(locked).to_be_checked()
        expect(locked).to_be_disabled()
        expect(matrix.get_by_role("switch", name="Member: Create Tasks", exact=True)).to_be_enabled()
        expect(panel.get_by_role("button", name="Add Custom Role", exact=True)).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        if width == 320:
            matrix.focus()
            expect(matrix).to_be_focused()
            result = matrix.evaluate("""node => {
                const col = node.querySelector('th[scope="row"]');
                const before = col.getBoundingClientRect().left;
                node.scrollLeft = node.scrollWidth;
                return [node.scrollLeft, Math.abs(before - col.getBoundingClientRect().left)];
            }""")
            assert result[0] > 0 and result[1] < 2, result
        print(f"{width}px: Team filters/invite dialog and accessible permission matrix passed", flush=True)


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
