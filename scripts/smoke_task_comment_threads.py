"""Run against a built browser-demo bundle with synthetic project data only."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from smoke_workflows import Handler


def exercise(browser, base, width, legacy_projection):
    with browser.new_context(viewport={"width": width, "height": 850}, reduced_motion="reduce") as context:
        page = context.new_page()
        page.set_default_timeout(6000)
        page.goto(base + "projects/proj_01")
        page.get_by_role("tab", name="Members · 0", exact=True).click()
        page.get_by_role("combobox", name="Add project member").select_option(label="Sarah Khan")
        page.get_by_role("button", name="Add member", exact=True).click()
        expect(page.get_by_role("tab", name="Members · 1", exact=True)).to_be_visible()
        page.goto(base + "tasks?project=proj_01")
        page.get_by_role("button", name="New Task", exact=True).click()
        create = page.get_by_role("dialog", name="Create New Task")
        create.get_by_label("Task Title").fill("Demo: Review reply threads")
        create.get_by_role("button", name="Create Task", exact=True).click()
        page.get_by_role("button", name="Demo: Review reply threads", exact=True).click()
        task = page.get_by_role("dialog", name="Demo: Review reply threads", exact=True)
        task_url = page.url

        def open_activity():
            if width < 768:
                task.get_by_role("button", name="Activity & comments", exact=True).click()
            return task

        open_activity()
        task.get_by_placeholder("Write a comment...").fill("Could someone check this fictional comment?")
        task.get_by_role("button", name="Post comment", exact=True).click()
        task.get_by_role("button", name="Reply", exact=True).click()
        thread = task.get_by_role("region", name="Comment thread", exact=True)
        expect(thread.get_by_role("button", name="Post reply", exact=True)).to_be_disabled()
        thread.get_by_role("button", name="Mention", exact=True).click()
        person_list = thread.get_by_role("list", name="Project members", exact=True)
        expect(person_list.get_by_role("button", name="Ali Raza")).to_have_count(0)
        person_list.get_by_role("button", name="Sarah Khan", exact=True).click()
        draft = thread.get_by_label("Write a reply", exact=True)
        expect(draft).to_have_value("@Sarah Khan ")
        body = "@Sarah Khan Please check. @Sarah Khan @Ali Raza"
        draft.fill(body)
        page.evaluate("""() => {
            const persist = Storage.prototype.setItem;
            window.restoreReplyWrite = () => {Storage.prototype.setItem = persist;};
            Storage.prototype.setItem = function(key, value) {
                if (key === 'flowsync_local_db_v1') throw new DOMException('Demo storage full', 'QuotaExceededError');
                return persist.call(this, key, value);
            };
        }""")
        post = thread.get_by_role("button", name="Post reply", exact=True)
        post.click()
        expect(draft).to_have_value(body)
        expect(thread.get_by_role("article")).to_have_count(0)
        page.evaluate("() => window.restoreReplyWrite()")
        post.click()
        expect(thread.get_by_role("article").get_by_text(body, exact=True)).to_be_visible()
        expect(draft).to_have_value("")
        page.goto(task_url)
        page.reload()
        open_activity()
        task.get_by_role("button", name="Reply", exact=True).click()
        expect(thread.get_by_role("article").get_by_text(body, exact=True)).to_be_visible()
        data = page.evaluate("""() => {
            const db = JSON.parse(localStorage.getItem('flowsync_local_db_v1'));
            return {notes: db.notifications.filter(row => row.title === 'You were mentioned in a task reply'),
                replies: db.task_comment_replies};
        }""")
        assert len(data["notes"]) == len(data["replies"]) == 1, data
        note = data["notes"][0]
        assert note["user_id"] == "usr_sarah_02", note
        assert note["content"] == "Open the task to view the discussion.", note
        assert note["link"] == "/tasks?project=proj_01&task=" + data["replies"][0]["task_id"], note
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        # Preview can still open a shared task; its discussion stays internal.
        page.evaluate("""legacyProjection => {
            const key = 'flowsync_local_db_v1';
            const db = JSON.parse(localStorage.getItem(key));
            const task = db.tasks.find(row => row.title === 'Demo: Review reply threads');
            db.project_members.push({id:'fixture-own-client-grant',workspace_id:task.workspace_id,
                project_id:task.project_id,user_id:'usr_asad_01',role:'member'});
            // Isolated legacy base only: its query adapter did not expand relational selects.
            if (legacyProjection) {
                const project = db.projects.find(row => row.id === task.project_id);
                project.project_members = [{user_id:'usr_asad_01'}];
            }
            localStorage.setItem(key,JSON.stringify(db));
            sessionStorage.setItem('flowsync.demo.role.' + task.workspace_id, 'Client');
        }""", legacy_projection)
        page.reload()
        open_activity()
        expect(task.get_by_text("Could someone check this fictional comment?", exact=True)).to_be_visible()
        expect(task.get_by_role("button", name="Reply", exact=True)).to_have_count(0)
        expect(task.get_by_text(body, exact=True)).to_have_count(0)
        print(f"{width}px: reply, mention eligibility, failed-write retry, reload and Client isolation PASS", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", required=True)
    parser.add_argument("--executable")
    parser.add_argument("--legacy-client-projection", action="store_true")
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        with sync_playwright() as p, p.chromium.launch(executable_path=args.executable) as browser:
            for width in (390, 1440):
                exercise(browser, f"http://127.0.0.1:{server.server_port}/Flow-sync/#/", width, args.legacy_client_projection)
