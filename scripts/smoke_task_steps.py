"""Exercise Task Steps in Tasks and the Board against fictional browser data."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import expect, sync_playwright
from smoke_account_tools import open_account_tool
from smoke_workflows import Handler


def check(page, base, width):
    page.goto(base + "projects")
    page.get_by_role("button", name="New Project", exact=True).click()
    create = page.get_by_role("dialog", name="Create New Project")
    create.get_by_label("Project Name").fill("Task Steps sample")
    create.get_by_role("button", name="Create Project", exact=True).click()
    page.get_by_role("heading", name="Task Steps sample", exact=True).click()
    page.get_by_role("tab", name="Tasks", exact=True).click()
    page.get_by_role("link", name="Open in Tasks", exact=True).click()
    project_id = parse_qs(urlparse(page.url).fragment.split("?", 1)[1])["project"][0]
    expect(page.get_by_role("combobox", name="Filter by project")).to_have_value(project_id)
    page.get_by_role("button", name="New Task", exact=True).click()
    form = page.get_by_role("dialog", name="Create New Task")
    title = "Check the shared handoff"
    form.get_by_label("Task Title").fill(title)
    form.get_by_role("button", name="Create Task", exact=True).click()
    page.get_by_role("button", name=title, exact=True).click()

    steps = page.get_by_role("region", name="Steps", exact=True)
    expect(steps.get_by_text("No steps yet.", exact=True)).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    task_id = parse_qs(urlparse(page.url).fragment.split("?", 1)[1])["task"][0]
    # Seed the original stored shapes, not their new normalized equivalents.
    page.evaluate("""task => {
        const key = 'flowsync_local_db_v1';
        const db = JSON.parse(localStorage.getItem(key));
        const workspace = db.tasks.find((row) => row.id === task).workspace_id;
        db.subtasks.push(
            {id: 'legacy-ui', task_id: task, workspace_id: workspace, title:'Original step', completed:true, created_at:'2026-01-01'},
            {id: 'legacy-mcp', task_id: task, workspace_id: workspace, title:'MCP step', is_completed:true, is_done:true, position:4}
        );
        localStorage.setItem(key, JSON.stringify(db));
    }""", task_id)
    page.reload()
    expect(steps.get_by_text("2 of 2 complete", exact=True)).to_be_visible()
    expect(steps.get_by_role("checkbox", name="Original step", exact=True)).to_be_checked()
    expect(steps.get_by_role("checkbox", name="MCP step", exact=True)).to_be_checked()

    draft = steps.get_by_role("textbox", name="New step", exact=True)
    draft.fill("Draft outline")
    draft.press("Enter")
    expect(steps.get_by_text("2 of 3 complete", exact=True)).to_be_visible()
    expect(draft).to_be_focused()
    draft.fill("Confirm dates")
    steps.get_by_role("button", name="Add step", exact=True).click()
    expect(steps.get_by_text("2 of 4 complete", exact=True)).to_be_visible()

    def action(step, item):
        steps.get_by_role("button", name=f"Actions for step {step}", exact=True).click()
        page.get_by_role("menuitem", name=item, exact=True).click()

    action("Draft outline", "Rename")
    name = steps.get_by_role("textbox", name="Step name", exact=True)
    expect(name).to_be_focused()
    name.fill("Review outline")
    steps.get_by_role("button", name="Save step", exact=True).click()
    expect(steps.get_by_role("checkbox", name="Review outline", exact=True)).to_be_visible()
    action("Review outline", "Move up")
    ordered = steps.get_by_role("listitem")
    expect(ordered).to_have_text(["Original step", "Review outline", "MCP step", "Confirm dates"])
    steps.get_by_role("checkbox", name="MCP step", exact=True).uncheck()
    expect(steps.get_by_text("1 of 4 complete", exact=True)).to_be_visible()
    aliases = page.evaluate("""() => {
        const row = JSON.parse(localStorage.getItem('flowsync_local_db_v1')).subtasks.find(x => x.id === 'legacy-mcp');
        return [row.completed, row.is_completed, row.is_done];
    }""")
    assert aliases == [False, False, False]
    action("Confirm dates", "Delete step")
    dialog = page.get_by_role("alertdialog", name="Delete this step?", exact=True)
    dialog.get_by_role("button", name="Cancel", exact=True).click()
    expect(steps.get_by_role("checkbox", name="Confirm dates", exact=True)).to_be_visible()
    action("Confirm dates", "Delete step")
    dialog.get_by_role("button", name="Delete step", exact=True).click()
    expect(steps.get_by_text("1 of 3 complete", exact=True)).to_be_visible()

    page.goto(base + "kanban?project=" + project_id)
    page.get_by_role("heading", name=title, exact=True).click()
    expect(ordered).to_have_text(["Original step", "Review outline", "MCP step"])
    expect(steps.get_by_text("1 of 3 complete", exact=True)).to_be_visible()
    steps.get_by_role("checkbox", name="Review outline", exact=True).check()
    expect(steps.get_by_text("2 of 3 complete", exact=True)).to_be_visible()
    page.reload()
    page.get_by_role("heading", name=title, exact=True).click()
    expect(steps.get_by_role("checkbox", name="Review outline", exact=True)).to_be_checked()
    expect(steps.get_by_text("2 of 3 complete", exact=True)).to_be_visible()
    if width == 1440:
        # Give this fictional Client access to the project, then verify that
        # Steps are readable but expose no edit actions.
        page.evaluate("""project => {
            const key = 'flowsync_local_db_v1';
            const db = JSON.parse(localStorage.getItem(key));
            const row = db.projects.find(item => item.id === project);
            const member = {id: 'client-step-fixture', project_id: project, user_id: 'usr_asad_01', workspace_id: row.workspace_id};
            db.project_members.push(member);
            row.project_members = [...(row.project_members || []), member];
            localStorage.setItem(key, JSON.stringify(db));
        }""", project_id)
        page.goto(base + "dashboard")
        open_account_tool(page, "Workspace guide")
        role = page.get_by_label("Preview a demo role")
        role.select_option("Client")
        role.locator("xpath=ancestor::*[@role='dialog']").get_by_role("button", name="Close", exact=True).click()
        page.goto(base + "kanban?project=" + project_id)
        page.get_by_role("heading", name=title, exact=True).click()
        expect(steps.get_by_text("2 of 3 complete", exact=True)).to_be_visible()
        expect(steps.get_by_role("checkbox", name="Review outline", exact=True)).to_be_disabled()
        expect(steps.get_by_role("button", name="Add step", exact=True)).to_have_count(0)
        expect(steps.get_by_role("button", name="Actions for step Review outline", exact=True)).to_have_count(0)
    print(f"{width}px: legacy rows, add, rename, reorder, toggle, cancel/delete, Board and reload PASS", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", required=True)
    parser.add_argument("--chromium")
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{server.server_port}/Flow-sync/#/"
        with sync_playwright() as play, play.chromium.launch(executable_path=args.chromium) as browser:
            for width in (320, 390, 1440):
                with browser.new_context(viewport={"width": width, "height": 850}, reduced_motion="reduce") as ctx:
                    check(ctx.new_page(), base, width)
        server.shutdown()


if __name__ == "__main__":
    main()
