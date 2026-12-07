"""Verify keyboard-first workspace creation and safe names from the shell."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from smoke_workflows import Handler


def verify(browser, base, width):
    with browser.new_context(viewport={"width": width, "height": 760}, reduced_motion="reduce") as context:
        page = context.new_page()
        page.set_default_timeout(5000)
        page.goto(base + "dashboard")
        if width < 1024:
            page.get_by_role("button", name="Open workspace navigation", exact=True).click()
        switcher_name = "Switch workspace: FlowSync Workspace"
        page.get_by_role("button", name=switcher_name, exact=True).click()
        page.get_by_role("button", name="Add workspace", exact=True).click()
        dialog = page.get_by_role("dialog", name="Create Workspace", exact=True)
        name = dialog.get_by_role("textbox", name="Workspace Name")
        create = dialog.get_by_role("button", name="Create Workspace", exact=True)
        expect(name).to_be_focused()
        expect(create).to_be_disabled(timeout=1000)
        name.fill("    ")
        expect(create).to_be_disabled(timeout=1000)
        name.press("Enter")
        expect(dialog).to_be_visible()
        assert page.evaluate("""() => JSON.parse(localStorage.getItem('flowsync_local_db_v1'))
          .workspaces.every(workspace => workspace.name.trim().length > 0)""")
        label = f"Design lab {width}"
        name.fill(f"   {label}  ")
        expect(create).to_be_enabled()
        name.press("Enter")
        expect(dialog).to_be_hidden()
        expect(page.get_by_role("status").filter(has_text=f"Workspace {label} created and selected.")).to_have_count(1)
        if width < 1024:
            opener = page.get_by_role("button", name="Open workspace navigation", exact=True)
            expect(opener).to_be_focused()
            opener.click()
        current = page.get_by_role("button", name=f"Switch workspace: {label}", exact=True)
        expect(current).to_be_visible()
        assert page.evaluate("""label => JSON.parse(localStorage.getItem('flowsync_local_db_v1'))
          .workspaces.filter(workspace => workspace.name === label).length === 1""", label)
        current.click()
        expect(page.get_by_role("button", name=label, exact=True)).to_have_attribute("aria-current", "true")
        print(f"{width}px: invalid names blocked, keyboard submit trims and creates one workspace, correct focus and active switcher", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", required=True)
    parser.add_argument("--chromium")
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{server.server_port}/Flow-sync/#/"
        with sync_playwright() as playwright:
            with playwright.chromium.launch(executable_path=args.chromium) as browser:
                for width in (320, 1440):
                    verify(browser, base, width)
