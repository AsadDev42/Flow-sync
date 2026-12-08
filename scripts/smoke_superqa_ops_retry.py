"""A full local storage event must not split a demo plan change from its invoice."""
import argparse
from datetime import datetime, timezone
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from smoke_operations import Handler, open_demo


def exercise(browser, base, width):
    with browser.new_context(viewport={"width": width, "height": 860}, reduced_motion="reduce") as context:
        page = context.new_page()
        page.clock.set_fixed_time(datetime(2026, 1, 31, 12, tzinfo=timezone.utc))
        open_demo(page, base, "billing")
        annual = page.get_by_role("switch", name="Annual billing", exact=True)
        expect(annual).not_to_be_checked()
        annual.click()
        page.get_by_role("button", name="Switch to annual billing", exact=True).click()
        dialog = page.get_by_role("dialog", name="Change billing cycle", exact=True)
        confirm = dialog.get_by_role("button", name="Change billing cycle (demo)", exact=True)
        snapshot = """() => {
            const db = JSON.parse(localStorage.getItem("flowsync_local_db_v1"));
            return {
              subscription: db.subscriptions.find(row => row.workspace_id === "ws_flowsync_main"),
              invoices: (db.billing_invoices || []).filter(row => row.workspace_id === "ws_flowsync_main"),
              activity: (db.activity_logs || []).filter(row => row.workspace_id === "ws_flowsync_main" && row.action === "billing.plan_changed"),
            };
        }"""
        before = page.evaluate(snapshot)
        page.evaluate("""() => {
            const set = Storage.prototype.setItem;
            window.restoreFixtureStorage = () => { Storage.prototype.setItem = set; };
            Storage.prototype.setItem = function (key, raw) {
              if (key === "flowsync_local_db_v1") {
                const old = JSON.parse(this.getItem(key));
                const next = JSON.parse(raw);
                if ((next.billing_invoices || []).length > (old.billing_invoices || []).length) {
                  throw new DOMException("Super QA fixture storage full", "QuotaExceededError");
                }
              }
              return set.call(this, key, raw);
            };
        }""")
        confirm.click()
        expect(page.get_by_text("Could not change the plan:", exact=False)).to_be_visible()
        expect(dialog).to_be_visible()
        expect(confirm).to_be_enabled()
        after = page.evaluate(snapshot)
        assert before == after, (before, after)
        page.evaluate("window.restoreFixtureStorage()")
        confirm.click()
        expect(dialog).not_to_be_visible()
        page.reload()
        expect(annual).to_be_checked()
        after = page.evaluate(snapshot)
        assert after["subscription"]["id"] == before["subscription"]["id"]
        assert after["subscription"]["billing_cycle"] == "annual"
        assert len(after["invoices"]) == len(before["invoices"]) + 1
        assert len(after["activity"]) == len(before["activity"]) + 1
        invoice = after["invoices"][-1]
        assert (invoice["provider"], invoice["status"], invoice["billing_cycle"]) == ("demo", "demo_not_charged", "annual")
        print(f"{width}px: quota failure preserves subscription, invoice and audit; retry persists one demo invoice PASS", flush=True)
        annual.click()
        page.get_by_role("button", name="Switch to monthly billing", exact=True).click()
        confirm.click()
        expect(dialog).not_to_be_visible()
        end = page.evaluate(snapshot)
        assert end["subscription"]["current_period_end"] == "2026-02-28T12:00:00.000Z"
        assert end["invoices"][-1]["period_end"] == end["subscription"]["current_period_end"]
        assert len(end["invoices"]) == len(before["invoices"]) + 2
        print(f"{width}px: switch back to monthly, Jan 31 through Feb 28 with matching invoice PASS", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", required=True)
    parser.add_argument("--chromium")
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{server.server_port}/Flow-sync/#/"
        with sync_playwright() as p, p.chromium.launch(executable_path=args.chromium) as browser:
            for width in (390, 1440):
                exercise(browser, base, width)
        server.shutdown()
