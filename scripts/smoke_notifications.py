"""Sample-only inbox QA on a local Pages build at mobile and desktop widths.

Example: python scripts/smoke_notifications.py --root /tmp/preview --chromium /tmp/chromium
Fixture rows are synthetic and inserted only into disposable browser storage;
actual local notification producers have separate backend tests.
"""
import argparse
import re
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from smoke_operations import Handler


def check_inbox(page, base):
    page.goto(base + "notifications")
    expect(page.get_by_role("heading", name="Notifications", exact=True)).to_be_visible()
    expect(page.get_by_role("heading", name="You’re all caught up")).to_be_visible()
    page.evaluate("""() => {
        const key = 'flowsync_local_db_v1';
        const db = JSON.parse(localStorage.getItem(key) || '{}');
        const row = {
            workspace_id: 'ws_flowsync_main', user_id: 'usr_asad_01', is_read: false,
            created_at: '2026-12-01T11:00:00Z', content: 'Synthetic QA sample',
        };
        db.notifications = [
            { ...row, id: 'sample-meeting', title: 'Sample meeting', type: 'meeting', link: '/calendar' },
            { ...row, id: 'sample-task', title: 'Sample task', type: 'task', link: '/tasks' },
            { ...row, id: 'sample-unsupported', title: 'Sample unavailable', type: 'message', link: '/payroll' },
            { ...row, id: 'other-recipient', title: 'Different recipient', type: 'meeting', user_id: 'usr_sarah_02' },
            { ...row, id: 'other-workspace', title: 'Different workspace', type: 'meeting', workspace_id: 'sample-other-workspace' },
        ];
        localStorage.setItem(key, JSON.stringify(db));
    }""")
    page.reload()
    reminders = page.get_by_role("list", name="Notifications")
    expect(reminders.get_by_role("listitem")).to_have_count(3)
    assert page.evaluate("document.documentElement.scrollWidth === innerWidth")
    expect(page.get_by_role("button", name="Open Sample unavailable")).to_have_count(0)
    page.get_by_role("button", name="Open Sample meeting").click()
    expect(page).to_have_url(re.compile(r"#/calendar$"))
    page.go_back()
    expect(reminders.get_by_role("listitem").filter(has_text="Sample meeting")).to_contain_text("Read", ignore_case=False)
    page.get_by_label("Notification status").select_option("unread")
    expect(reminders.get_by_role("listitem")).to_have_count(2)
    page.get_by_role("button", name="Mark Sample task as read", exact=True).click()
    expect(reminders.get_by_role("listitem")).to_have_count(1)
    page.reload()
    page.get_by_label("Notification status").select_option("unread")
    expect(reminders.get_by_role("listitem")).to_have_count(1)
    page.get_by_role("button", name="Mark all as read").click()
    expect(page.get_by_role("heading", name="No matching notifications")).to_be_visible()
    page.reload()
    expect(page.get_by_role("button", name="Mark all as read")).to_be_disabled()
    page.get_by_role("button", name="Mark Sample meeting as unread", exact=True).click()
    expect(page.get_by_role("status").filter(has_text="1 unread in this workspace")).to_be_visible()
    page.reload()
    page.get_by_label("Notification status").select_option("unread")
    expect(reminders.get_by_role("listitem")).to_have_count(1)
    expect(reminders.get_by_role("listitem")).to_contain_text("Sample meeting")
    page.get_by_label("Notification status").select_option("all")
    page.get_by_role("button", name="Delete Sample meeting", exact=True).click()
    page.get_by_role("button", name="Cancel", exact=True).click()
    expect(reminders.get_by_role("listitem")).to_have_count(3)
    page.get_by_role("button", name="Delete Sample meeting", exact=True).click()
    page.get_by_role("button", name="Delete notification", exact=True).click()
    expect(reminders.get_by_role("listitem")).to_have_count(2)
    page.reload()
    expect(reminders.get_by_role("listitem")).to_have_count(2)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", type=Path, required=True)
    parser.add_argument("--chromium")
    parser.add_argument("--loops", type=int, default=1)
    args = parser.parse_args()
    if not (args.root / "Flow-sync" / "index.html").exists():
        parser.error("--root must contain Flow-sync/index.html")
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root))
    Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as play:
            browser = play.chromium.launch(executable_path=args.chromium)
            for width in (390, 1440):
                for loop in range(args.loops):
                    page = browser.new_page(viewport={"width": width, "height": 850}, reduced_motion="reduce")
                    page.route("**/*", lambda route: (route.continue_() if route.request.url.startswith(f"http://127.0.0.1:{server.server_port}/") else route.abort()))
                    errors = []
                    page.on("pageerror", lambda error: errors.append(str(error)))
                    try:
                        check_inbox(page, f"http://127.0.0.1:{server.server_port}/Flow-sync/#/")
                        assert not errors, errors
                        print(f"{width}px loop {loop + 1}: inbox passed", flush=True)
                    finally:
                        page.close()
            browser.close()
    finally:
        server.shutdown()


if __name__ == "__main__":
    main()
