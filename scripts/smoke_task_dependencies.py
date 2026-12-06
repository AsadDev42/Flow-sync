"""Exercise demo-only task dependencies on a local Pages build."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread
from playwright.sync_api import expect, sync_playwright
from smoke_workflows import Handler


def check(browser, base, width):
    page = browser.new_page(viewport={"width": width, "height": 820}, reduced_motion="reduce")
    page.set_default_timeout(10000)
    page.goto(base + "tasks")
    project = None
    for title in ("Dependency QA predecessor", "Dependency QA dependent"):
        page.get_by_role("button", name="New Task", exact=True).click()
        form = page.get_by_role("dialog", name="Create New Task")
        form.get_by_label("Task Title", exact=False).fill(title)
        select = form.locator("#task-project")
        if project is None:
            project = select.select_option(index=1)[0]
        else:
            select.select_option(project)
        form.get_by_role("button", name="Create Task", exact=True).click()
        expect(form).not_to_be_visible()
    a_title, b_title = "Dependency QA dependent", "Dependency QA predecessor"
    page.get_by_role("button", name=a_title, exact=True).click()
    task = page.get_by_role("dialog", name=a_title, exact=True)
    deps = task.get_by_role("region", name="Dependencies", exact=True)
    expect(deps.get_by_label("Project task").locator("option", has_text=a_title)).to_have_count(0)
    deps.get_by_label("Project task").select_option(label=b_title)
    deps.get_by_role("button", name="Add dependency").click()
    expect(deps.get_by_role("link", name=b_title, exact=True)).to_be_visible()
    expect(task.get_by_role("button", name="Start work", exact=True)).to_be_disabled()
    deps.get_by_label("Project task").select_option(label=b_title)
    deps.get_by_role("button", name="Add dependency").click()
    expect(deps.get_by_role("alert")).to_have_text("This dependency already exists.")
    page.reload()
    expect(task.get_by_role("button", name="Start work", exact=True)).to_be_disabled()
    deps.get_by_role("link", name=b_title, exact=True).click()
    pred = page.get_by_role("dialog", name=b_title, exact=True)
    pred_deps = pred.get_by_role("region", name="Dependencies", exact=True)
    expect(pred_deps.get_by_role("link", name=a_title, exact=True)).to_be_visible()
    pred_deps.get_by_label("Project task").select_option(label=a_title)
    pred_deps.get_by_role("button", name="Add dependency").click()
    expect(pred_deps.get_by_role("alert")).to_have_text("This dependency would create a loop.")
    pred.get_by_label("Status", exact=True).select_option("Done")
    expect(pred.get_by_role("button", name="Reopen task", exact=True)).to_be_visible()
    pred_deps.get_by_role("link", name=a_title, exact=True).click()
    expect(task.get_by_role("button", name="Start work", exact=True)).to_be_enabled()
    deps.get_by_role("button", name=f"Remove waiting link to {b_title}", exact=True).click()
    expect(deps.get_by_role("link", name=b_title, exact=True)).to_have_count(0)
    page.reload()
    expect(deps.get_by_role("link", name=b_title, exact=True)).to_have_count(0)
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.close()
    print(f"{width}px: prerequisites block work, two-way link, duplicate/cycle rejection, reload, completed prerequisite and removal PASS", flush=True)


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("--root", required=True)
    cli.add_argument("--chromium")
    cli.add_argument("--widths", type=int, nargs="+", default=[390, 1024])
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
