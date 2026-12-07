"""Verify real task planning edits, persisted fields, date ordering and Client preview."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread
from playwright.sync_api import expect, sync_playwright
from smoke_account_tools import open_account_tool
from smoke_workflows import Handler


def check(browser, base, width):
    page = browser.new_page(viewport={"width": width, "height": 850}, reduced_motion="reduce")
    page.set_default_timeout(10000)
    page.goto(base + "projects")
    page.get_by_role("button", name="New Project", exact=True).click()
    project = page.get_by_role("dialog", name="Create New Project")
    project.get_by_label("Project Name").fill("Planning QA project")
    project.get_by_placeholder("Find team members by name or email").fill("Asad Farooq")
    project.locator("#member-usr_asad_01").click()
    project.get_by_role("button", name="Create Project", exact=True).click()
    expect(project).to_be_hidden()
    page.goto(base + "tasks")
    page.get_by_role("button", name="New Task", exact=True).click()
    form = page.get_by_role("dialog", name="Create New Task")
    title = "Planning QA task"
    form.get_by_label("Task Title").fill(title)
    form.get_by_label("Project").select_option(label="Planning QA project")
    form.get_by_role("button", name="More details").click()
    form.get_by_label("Due Date").fill("2026-12-20")
    form.get_by_label("Assignee").select_option(value="usr_asad_01")
    form.get_by_role("button", name="Create Task", exact=True).click()
    expect(form).to_be_hidden()
    page.get_by_role("button", name=title, exact=True).click()
    task_url = page.url
    task = page.get_by_role("dialog", name=title, exact=True)
    planning = task.get_by_role("region", name="Task planning", exact=True)
    start = planning.get_by_label("Start date")
    estimate = planning.get_by_label("Time estimate (minutes)", exact=True)
    save = planning.get_by_role("button", name="Save planning")
    expect(start).to_have_value("")
    expect(estimate).to_have_value("")
    start.fill("2026-12-21")
    estimate.fill("90")
    save.click()
    expect(planning.get_by_role("alert")).to_have_text("Start date must be on or before the due date.")
    start.fill("2026-12-15")
    estimate.fill("1.5")
    save.click()
    expect(planning.get_by_role("alert")).to_have_text("Enter an estimate in whole minutes.")
    estimate.fill("90")
    save.click()
    expect(planning.get_by_role("status")).to_have_text("Planning saved.")
    due = task.get_by_role("textbox", name="Due Date").or_(task.locator("input[aria-label='Due Date']"))
    due.fill("2026-12-14")
    expect(due).to_have_value("2026-12-20")
    page.reload()
    expect(start).to_have_value("2026-12-15")
    expect(estimate).to_have_value("90")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.goto(base + "dashboard")
    if width < 1024:
        page.get_by_role("button", name="Open workspace navigation").click()
    open_account_tool(page, "Workspace guide")
    page.get_by_role("combobox", name="Preview a demo role").select_option("Client")
    page.goto(task_url)
    # LocalQueryBuilder does not implement nested select joins. Mirror the
    # project membership made in the UI into the joined shape Tasks expects
    # so this test can actually exercise the read-only field controls.
    assert page.evaluate("""(title) => {
      const key = "flowsync_local_db_v1";
      const rows = JSON.parse(localStorage.getItem(key));
      const task = rows.tasks.find(row => row.title === title);
      const project = rows.projects.find(row => row.id === task?.project_id);
      const members = rows.project_members.filter(row => row.project_id === project?.id);
      if (!members.some(row => row.user_id === "usr_asad_01")) return false;
      project.project_members = members;
      localStorage.setItem(key, JSON.stringify(rows));
      return true;
    }""", title)
    page.reload()
    expect(planning.get_by_text("1 h 30 min", exact=True)).to_be_visible()
    expect(save).to_have_count(0)
    expect(start).to_have_count(0)
    page.close()
    print(f"{width}px: date and estimate validation, reload persistence, layout and Client read-only PASS", flush=True)


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("--root", required=True)
    cli.add_argument("--chromium")
    cli.add_argument("--widths", type=int, nargs="+", default=[390, 1280])
    args = cli.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as p:
                with p.chromium.launch(executable_path=args.chromium) as browser:
                    for width in args.widths:
                        check(browser, f"http://127.0.0.1:{server.server_port}/Flow-sync/#/", width)
        finally:
            server.shutdown()
