"""Discover employee setup without creating or mutating a payroll run."""
import argparse
from datetime import datetime, timezone
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from smoke_operations import Handler, open_demo


def open_draft(page):
    page.get_by_role("tab", name="Payroll Runs", exact=True).click()
    page.get_by_role("button", name="New payroll run", exact=True).click()
    dialog = page.get_by_role("dialog", name="New payroll run", exact=True)
    expect(dialog).to_be_visible()
    return dialog


def exercise(browser, base, width):
    with browser.new_context(viewport={"width": width, "height": 700}, reduced_motion="reduce", timezone_id="UTC") as context:
        page = context.new_page()
        page.clock.set_fixed_time(datetime(2026, 12, 8, 12, tzinfo=timezone.utc))
        open_demo(page, base, "payroll")
        draft = open_draft(page)
        expect(draft.get_by_text("No eligible pay profiles", exact=False)).to_be_visible()
        expect(draft.get_by_role("button", name="Create draft run", exact=True)).to_be_disabled()
        draft.get_by_role("link", name="Open Team Directory", exact=True).click()
        expect(page).to_have_url(base + "settings?tab=team")
        invite = page.get_by_role("button", name="Invite Member", exact=True)
        expect(invite).to_be_enabled()
        invite.click()
        invite_dialog = page.get_by_role("dialog", name="Invite Team Member", exact=True)
        expect(invite_dialog).to_be_visible()
        page.keyboard.press("Escape")
        expect(invite_dialog).not_to_be_visible()
        open_demo(page, base, "payroll")
        draft = open_draft(page)
        draft.get_by_role("button", name="Set up employee pay", exact=True).click()
        expect(draft).not_to_be_visible()
        heading = page.get_by_role("heading", name="Employee pay setup", exact=True)
        expect(heading).to_be_focused()
        page.get_by_role("button", name="Set up", exact=True).first.click()
        form = page.get_by_role("dialog", name="Set up pay profile", exact=True)
        expect(form.get_by_text("Bank details are disabled in the public demo.", exact=False)).to_be_visible()
        form.get_by_placeholder("e.g. 150000").fill("100000")
        form.get_by_role("button", name="Save pay profile", exact=True).click()
        expect(form).not_to_be_visible()
        draft = open_draft(page)
        expect(draft.get_by_text("1 eligible employee", exact=False)).to_be_visible()
        expect(draft.get_by_role("button", name="Create draft run", exact=True)).to_be_enabled()
        assert draft.evaluate("node => node.scrollWidth <= node.clientWidth + 1")

        # Add a fictional closed snapshot; never hit a real payroll or payment API.
        page.evaluate("""() => {
          const key = "flowsync_local_db_v1";
          const state = JSON.parse(localStorage.getItem(key));
          state.payroll_runs = [{
            id: "fictional-december-run", workspace_id: "ws_flowsync_main", status: "paid",
            currency: "PKR", period_start: "2026-12-01", period_end: "2026-12-31", period_label: "December 2026",
            working_days: 23, headcount: 0, total_gross: 0, total_deductions: 0, total_net: 0,
            overtime_enabled: false, overtime_multiplier: 1, status_history: [],
          }];
          localStorage.setItem(key, JSON.stringify(state));
        }""")
        page.reload()
        draft = open_draft(page)
        expect(draft.get_by_text("A run for December 2026 already exists.", exact=True)).to_be_visible()
        expect(draft.get_by_role("button", name="Set up employee pay", exact=True)).to_be_visible()
        expect(draft.get_by_role("button", name="Create draft run", exact=True)).to_be_disabled()
        draft.get_by_role("button", name="Open existing run", exact=True).click()
        expect(page.get_by_role("heading", name="December 2026", exact=True)).to_be_visible()
        expect(page.get_by_text("New or edited pay profiles apply only to future drafts.", exact=False)).to_be_visible()
        page.get_by_role("button", name="Set up employee pay", exact=True).click()
        expect(heading).to_be_focused()
        assert page.evaluate("""() => {
          const state = JSON.parse(localStorage.getItem("flowsync_local_db_v1"));
          return state.payroll_runs.length === 1 && state.payroll_runs[0].id === "fictional-december-run" &&
            state.payroll_runs[0].headcount === 0 && state.payroll_items.length === 0;
        }""")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
        print(f"{width}px: new/existing employee handoff, exact December guard, keyboard focus and unchanged run PASS", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", required=True)
    parser.add_argument("--chromium")
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{server.server_port}/Flow-sync/#/"
        with sync_playwright() as p, p.chromium.launch(executable_path=args.chromium) as browser:
            for width in (390, 1180):
                exercise(browser, base, width)
        server.shutdown()
