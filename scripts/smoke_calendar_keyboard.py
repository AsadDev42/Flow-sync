"""Exercise Calendar event/date controls through keyboard on the Pages demo."""
import argparse
from datetime import datetime
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


def run(page, base, width):
    expect.set_options(timeout=15000)
    today = datetime.fromisoformat(page.evaluate("new Date().toISOString()"))
    name = "Keyboard-only meeting"
    page.goto(base + "calendar")
    expect(page.get_by_role("heading", name="Calendar", exact=True)).to_be_visible()
    page.get_by_role("button", name="Create", exact=True).press("Enter")
    new = page.get_by_role("dialog", name="Create New Event")
    for label in ("Type", "Status", "Project (Optional)", "Channel (Optional)", "Duration", "Participants", "Reminder", "Repeat"):
        expect(new.get_by_role("combobox", name=label, exact=True)).to_have_count(1)
    for label in ("Title", "Description", "Meeting Link"):
        expect(new.get_by_role("textbox", name=label, exact=True)).to_be_visible()
    new.get_by_role("textbox", name="Title", exact=True).fill(name)
    new.get_by_label("Date", exact=True).fill(today.strftime("%Y-%m-%d"))
    new.get_by_label("Time", exact=True).fill("14:35")
    participant_select = new.get_by_role("combobox", name="Participants", exact=True)
    expect(participant_select).to_be_visible()
    participant_select.press("Enter")
    option = page.get_by_role("option").first
    expect(option).to_be_visible()
    person = option.inner_text()
    option.click()
    remove = new.get_by_role("button", name=f"Remove {person}", exact=True)
    expect(remove).to_be_visible()
    remove.press("Space")
    expect(remove).to_have_count(0)
    new.get_by_role("button", name="Save", exact=True).press("Enter")
    expect(new).to_have_count(0)
    views = page.get_by_role("combobox").first
    for view in ("Month", "Week", "Day", "Agenda"):
        views.press("Enter")
        page.get_by_role("option", name=f"{view} View").click()
        if view == "Agenda":
            target = page.get_by_role("heading", name=name, level=3, exact=True).get_by_role("button", name=name, exact=True)
        else:
            accessible_name = {
                "Month": f"14:35 {name}",
                "Week": f"{name} 14:35",
                "Day": f"{name} 14:35 (30m) - Meeting",
            }[view]
            target = page.get_by_role("button", name=accessible_name, exact=True)
        expect(target).to_have_count(1)
        # First focus, then activate, to verify a real focusable control.
        target.focus()
        expect(target).to_be_focused()
        target.press("Space")
        dialog = page.get_by_role("dialog", name=name)
        expect(dialog).to_be_visible()
        expect(dialog).to_contain_text("14:35")
        dialog.press("Escape")
        expect(dialog).to_have_count(0)
        expect(target).to_be_focused()
    views.press("Enter")
    page.get_by_role("option", name="Month View").click()
    date_name = f"Open {today:%A, %B} {today.day}, {today.year}"
    date_button = page.get_by_role("button", name=date_name, exact=True)
    expect(date_button).to_be_visible()
    date_button.press("Enter")
    expect(views).to_have_text("Day View")
    # Verify pointer navigation remains available through an event card too.
    page.get_by_role("button", name=name, exact=True).click()
    expect(page.get_by_role("dialog", name=name)).to_be_visible()
    event_id = page.evaluate("""name => JSON.parse(localStorage.getItem('flowsync_local_db_v1')).calendar_events
        .find(event => event.title === name).id""", name)
    page.goto(base + "calendar?event=" + event_id)
    detail = page.get_by_role("dialog", name=name, exact=True)
    expect(detail).to_be_visible()
    detail.press("Escape")
    expect(page.get_by_role("combobox", name="Calendar view", exact=True)).to_be_focused()
    print(f"{width}px: Calendar named dialog fields, Month/Week/Day/Agenda focus return and deep-link fallback PASS", flush=True)


a = argparse.ArgumentParser(description=__doc__)
a.add_argument("--root", required=True)
a.add_argument("--chromium")
args = a.parse_args()
with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root)) as server:
    Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{server.server_port}/Flow-sync/#/"
    with sync_playwright() as p, p.chromium.launch(executable_path=args.chromium) as browser:
        for width in (390, 1440):
            with browser.new_context(viewport={"width": width, "height": 850}, timezone_id="UTC", reduced_motion="reduce") as ctx:
                ctx.route("**/*", lambda route: route.continue_() if route.request.url.startswith(base.split("Flow-sync")[0]) else route.abort())
                run(ctx.new_page(), base, width)
    server.shutdown()
