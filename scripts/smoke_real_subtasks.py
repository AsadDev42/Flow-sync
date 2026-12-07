"""Browser-local independently assigned subtasks on a production Pages build."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread
from urllib.parse import parse_qs, urlparse
from playwright.sync_api import expect, sync_playwright
from smoke_workflows import Handler

def check(page, base, width):
    page.goto(base + "projects")
    page.get_by_role("button", name="New Project", exact=True).click()
    form = page.get_by_role("dialog", name="Create New Project")
    form.get_by_label("Project Name").fill("Demo subtask project")
    form.get_by_label("Assign Team Members", exact=True).fill("Sarah")
    form.get_by_role("checkbox", name="Sarah", exact=False).check()
    form.get_by_role("textbox", name="Starter task titles").fill("Prepare demo handoff")
    form.get_by_role("button", name="Create Project", exact=True).click()
    page.get_by_role("heading", name="Demo subtask project", exact=True).click()
    page.get_by_role("tab", name="Tasks", exact=True).click()
    page.get_by_role("link", name="Open in Tasks", exact=True).click()
    page.get_by_role("button", name="Prepare demo handoff", exact=True).click()
    parent_url = page.url
    subtasks = page.get_by_role("region", name="Subtasks", exact=True)
    expect(subtasks.get_by_text("No subtasks yet.", exact=False)).to_be_visible()
    subtasks.get_by_role("button", name="Add subtask", exact=True).click()
    assignee = subtasks.get_by_label("Subtask assignee")
    expect(assignee.locator("option")).to_have_count(3)
    assert "Ali" not in assignee.inner_text()
    subtasks.get_by_label("Subtask name").fill("QA mobile handoff")
    target_user = assignee.locator("option").filter(has_text="Sarah").get_attribute("value")
    assignee.select_option(target_user)
    subtasks.get_by_role("button", name="Create subtask").click()
    link = subtasks.get_by_role("link", name="QA mobile handoff", exact=False)
    expect(link).to_contain_text("To Do")
    expect(link).to_contain_text("Sarah")
    steps = page.get_by_role("region", name="Steps", exact=True)
    expect(steps.get_by_text("No steps yet.", exact=True)).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    link.click()
    back = page.get_by_role("link", name="Back to parent task: Prepare demo handoff")
    expect(back).to_be_visible()
    expect(page.get_by_role("button", name="Add subtask", exact=True)).to_have_count(0)
    expect(page.get_by_label("Assignee", exact=True)).to_have_value(target_user)
    expect(page.get_by_label("Assignee", exact=True).locator("option")).to_have_count(3)
    page.get_by_label("Status", exact=True).select_option("Done")
    expect(page.get_by_label("Status", exact=True)).to_have_value("Done")
    back.click()
    expect(subtasks.get_by_text("1 of 1 done")).to_be_visible()
    expect(page.get_by_label("Status", exact=True)).to_have_value("To Do")
    page.reload()
    expect(link).to_contain_text("Done")
    expect(link).to_contain_text("Sarah")
    project_id = parse_qs(urlparse(parent_url).fragment.split("?", 1)[1])["project"][0]
    page.goto(base + "kanban?project=" + project_id)
    page.get_by_role("heading", name="Prepare demo handoff", exact=True).click()
    expect(link).to_be_visible()
    link.click()
    expect(back).to_be_visible()
    if width == 1440:
        page.evaluate("""parentUrl => {
            const parentId = new URLSearchParams(parentUrl.split('?')[1]).get("task");
            const key = "flowsync_local_db_v1";
            const db = JSON.parse(localStorage.getItem(key));
            const parent = db.tasks.find(task => task.id === parentId);
            db.tasks.push({...parent, id: "bad-project-child", project_id: "proj_01", parent_task_id: parent.id, title: "Wrong project"});
            db.tasks.push({...parent, id: "bad-workspace-child", workspace_id: "other_workspace", parent_task_id: parent.id, title: "Other workspace"});
            sessionStorage.setItem("flowsync.demo.role." + parent.workspace_id, "Client");
            parent.project_members = [];
            localStorage.setItem(key, JSON.stringify(db));
        }""", parent_url)
        # Preview must not expose the child workflow even for a persisted parent link.
        page.goto(parent_url)
        page.reload()
        expect(page.get_by_role("button", name="Add subtask", exact=True)).to_have_count(0)
        page.evaluate("sessionStorage.removeItem('flowsync.demo.role.ws_flowsync_main')")
        page.reload()
        expect(subtasks.get_by_text("1 of 1 done")).to_be_visible()
        expect(subtasks.get_by_text("Other workspace")).to_have_count(0)
        expect(subtasks.get_by_text("Wrong project")).to_have_count(0)
    print(f"{width}px: exact member shortlist, true child creation, independent status, canonical back, Steps unaffected, reload and Board PASS", flush=True)

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", required=True)
    parser.add_argument("--chromium", required=True)
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{server.server_port}/Flow-sync/#/"
        with sync_playwright() as play, play.chromium.launch(executable_path=args.chromium) as browser:
            for width in (390, 1440):
                with browser.new_context(viewport={"width": width, "height": 850}, reduced_motion="reduce") as context:
                    check(context.new_page(), base, width)
        server.shutdown()
