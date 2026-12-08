"""Production-asset test of grounded, explicitly confirmed demo assistant actions."""
import argparse
from datetime import datetime, timezone
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright

from smoke_workflows import Handler


def exercise(browser, base, width):
    with browser.new_context(viewport={"width": width, "height": 850},
                             timezone_id="Asia/Karachi", reduced_motion="reduce") as context:
        page = context.new_page()
        page.clock.install(time=datetime(2026, 1, 7, 5, tzinfo=timezone.utc))
        page.set_default_timeout(12000)
        page.goto(base + "ai")
        composer = page.get_by_role("textbox", name="Message FlowSync AI Assistant", exact=True)
        expect(composer).to_be_enabled()
        page.evaluate("""() => {
          const key = 'flowsync_local_db_v1';
          const db = JSON.parse(localStorage.getItem(key));
          db.calendar_events = [{
            id:'fixture-midnight', title:'Midnight Workshop', workspace_id:'ws_flowsync_main', created_by:'usr_asad_01',
            start_time:'2026-01-06T19:15:00Z', end_time:'2026-01-06T19:45:00Z'
          }];
          localStorage.setItem(key, JSON.stringify(db));
        }""")
        def ask(message):
            composer.fill(message)
            page.get_by_role("button", name="Send to AI Assistant", exact=True).click()

        chat = page.get_by_role("log", name="Chat messages")
        ask("What meetings do I have today?")
        expect(chat.get_by_text("Midnight Workshop", exact=False)).to_be_visible()
        ask("How many hours are in Sarah's payroll?")
        expect(chat.get_by_text("does not access payroll records", exact=False)).to_be_visible()

        def records(title):
            return page.evaluate("""title => JSON.parse(localStorage.getItem('flowsync_local_db_v1'))
              .tasks.filter(task => task.title === title).map(task => task.project_id)""", title)

        def choose(scope):
            picker = scope.get_by_role("combobox", name="Destination project", exact=True)
            second = picker.locator("option").nth(2)
            expect(second).to_be_attached()
            dest = second.get_attribute("value")
            picker.select_option(dest)
            return dest

        test_title = "Send the PDF to Acme"
        ask("Create a task: " + test_title)
        confirm = page.get_by_role("alertdialog", name="Confirm assistant action")
        expect(confirm.get_by_role("button", name="Create task", exact=True)).to_be_disabled()
        dest = choose(confirm)
        assert records(test_title) == []
        confirm.get_by_role("button", name="Create task", exact=True).evaluate("b => { b.click(); b.click(); }")
        expect(confirm).to_be_hidden()
        assert records(test_title) == [dest]

        page.get_by_role("button", name="Ask AI", exact=True).click()
        overlay = page.get_by_role("dialog", name="Flow-sync AI")
        overlay.get_by_role("textbox", name="Message FlowSync AI overlay").fill("Create a task: New PDF from overlay")
        overlay.get_by_role("button", name="Send to assistant").click()
        dest = choose(overlay)
        overlay.get_by_role("button", name="Create task", exact=True).click()
        expect(overlay.get_by_role("button", name="Create task", exact=True)).to_be_hidden()
        assert records("New PDF from overlay") == [dest]
        print(f"{width}px: local calendar, payroll abstention, explicit project and exact case on page and overlay verified", flush=True)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--root", required=True)
    cli.add_argument("--chromium")
    args = cli.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as p, p.chromium.launch(executable_path=args.chromium) as browser:
                for width in (390, 1180):
                    exercise(browser, f"http://127.0.0.1:{server.server_port}/Flow-sync/#/", width)
        finally:
            server.shutdown()
