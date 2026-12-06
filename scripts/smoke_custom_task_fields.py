"""Verify reusable project definitions and distinct task values through FlowSync."""
from urllib.parse import urlencode

from playwright.sync_api import expect


def exercise(browser, base, width):
    with browser.new_context(viewport={"width": width, "height": 850}, reduced_motion="reduce") as context:
        page = context.new_page()
        page.goto(base + "projects")
        page.get_by_role("button", name="New Project", exact=True).click()
        project = page.get_by_role("dialog", name="Create New Project")
        project.get_by_label("Project Name").fill("Custom fields project")
        project.get_by_role("button", name="Create Project", exact=True).click()
        page.get_by_role("heading", name="Custom fields project", exact=True).click()
        page.get_by_role("link", name="Open project workspace", exact=True).click()
        expect(page.get_by_role("heading", name="Custom fields project", level=1)).to_be_visible()
        project_id = page.url.rsplit("/", 1)[1]
        create = base + "tasks?" + urlencode({"project": project_id, "new": 1, "from": "project"})

        def create_task(title):
            page.goto(create)
            form = page.get_by_role("dialog", name="Create New Task", exact=True)
            form.get_by_label("Task Title").fill(title)
            form.get_by_role("button", name="Create Task", exact=True).click()
            detail = page.get_by_role("dialog", name=title, exact=True)
            panel = detail.get_by_role("region", name="Custom task fields", exact=True)
            expect(panel).to_be_visible()
            return panel, page.url

        first, first_url = create_task("First field sample")
        first.get_by_role("button", name="Manage project fields", exact=True).click()
        first.get_by_label("Field name").fill("Review budget")
        first.get_by_label("Type", exact=True).select_option("number")
        first.get_by_role("button", name="Add field", exact=True).click()
        budget = first.get_by_label("Review budget", exact=True)
        budget.fill("0")
        first.get_by_role("button", name="Save Review budget", exact=True).click()
        expect(first.get_by_text("Review budget saved.", exact=True)).to_be_visible()

        second, _ = create_task("Second field sample")
        other_value = second.get_by_label("Review budget", exact=True)
        expect(other_value).to_have_value("")
        other_value.fill("15.5")
        second.get_by_role("button", name="Save Review budget", exact=True).click()
        expect(second.get_by_text("Review budget saved.", exact=True)).to_be_visible()
        page.goto(first_url)
        expect(budget).to_have_value("0")
        page.reload()
        expect(budget).to_have_value("0")

        page.goto(base + "kanban?" + urlencode({"project": project_id}))
        page.get_by_test_id("kanban-card").filter(has_text="First field sample").get_by_text("First field sample", exact=True).click()
        expect(budget).to_have_value("0")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        print(f"{width}px: reusable project definition, distinct numeric values, zero/reload and Tasks→Board PASS", flush=True)
