"""Sample-only exact Leave handoff from Notifications (390px and 1440px)."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from smoke_account_tools import open_account_tool

from smoke_operations import Handler


def seed_demo(page):
    page.evaluate("""() => {
      const key = "flowsync_local_db_v1";
      const db = JSON.parse(localStorage.getItem(key));
      const workspace = "ws_flowsync_main", actor = "usr_asad_01";
      const type = db.leave_types.find(row => row.workspace_id === workspace && row.name === "Annual");
      if (!type) throw new Error("Sample leave type not initialized");
      const base = { workspace_id: workspace, leave_type_id: type.id, start_date: "2027-01-04",
        end_date: "2027-01-04", days_count: 1, status: "pending", created_at: "2026-12-06T08:00:00Z" };
      const own = "sample_leave_own", assigned = "sample_leave_assigned", other = "sample_leave_other";
      db.leave_requests.push(
        { ...base, id: assigned, user_id: "usr_sarah_02", approver_id: actor, reason: "Fictional assigned request" },
        { ...base, id: other, user_id: "usr_sarah_02", approver_id: "sample_other_manager", reason: "Fictional unrelated request" },
        { ...base, id: own, user_id: actor, approver_id: "usr_sarah_02", status: "approved", reason: "Fictional own request" }
      );
      const notices = [
        ["Assigned review", "approvals", assigned, workspace],
        ["Your decision", "my", own, workspace],
        ["Unassigned review", "approvals", other, workspace],
        ["Removed request", "my", "sample_missing_request", workspace],
        ["Another workspace", "my", own, "sample_separate_workspace"],
      ];
      for (const [title, tab, request, targetWorkspace] of notices) {
        db.notifications.push({ id: "sample_" + request + "_" + targetWorkspace, type: "leave", title,
          workspace_id: workspace, user_id: actor, created_at: base.created_at, is_read: false,
          link: "/leave?tab=" + tab + "&request=" + request + "&workspace=" + targetWorkspace });
      }
      localStorage.setItem(key, JSON.stringify(db));
    }""")


def open_note(page, base, title):
    page.goto(base + "notifications")
    page.get_by_role("button", name=f"Open {title}", exact=True).click()


def check(page, base, width):
    page.goto(base + "leave")
    expect(page.get_by_role("button", name="Apply for leave", exact=True)).to_be_enabled()
    seed_demo(page)
    page.reload()
    page.goto(base + "dashboard")
    if width < 1024:
        page.get_by_role("button", name="Open workspace navigation").click()
    open_account_tool(page, "Workspace guide")
    chooser = page.get_by_label("Preview a demo role")
    chooser.select_option("Manager")
    if width >= 1024:
        chooser.locator("xpath=ancestor::*[@role='dialog']").get_by_role("button", name="Close", exact=True).click()
    else:
        expect(page.get_by_role("dialog", name="Workspace navigation", exact=True)).to_be_hidden()

    open_note(page, base, "Assigned review")
    review = page.get_by_role("region", name="Leave request to review", exact=True)
    expect(review.get_by_role("heading")).to_be_focused()
    expect(review).to_contain_text("Fictional assigned request")
    expect(page.get_by_text("Fictional unrelated request", exact=True)).to_have_count(0)
    review.get_by_role("button", name="Approve", exact=True).click()
    page.get_by_role("dialog").get_by_role("button", name="Approve", exact=True).click()
    approved = page.get_by_role("region", name="Leave review details", exact=True)
    expect(approved).to_contain_text("Approved")
    page.reload()
    expect(approved).to_contain_text("Fictional assigned request")
    expect(approved.get_by_role("button", name="Approve", exact=True)).to_have_count(0)
    approved.get_by_role("button", name="Back to approvals", exact=True).click()
    expect(page.get_by_role("heading", name="Waiting for your decision", exact=True)).to_be_visible()

    open_note(page, base, "Your decision")
    mine = page.get_by_role("region", name="Your leave request", exact=True)
    expect(mine).to_contain_text("Fictional own request")
    expect(mine.get_by_role("button", name="Approve", exact=True)).to_have_count(0)

    for title in ("Unassigned review", "Removed request", "Another workspace"):
        open_note(page, base, title)
        unavailable = page.get_by_role("region", name="Leave request unavailable", exact=True)
        expect(unavailable).to_be_visible()
        expect(page.get_by_text("Fictional unrelated request", exact=True)).to_have_count(0)
        expect(page.get_by_text("Fictional own request", exact=True)).to_have_count(0)
        expect(page.get_by_role("button", name="Approve", exact=True)).to_have_count(0)
        unavailable.get_by_role("button", name="Back to leave", exact=True).click()
        expect(page.get_by_role("tab", name="My Leave", exact=True)).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth === innerWidth")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", required=True, type=Path)
    parser.add_argument("--chromium")
    args = parser.parse_args()
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root))
    Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{server.server_port}/Flow-sync/#/"
    try:
        with sync_playwright() as play:
            with play.chromium.launch(executable_path=args.chromium) as browser:
                for width in (390, 1440):
                    page = browser.new_page(viewport={"width": width, "height": 850}, reduced_motion="reduce")
                    page.set_default_timeout(10000)
                    try:
                        check(page, base, width)
                        print(f"{width}px: assigned review + reload/detail, own decision, neutral unassigned/deleted/wrong-workspace links PASS", flush=True)
                    finally:
                        page.close()
    finally:
        server.shutdown()


if __name__ == "__main__":
    main()
