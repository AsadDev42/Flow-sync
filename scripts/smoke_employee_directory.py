"""Verify browser-local payroll-only roster creation and permission boundaries."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from smoke_workflows import Handler


def exercise(browser, base, width):
    with browser.new_context(viewport={"width": width, "height": 780}, reduced_motion="reduce") as context:
        page = context.new_page()
        context.route("https://**/*", lambda route: route.abort())
        page.goto(base + "dashboard")
        if width < 1024:
            page.get_by_role("button", name="Open workspace navigation", exact=True).click()
        page.get_by_role("button", name="Switch workspace: FlowSync Workspace", exact=True).click()
        page.get_by_role("button", name="Add workspace", exact=True).click()
        workspace = page.get_by_role("dialog", name="Create Workspace", exact=True)
        workspace.get_by_role("textbox", name="Workspace Name").fill("Finance QA sample")
        workspace.get_by_role("button", name="Create Workspace", exact=True).click()
        expect(workspace).not_to_be_visible()
        page.goto(base + "settings?tab=team")

        add = page.get_by_role("button", name="Add employee", exact=True)
        expect(add).to_be_visible()
        expect(page.get_by_role("button", name="Invite Member", exact=True)).to_be_visible()
        add.press("Enter")
        dialog = page.get_by_role("dialog", name="Add employee", exact=True)
        expect(dialog).to_contain_text("does not give them a login or send an invitation")
        expect(dialog.get_by_role("textbox")).to_have_count(1)
        name = dialog.get_by_role("textbox", name="Employee name")
        save = dialog.get_by_role("button", name="Save employee")
        expect(name).to_be_focused()
        name.fill(" ")
        expect(save).to_be_disabled()
        name.fill("  Alice  Example  ")
        name.press("Enter")
        expect(dialog).not_to_be_visible()
        expect(page.get_by_role("status").filter(has_text="Alice Example was added without a login.")).to_be_visible()
        expect(page.get_by_text("No login", exact=True)).to_be_visible()
        expect(page.get_by_role("button", name="Manage Alice Example", exact=True)).to_have_count(0)

        add.click()
        name.fill("alice example")
        save.click()
        expect(dialog.get_by_role("alert")).to_contain_text("already uses this name")
        dialog.get_by_role("button", name="Cancel").click()

        page.get_by_role("link", name="Set up pay in Payroll").click()
        expect(page.get_by_role("tab", name="Pay Profiles")).to_be_visible()
        search = page.get_by_role("textbox", name="Find an employee")
        search.fill("Alice Example")
        page.get_by_role("button", name="Set up", exact=True).click()
        setup = page.get_by_role("dialog", name="Set up pay profile")
        expect(setup).to_contain_text("Alice Example")
        page.keyboard.press("Escape")
        page.reload()
        expect(search).to_be_visible()
        search.fill("Alice Example")
        expect(page.get_by_role("button", name="Set up", exact=True)).to_have_count(1)

        snapshot = page.evaluate("""() => {
            const store = JSON.parse(localStorage.getItem('flowsync_local_db_v1'));
            const employee = store.profiles.filter(p => p.name === 'Alice Example');
            const profile = employee[0];
            const roster = store.workspace_members.filter(m => m.user_id === profile.id);
            const workspace = store.workspaces.find(w => w.name === 'Finance QA sample');
            return { employee, roster, workspace: workspace.id, invites: store.workspace_invites.filter(i => i.workspace_id === workspace.id),
              payProfiles: store.pay_profiles.filter(p => p.user_id === profile.id) };
        }""")
        assert len(snapshot["employee"]) == len(snapshot["roster"]) == 1, snapshot
        assert not snapshot["employee"][0].get("email"), snapshot
        assert snapshot["roster"][0]["role"] == "Employee" and snapshot["roster"][0]["workspace_id"] == snapshot["workspace"], snapshot
        assert not snapshot["invites"] and not snapshot["payProfiles"], snapshot
        page.evaluate("""id => sessionStorage.setItem('flowsync.demo.role.' + id, 'Member')""", snapshot["workspace"])
        page.goto(base + "settings?tab=team")
        page.reload()
        expect(page.get_by_role("textbox", name="Find a team member")).to_be_visible()
        expect(add).to_have_count(0)
        expect(page.get_by_text("Alice Example", exact=True)).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        print(f"{width}px: Owner creates one no-login employee; duplicate rejected, reload/pay setup works, lower role cannot add", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", required=True)
    parser.add_argument("--chromium")
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{server.server_port}/Flow-sync/#/"
        with sync_playwright() as p, p.chromium.launch(executable_path=args.chromium) as browser:
            for width in (390, 1440):
                exercise(browser, base, width)
        server.shutdown()
