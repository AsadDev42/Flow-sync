"""Check separate native task opening and drag actions using fictional Board data."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from smoke_workflows import Handler


def check(browser, base, width, baseline=False):
    with browser.new_context(
        viewport={"width": width, "height": 850},
        reduced_motion="reduce",
        has_touch=width < 1024,
    ) as context:
        page = context.new_page()
        page.set_default_timeout(12000)
        page.goto(base + "dashboard")
        expect(page.get_by_role("heading", name="Start here")).to_be_visible()
        if width < 1024:
            page.get_by_role("button", name="Open workspace navigation").click()
        page.get_by_role("button", name="Scale demo", exact=True).click()
        demo = page.get_by_role("dialog", name="Explore a scale demo")
        demo.get_by_text("300 people", exact=False).click()
        demo.get_by_role("button", name="Open sample workspace", exact=True).click()
        expect(page.get_by_role("heading", name="Atlas Launch", exact=True)).to_be_visible()
        page.goto(base + "kanban?project=sd300_p0")
        task = "Atlas: Verify mobile handoff"
        heading = page.get_by_role("heading", name=task, exact=True)
        expect(heading).to_be_visible()
        card = page.get_by_test_id("kanban-card").filter(has=heading)
        task_button = card.get_by_role("button", name=task, exact=True)
        sheet = page.get_by_role("dialog", name=task, exact=True)
        if baseline:
            expect(task_button).to_have_count(0)
            assert card.evaluate("(el) => getComputedStyle(el).touchAction") == "none"
            card.press("Enter")
            expect(card.and_(page.locator("[aria-roledescription=sortable]"))).to_have_attribute("aria-pressed", "true")
            expect(sheet).to_have_count(0)
            page.keyboard.press("Escape")
            print(f"{width}px baseline: Enter starts drag instead of opening, card prevents native touch pan.")
            return

        handle = card.get_by_role("button", name=f"Drag task: {task}", exact=True)
        expect(task_button).to_be_visible()
        expect(handle).to_be_visible()
        assert card.evaluate("(el) => getComputedStyle(el).touchAction") != "none"
        assert handle.evaluate("(el) => getComputedStyle(el).touchAction") == "none"
        task_button.press("Enter")
        expect(sheet.get_by_role("textbox", name="Task title")).to_have_value(task)
        sheet.get_by_role("button", name="Close", exact=True).click()
        expect(sheet).to_be_hidden()
        if width < 1024:
            task_button.tap()
        else:
            # Click a noninteractive portion of the same card, not the title.
            card.click(position={"x": 18, "y": 18})
        expect(sheet.get_by_role("textbox", name="Task title")).to_have_value(task)
        sheet.get_by_role("button", name="Close", exact=True).click()
        expect(sheet).to_be_hidden()
        actions = card.get_by_role("button", name=f"Actions for {task}", exact=True)
        actions.click()
        expect(page.get_by_role("menuitem", name="Open task", exact=True)).to_be_visible()
        page.get_by_role("menuitem", name="Open task", exact=True).click()
        expect(sheet).to_be_visible()
        sheet.get_by_role("button", name="Close", exact=True).click()
        expect(sheet).to_be_hidden()
        handle.press("Space")
        expect(handle).to_have_attribute("aria-pressed", "true")
        expect(sheet).to_be_hidden()
        page.keyboard.press("Escape")
        expect(page.get_by_text("Dragging was cancelled", exact=False)).to_be_attached()
        expect(card).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        print(f"{width}px Owner: native keyboard open, card click/tap, menu open, separate drag/cancel and touch rules passed.")
        if width >= 1024:
            source = page.get_by_role("heading", name="To Do", exact=True).locator("xpath=../../..")
            target = page.get_by_role("heading", name="In Progress", exact=True).locator("xpath=../../..")
            expect(source.get_by_role("button", name=task, exact=True)).to_be_visible()
            def drag_to_destination():
                # Wait for the cancel animation/transform before grabbing the same handle again.
                origin_wrapper = card.locator("xpath=..")
                expect(origin_wrapper).to_have_css("transform", "none")
                handle.scroll_into_view_if_needed()
                start = handle.bounding_box()
                destination = target.get_by_role("button", name="Atlas: Audit keyboard navigation", exact=True).bounding_box()
                assert start and destination
                page.mouse.move(start["x"] + start["width"] / 2, start["y"] + start["height"] / 2)
                page.mouse.down()
                page.mouse.move(destination["x"] + destination["width"] / 2, destination["y"] + destination["height"] / 2, steps=18)
                expect(target.get_by_role("button", name=task, exact=True)).to_be_attached()
            drag_to_destination()
            page.keyboard.press("Escape")
            page.mouse.up()
            expect(source.get_by_role("button", name=task, exact=True)).to_be_visible()
            saved_dependencies = page.evaluate("""() => {
                const db = JSON.parse(localStorage.getItem('flowsync_local_db_v1'));
                const project = db.projects.find(row => row.id === 'sd300_p0');
                const key = 'flowsync:task-dependencies:v1:' + JSON.stringify([project.workspace_id, project.id]);
                localStorage.setItem(key, JSON.stringify([{taskId:'sd300_t0', waitsForId:'sd300_t1'}]));
                return key;
            }""")
            drag_to_destination()
            page.mouse.up()
            expect(page.get_by_text("Finish open dependencies before moving this task forward.", exact=True)).to_be_visible()
            expect(source.get_by_role("button", name=task, exact=True)).to_be_visible()
            page.evaluate("key => localStorage.removeItem(key)", saved_dependencies)
            drag_to_destination()
            page.mouse.up()
            expect(target.get_by_role("button", name=task, exact=True)).to_be_visible()
            page.reload()
            expect(target.get_by_role("button", name=task, exact=True)).to_be_visible()
            print(f"{width}px Owner: real pointer cross-column cancel restores and drop persists across reload.")

        # Give the fictional demo persona access to exactly this project as a Client.
        page.evaluate("""() => {
            const key = 'flowsync_local_db_v1';
            const db = JSON.parse(localStorage.getItem(key));
            const row = db.projects.find(item => item.id === 'sd300_p0');
            const member = {id: 'client-board-card-fixture', project_id: row.id, user_id: 'usr_asad_01', workspace_id: row.workspace_id};
            db.project_members.push(member);
            row.project_members = [...(row.project_members || []), member];
            localStorage.setItem(key, JSON.stringify(db));
        }""")
        page.goto(base + "dashboard")
        expect(page.get_by_role("heading", name="Start here")).to_be_visible()
        if width < 1024:
            page.get_by_role("button", name="Open workspace navigation").click()
        page.get_by_role("button", name="Workspace guide", exact=True).click()
        role = page.get_by_label("Preview a demo role")
        expect(role).to_be_visible()
        role.select_option("Client")
        if width < 1024:
            expect(page.get_by_role("dialog", name="Workspace navigation")).to_be_hidden()
            page.get_by_role("button", name="Open workspace navigation").click()
            scope = page.get_by_role("dialog", name="Workspace navigation")
        else:
            page.keyboard.press("Escape")
            scope = page.locator("#desktop-workspace-sidebar")
        expect(scope.get_by_text("Sample role: Client", exact=True)).to_be_visible()
        if width < 1024:
            scope.get_by_role("button", name="Close", exact=True).click()
            expect(scope).to_be_hidden()
        page.goto(base + "kanban?project=sd300_p0")
        expect(task_button).to_be_visible()
        expect(handle).to_have_count(0)
        expect(actions).to_have_count(0)
        expect(page.get_by_role("button", name="Add Column", exact=True)).to_have_count(0)
        expect(page.get_by_role("button", name="Add Card", exact=True)).to_have_count(0)
        expect(page.get_by_role("button", name="Actions for To Do", exact=True)).to_have_count(0)
        page.get_by_role("button", name="List", exact=True).click()
        expect(page.get_by_role("button", name="New task", exact=True)).to_have_count(0)
        page.get_by_role("button", name="Board", exact=True).click()
        task_button.press("Enter")
        expect(sheet.get_by_role("textbox", name="Task title")).to_have_value(task)
        print(f"{width}px Client: assigned project card opens; card drag and mutation menu are absent.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", required=True)
    parser.add_argument("--chromium")
    parser.add_argument("--baseline", action="store_true")
    args = parser.parse_args()
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root))
    Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as p, p.chromium.launch(executable_path=args.chromium) as browser:
            for width in (390, 1440):
                check(browser, f"http://127.0.0.1:{server.server_port}/Flow-sync/#/", width, args.baseline)
    finally:
        server.shutdown()
