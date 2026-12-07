"""Exercise narrow attendance and payroll controls with fictional local records."""
import argparse
from datetime import datetime, timezone
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright

from smoke_operations import Handler, open_demo


def check_payroll(page, base, width):
    open_demo(page, base, "payroll")
    page.get_by_role("button", name="Set up", exact=True).first.click()
    profile = page.get_by_role("dialog", name="Set up pay profile")
    profile.get_by_placeholder("e.g. 150000").fill("100000")
    profile.get_by_role("button", name="Save pay profile").click()
    page.get_by_role("tab", name="Payroll Runs").click()
    page.get_by_role("button", name="New payroll run", exact=True).click()
    page.get_by_role("button", name="Create draft run", exact=True).click()
    adjust = page.get_by_role("button", name="Adjust", exact=True).first
    adjust.click()
    dialog = page.get_by_role("dialog", name="Adjust", exact=False)
    dialog.get_by_role("button", name="Earning", exact=True).click()
    name = dialog.get_by_label("One-off line name", exact=True)
    amount = dialog.get_by_label("One-off line amount", exact=True)
    assert dialog.evaluate("(el) => el.scrollWidth <= el.clientWidth + 1")
    assert name.bounding_box()["width"] >= 150
    assert amount.bounding_box()["width"] >= 65
    assert dialog.get_by_role("button", name="Remove line").bounding_box()["width"] >= 32
    name.fill("Sample one-off bonus")
    amount.fill("90")
    dialog.get_by_role("button", name="Save adjustments").click()
    expect(dialog).not_to_be_visible()
    adjust.click()
    expect(name).to_have_value("Sample one-off bonus")
    expect(amount).to_have_value("90")
    dialog.get_by_role("button", name="Remove Sample one-off bonus").click()
    dialog.get_by_role("button", name="Save adjustments").click()
    expect(dialog).not_to_be_visible()
    adjust.click()
    expect(name).to_have_count(0)
    page.keyboard.press("Escape")
    print(f"{width}px payroll: inputs fit, save and reopen, remove and reopen PASS", flush=True)


def check_attendance(page, base, width):
    page.goto(base + "reports")
    tab = page.get_by_role("button", name="Attendance", exact=True)
    expect(tab).to_be_visible()
    page.evaluate("""() => {
        const key = 'flowsync_local_db_v1';
        const db = JSON.parse(localStorage.getItem(key));
        const day = '2026-12-16';
        db.time_entries.push({id:'attendance-layout-smoke', description:'Attendance fixture',
          workspace_id:'ws_flowsync_main', user_id:'usr_asad_01', start_time:day+'T09:00:00Z',
          end_time:day+'T11:00:00Z', duration_seconds:7200, entry_type:'manual', created_at:day+'T11:00:00Z'});
        localStorage.setItem(key, JSON.stringify(db));
    }""")
    page.reload()
    tab.click()
    short = page.get_by_role("button", name="Wed, Dec 16, 2026 — Short day", exact=True)
    absent = page.get_by_role("button", name="Tue, Dec 1, 2026 — Absent", exact=True)
    expect(short).to_be_visible()
    expect(absent).to_be_visible()
    if width == 320:
        expect(absent.get_by_text("Absent", exact=True)).to_be_hidden()
    if width == 1440:
        expect(absent.get_by_text("Absent", exact=True)).to_be_visible()
    for day in [short, absent]:
        assert day.evaluate("el => el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1")
        assert day.bounding_box()["width"] >= 24
    short.focus()
    short.press("Enter")
    expect(short).to_have_attribute("aria-pressed", "true")
    expect(page.get_by_role("heading", name="Details for Wed, Dec 16, 2026", exact=True)).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    print(f"{width}px attendance: dates and statuses fit, keyboard selects exact day PASS", flush=True)


def exercise(browser, base, width):
    with browser.new_context(viewport={"width": width, "height": 800}, timezone_id="UTC", reduced_motion="reduce") as context:
        page = context.new_page()
        page.clock.set_fixed_time(datetime(2026, 12, 16, 12, tzinfo=timezone.utc))
        check_payroll(page, base, width)
        check_attendance(page, base, width)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", required=True)
    parser.add_argument("--chromium")
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{server.server_port}/Flow-sync/#/"
        with sync_playwright() as p, p.chromium.launch(executable_path=args.chromium) as browser:
            for width in (320, 390, 1024, 1440):
                exercise(browser, base, width)
        server.shutdown()
