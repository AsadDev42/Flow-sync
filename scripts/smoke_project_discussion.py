"""Project discussion and exact mention route in the fictional browser demo."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from smoke_account_tools import open_account_tool
from smoke_workflows import Handler


def preview(page, base, width, role):
    page.goto(base + "dashboard")
    if width < 1024:
        page.get_by_role("button", name="Open workspace navigation").click()
    open_account_tool(page, "Workspace guide")
    page.get_by_label("Preview a demo role").select_option(role)
    if width >= 1024:
        page.keyboard.press("Escape")


def exercise(browser, base, width):
    with browser.new_context(viewport={"width": width, "height": 850}, reduced_motion="reduce") as context:
        page = context.new_page()
        target = base + "projects/proj_01"
        page.goto(target)
        expect(page.get_by_role("heading", name="FlowSync Web Platform", exact=True)).to_be_visible()
        page.get_by_role("tab", name="Members · 0").click()
        page.get_by_role("combobox", name="Add project member").select_option(label="Sarah Khan")
        page.get_by_role("button", name="Add member", exact=True).click()
        expect(page.get_by_role("tab", name="Members · 1")).to_be_visible()
        page.get_by_role("tab", name="Discussion", exact=True).click()
        expect(page.get_by_text("No project comments yet.", exact=True)).to_be_visible()
        editor = page.get_by_label("Write a project comment")
        post = page.get_by_role("button", name="Post comment")
        expect(post).to_be_disabled()
        page.get_by_role("button", name="Mention", exact=True).click()
        group = page.get_by_role("group", name="Project mention suggestions")
        expect(group.get_by_role("button", name="Sarah Khan")).to_be_visible()
        expect(group.get_by_role("button", name="Ali Raza")).to_have_count(0)
        editor.press("Enter")
        expect(editor).to_have_value("@Sarah Khan ")
        editor.press_sequentially("please check the launch. @Sarah Khan @Ali Raza")
        body = "@Sarah Khan please check the launch. @Sarah Khan @Ali Raza"
        expect(editor).to_have_value(body)
        page.evaluate("""() => {
            const persist = Storage.prototype.setItem;
            window.restoreDiscussionWrite = () => {Storage.prototype.setItem = persist;};
            Storage.prototype.setItem = function(key, value) {
                if (key === 'flowsync_local_db_v1') throw new DOMException('Demo storage full', 'QuotaExceededError');
                return persist.call(this, key, value);
            };
        }""")
        post.click()
        expect(page.get_by_role("alert")).to_contain_text("Your draft is still here")
        expect(editor).to_have_value(body)
        page.evaluate("() => window.restoreDiscussionWrite()")
        post.click()
        expect(page.get_by_role("article").get_by_text(body, exact=True)).to_be_visible()
        expect(editor).to_have_value("")
        page.reload()
        expect(page.get_by_role("article").get_by_text(body, exact=True)).to_be_visible()
        record = page.evaluate("""() => {
            const db = JSON.parse(localStorage.getItem('flowsync_local_db_v1'));
            const notes = db.notifications.filter(row => row.title === 'You were mentioned in a project');
            return {notes, comments: db.project_comments};
        }""")
        assert len(record["notes"]) == len(record["comments"]) == 1, record
        alert = record["notes"][0]
        assert alert["user_id"] == "usr_sarah_02", alert
        assert alert["workspace_id"] == "ws_flowsync_main", alert
        assert alert["content"] == "Open the project discussion to view this comment.", alert
        assert alert["link"] == "/projects/proj_01?tab=discussion&comment=" + record["comments"][0]["id"], alert
        page.goto(base + "notifications")
        expect(page.get_by_role("heading", name="Notifications", exact=True)).to_be_visible()
        expect(page.get_by_role("button", name="Open You were mentioned in a project")).to_have_count(0)
        # The demo has one fixed browser identity. Add a synthetic copy to its
        # inbox to exercise the click without implying multi-account delivery.
        page.evaluate("""note => {
            const key = 'flowsync_local_db_v1';
            const data = JSON.parse(localStorage.getItem(key));
            data.notifications.push({...note, id: 'discussion-smoke-inbox', user_id: 'usr_asad_01'});
            localStorage.setItem(key, JSON.stringify(data));
        }""", alert)
        page.reload()
        page.get_by_role("button", name="Open You were mentioned in a project").click()
        expect(page).to_have_url(base + alert["link"].lstrip("/"))
        expect(page.get_by_role("article").get_by_text(body, exact=True)).to_be_visible()
        expect(page.get_by_role("article")).to_be_focused()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.goto(base + "projects/proj_02?tab=discussion")
        expect(page.get_by_text("No project comments yet.", exact=True)).to_be_visible()
        expect(page.get_by_text(body, exact=True)).to_have_count(0)
        for role in ("Owner", "Admin", "Manager", "Team Lead", "Member", "Client"):
            preview(page, base, width, role)
            page.goto(target + "?tab=discussion")
            if role == "Client":
                expect(page.get_by_role("tab", name="Discussion", exact=True)).to_have_count(0)
                expect(page.get_by_text(body, exact=True)).to_have_count(0)
            else:
                expect(page.get_by_role("article").get_by_text(body, exact=True)).to_be_visible()
                expect(page.get_by_label("Write a project comment")).to_be_visible()
        print(f"{width}px: seven role previews, @ eligibility, atomic retry and exact reload/deep link PASS", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", required=True)
    parser.add_argument("--executable")
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        with sync_playwright() as p, p.chromium.launch(executable_path=args.executable) as browser:
            for width in (390, 1440):
                exercise(browser, f"http://127.0.0.1:{server.server_port}/Flow-sync/#/", width)
