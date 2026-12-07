"""Verify a project's detailed creation uses the canonical Tasks flow."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import expect, sync_playwright
from smoke_account_tools import open_account_tool
from smoke_workflows import Handler


def exercise(browser, base, width):
    with browser.new_context(viewport={"width": width, "height": 850}, reduced_motion="reduce") as context:
        page = context.new_page()
        page.goto(base + "projects")
        page.get_by_role("button", name="New Project", exact=True).click()
        project = page.get_by_role("dialog", name="Create New Project")
        project.get_by_label("Project Name").fill("Sprint workspace")
        project.get_by_role("button", name="Create Project", exact=True).click()
        page.get_by_role("heading", name="Sprint workspace", exact=True).click()
        page.get_by_role("link", name="Open project workspace", exact=True).click()
        expect(page.get_by_role("heading", name="Sprint workspace", level=1)).to_be_visible()
        path = page.url.rsplit("#/", 1)[1]
        project_id = path.rsplit("/", 1)[1]
        page.get_by_role("link", name="Create first or next task", exact=True).click()
        task_form = page.get_by_role("dialog", name="Create New Task", exact=True)
        expect(task_form.locator("#task-project")).to_have_value(project_id)
        expect(task_form.locator("#task-project")).to_be_disabled()
        task_form.get_by_role("button", name="Cancel", exact=True).click()
        expect(page).to_have_url(base + path + "?tab=tasks")
        expect(page.get_by_role("heading", name="Project tasks", exact=True)).to_be_visible()
        page.get_by_role("link", name="New task", exact=True).click()
        expect(task_form.locator("#task-project")).to_have_value(project_id)
        task_form.get_by_label("Task Title").fill("Launch accessibility checklist")
        task_form.get_by_role("button", name="More details", exact=True).click()
        task_form.get_by_label("Task Description", exact=True).fill("Review the handoff on mobile before sending.")
        task_form.get_by_label("Priority", exact=True).select_option("High")
        task_form.get_by_label("Due Date", exact=True).fill("2030-05-15")
        task_form.get_by_label("Tags", exact=False).fill("launch, quality")
        task_form.get_by_role("button", name="Create Task", exact=True).click()
        detail = page.get_by_role("dialog", name="Launch accessibility checklist", exact=True)
        expect(detail).to_be_visible()
        expect(detail.locator("textarea").first).to_have_value("Review the handoff on mobile before sending.")
        query = parse_qs(urlparse(page.url).fragment.split("?", 1)[1])
        assert query["project"] == [project_id] and len(query["task"]) == 1 and "new" not in query, query
        task_id = query["task"][0]
        expect(detail.locator("select").filter(has=page.locator('option[value="Urgent"]'))).to_have_value("High")
        expect(detail.locator('input[type="date"]').first).to_have_value("2030-05-15")
        page.reload()
        expect(detail).to_be_visible()
        expect(detail.locator("textarea").first).to_have_value("Review the handoff on mobile before sending.")
        row = page.evaluate("""id => JSON.parse(localStorage.getItem('flowsync_local_db_v1')).tasks.find(task => task.id === id)""", task_id)
        assert row["tags"] == ["launch", "quality"] and row["project_id"] == project_id and row["priority"] == "High", row
        detail.get_by_role("button", name="Close", exact=True).click()
        page.get_by_role("link", name="Back to project", exact=True).click()
        expect(page).to_have_url(base + path + "?tab=tasks")

        page.evaluate("""projectId => {
            const key = 'flowsync_local_db_v1';
            const state = JSON.parse(localStorage.getItem(key));
            const template = state.tasks.find(t => t.project_id === projectId);
            for (let i = 0; i < 44; i++) state.tasks.push({
                ...template, id: 'fixture-project-task-' + i, title: 'Fictional item ' + i, position: i + 10,
                status: i === 40 ? 'In Review' : i === 41 ? 'Complete' : 'To Do',
                due_date: i === 40 || i === 41 ? '2000-01-01' : '2099-01-01',
                assignee_id: i === 42 ? template.assignee_id : null,
            });
            const other = state.projects.find(row => row.id !== projectId);
            if (other) state.tasks.push({...template, id: 'project-other-item', project_id: other.id, title: 'Other project item', status: 'In Review'});
            localStorage.setItem(key, JSON.stringify(state));
        }""", project_id)
        page.reload()
        expect(page.get_by_text("Showing 30 of 45 tasks", exact=True)).to_be_visible()
        page.get_by_role("button", name="Show more project tasks", exact=True).click()
        expect(page.get_by_text("Showing 45 of 45 tasks", exact=True)).to_be_visible()
        search = page.get_by_role("textbox", name="Search project tasks", exact=True)
        search.fill("Fictional item 43")
        expect(page.get_by_text("Showing 1 of 1 matching tasks", exact=True)).to_be_visible()
        expect(page.get_by_role("link", name="Fictional item 43", exact=False)).to_be_visible()
        search.fill("nonexistent sample")
        expect(page.get_by_role("heading", name="No matching tasks", exact=True)).to_be_visible()
        page.get_by_role("button", name="Clear filters", exact=True).click()
        search.fill("Fictional item")
        focus = page.get_by_role("combobox", name="Focus project tasks", exact=True)
        focus.select_option("mine")
        expect(search).to_have_value("Fictional item")
        expect(page.get_by_text("Showing 1 of 1 matching tasks", exact=True)).to_be_visible()
        expect(page.get_by_role("link", name="Fictional item 42", exact=False)).to_be_visible()
        focus.select_option("review")
        expect(page.get_by_role("link", name="Fictional item 40", exact=False)).to_be_visible()
        expect(page.get_by_role("link", name="Other project item", exact=False)).to_have_count(0)
        page.reload()
        expect(focus).to_have_value("review")
        expect(page.get_by_text("Showing 1 of 1 matching tasks", exact=True)).to_be_visible()
        focus.select_option("overdue")
        expect(page.get_by_role("link", name="Fictional item 41", exact=False)).to_have_count(0)
        page.get_by_role("tab", name="Overview", exact=True).click()
        overdue = page.get_by_role("link", name="1 overdue task", exact=True)
        expect(overdue).to_be_visible()
        overdue.click()
        expect(focus).to_have_value("overdue")
        filtered_path = page.url
        link = page.get_by_role("link", name="Fictional item 40", exact=False)
        link.focus()
        link.press("Enter")
        expect(page.get_by_role("dialog", name="Fictional item 40", exact=True)).to_be_visible()
        exact = parse_qs(urlparse(page.url).fragment.split("?", 1)[1])
        assert exact["task"] == ["fixture-project-task-40"] and exact["project"] == [project_id] and exact["projectFocus"] == ["overdue"], exact
        page.reload()
        expect(page.get_by_role("dialog", name="Fictional item 40", exact=True)).to_be_visible()
        page.get_by_role("dialog", name="Fictional item 40", exact=True).get_by_role("button", name="Close", exact=True).click()
        page.get_by_role("link", name="Back to project", exact=True).click()
        expect(page).to_have_url(filtered_path)
        expect(focus).to_have_value("overdue")
        page.get_by_role("link", name="New task", exact=True).click()
        expect(task_form.locator("#task-project")).to_have_value(project_id)
        task_form.get_by_role("button", name="Cancel", exact=True).click()
        expect(page).to_have_url(filtered_path)
        expect(focus).to_have_value("overdue")
        page.goto(base + path + "?tab=tasks&focus=unknown")
        expect(focus).to_have_value("all")
        expect(page.get_by_text("Showing 30 of 45 tasks", exact=True)).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")

        page.goto(base + "tasks?project=unknown-sample-project&new=1&from=project")
        expect(page.get_by_text("This project is unavailable for creating tasks.", exact=False)).to_be_visible()
        expect(task_form).to_have_count(0)
        expect(page.get_by_role("link", name="Back to projects", exact=True)).to_have_attribute("href", "#/projects")
        page.evaluate("""projectId => {
            const key = 'flowsync_local_db_v1';
            const state = JSON.parse(localStorage.getItem(key));
            state.projects.find(p => p.id === projectId).is_archived = true;
            localStorage.setItem(key, JSON.stringify(state));
        }""", project_id)
        page.goto(base + "tasks?project=" + project_id + "&new=1&from=project")
        page.reload()
        expect(page.get_by_text("This project is unavailable for creating tasks.", exact=False)).to_be_visible()
        expect(task_form).to_have_count(0)
        if width == 390:
            page.evaluate("""projectId => {
                const key = 'flowsync_local_db_v1';
                const state = JSON.parse(localStorage.getItem(key));
                state.projects.find(p => p.id === projectId).is_archived = false;
                localStorage.setItem(key, JSON.stringify(state));
            }""", project_id)
            page.goto(base + "dashboard")
            page.reload()
            page.get_by_role("button", name="Open workspace navigation").click()
            open_account_tool(page, "Workspace guide")
            page.get_by_label("Preview a demo role").select_option("Client")
            expect(page.get_by_role("dialog", name="Workspace navigation", exact=True)).to_be_hidden()
            before = page.evaluate("JSON.parse(localStorage.getItem('flowsync_local_db_v1')).tasks.length")
            page.goto(base + "tasks?project=" + project_id + "&new=1&from=project")
            expect(page.get_by_text("This project is unavailable for creating tasks.", exact=False)).to_be_visible()
            expect(task_form).to_have_count(0)
            assert page.evaluate("JSON.parse(localStorage.getItem('flowsync_local_db_v1')).tasks.length") == before
        print(f"{width}px project → detailed task → reload/return; search/limit/focus; exact row and blocked creation scopes PASS", flush=True)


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
                exercise(browser, base, width)
