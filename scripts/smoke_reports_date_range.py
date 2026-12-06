"""Verify the single Reports date-range dropdown against fictional local entries."""
import argparse
import csv
from datetime import datetime, timezone
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright

from smoke_operations import Handler


def pick(page, trigger, label):
    trigger.click()
    page.get_by_role("option", name=label, exact=True).click()
    expect(trigger).to_have_text(label)


def check(page, base, width):
    page.clock.set_fixed_time(datetime(2026, 12, 16, 12, tzinfo=timezone.utc))
    page.goto(base + "reports")
    trigger = page.get_by_role("combobox", name="Report date range", exact=True)
    expect(trigger).to_have_text("This Week")
    page.evaluate("""() => {
      const key = "flowsync_local_db_v1";
      const db = JSON.parse(localStorage.getItem(key));
      for (const [id, day] of [
        ["Today only sample", "2026-12-16"], ["Earlier this month sample", "2026-12-07"],
        ["Earlier outside this month sample", "2026-11-24"],
      ]) {
        db.time_entries.push({
          id, description: id, workspace_id: "ws_flowsync_main", user_id: "usr_asad_01",
          start_time: day + "T09:00:00Z", end_time: day + "T10:00:00Z", duration_seconds: 3600,
          entry_type: "manual", created_at: day + "T10:00:00Z",
        });
      }
      localStorage.setItem(key, JSON.stringify(db));
    }""")
    page.reload()
    expect(trigger).to_have_text("This Week")
    expect(trigger).to_have_count(1)
    csv_button = page.get_by_role("button", name="Export CSV", exact=True)
    team = page.get_by_role("button", name="Team Reports", exact=True)
    boxes = trigger.bounding_box(), team.bounding_box(), csv_button.bounding_box()
    date_box, tab_box, csv_box = boxes
    assert date_box["y"] < csv_box["y"], boxes
    if width >= 1024:
        assert date_box["x"] > tab_box["x"] + tab_box["width"], boxes
        assert abs((date_box["y"] + date_box["height"] / 2) - (tab_box["y"] + tab_box["height"] / 2)) <= 2, boxes
        assert abs(date_box["x"] + date_box["width"] - csv_box["x"] - csv_box["width"]) <= 2, boxes
    else:
        assert date_box["y"] >= tab_box["y"] + tab_box["height"], boxes

    def row(name):
        return page.get_by_role("row").filter(has_text=name)

    expect(row("Today only sample")).to_be_visible()
    expect(row("Earlier this month sample")).to_have_count(0)

    trigger.focus()
    trigger.press("Enter")
    expect(page.get_by_role("option")).to_have_count(4)
    page.get_by_role("option", name="Today", exact=True).click()
    expect(trigger).to_have_text("Today")
    expect(row("Today only sample")).to_be_visible()
    expect(row("Earlier this month sample")).to_have_count(0)

    pick(page, trigger, "This Month")
    expect(row("Today only sample")).to_be_visible()
    expect(row("Earlier this month sample")).to_be_visible()
    expect(row("Earlier outside this month sample")).to_have_count(0)

    pick(page, trigger, "Custom")
    start = page.get_by_label("Report start date", exact=True)
    end = page.get_by_label("Report end date", exact=True)
    start.fill("2026-11-24")
    end.fill("2026-11-24")
    for date_input in (start, end):
        box = date_input.bounding_box()
        assert box and box["x"] >= 0 and box["x"] + box["width"] <= width, box
    expect(row("Earlier outside this month sample")).to_be_visible()
    expect(row("Today only sample")).to_have_count(0)
    expect(row("Earlier this month sample")).to_have_count(0)
    with page.expect_download() as csv_download:
        csv_button.click()
    rows = list(csv.DictReader(csv_download.value.path().read_text().splitlines()))
    assert [r["Description"] for r in rows] == ["Earlier outside this month sample"], rows

    page.get_by_role("button", name="Attendance", exact=True).click()
    expect(trigger).to_have_count(0)
    expect(page.get_by_role("button", name="Next month", exact=True)).to_be_visible()

    team.click()
    expect(trigger).to_have_text("Custom")
    expect(start).to_have_value("2026-11-24")
    expect(end).to_have_value("2026-11-24")
    team_export = page.get_by_role("button", name="Download CSV", exact=True)
    expect(team_export).to_be_disabled()
    page.get_by_role("button", name="Generate Report", exact=True).click()
    expect(team_export).to_be_enabled()
    pick(page, trigger, "This Week")
    expect(team_export).to_be_disabled()
    expect(start).to_have_count(0)
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    print(f"{width}px: date placement, four choices, custom CSV, attendance and team-report reset PASS", flush=True)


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
                with browser.new_context(viewport={"width": width, "height": 850}, timezone_id="UTC", reduced_motion="reduce") as ctx:
                    check(ctx.new_page(), base, width)
        server.shutdown()


if __name__ == "__main__":
    main()
