"""Run the fictional employee → reviewer → revised week → approved UI journey."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread
from playwright.sync_api import expect, sync_playwright
from smoke_workflows import Handler


def exercise(browser, base, width):
    with browser.new_context(viewport={"width": width, "height": 860}, reduced_motion="reduce") as context:
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(base + "time-tracker")
        page.get_by_role("link", name="Weekly timesheets").click()
        page.get_by_role("button", name="Try a fictional walkthrough").click()
        expect(page.get_by_text("Prepared the sample project handoff", exact=False)).to_be_visible()
        expect(page.get_by_text("1 entry · 0h 50m", exact=True)).to_be_visible()
        page.get_by_role("button", name="Submit week", exact=True).click()
        expect(page.get_by_text("Waiting for review · Revision 1", exact=True)).to_be_visible()
        page.reload()
        expect(page.get_by_text("Waiting for review · Revision 1", exact=True)).to_be_visible()
        expect(page.get_by_role("button", name="Submit week", exact=True)).to_have_count(0)
        page.get_by_role("button", name="Practice as reviewer").click()
        page.get_by_role("button", name="Sample employee", exact=False).click()
        page.get_by_role("button", name="Return for changes").click()
        expect(page.get_by_role("alert")).to_contain_text("Add a note")
        page.get_by_label("Review note", exact=False).fill("Clarify the sample handoff.")
        page.get_by_role("button", name="Return for changes").click()
        expect(page.get_by_text("No weeks assigned to you for review.", exact=True)).to_be_visible()
        page.get_by_role("button", name="Practice as employee").click()
        expect(page.get_by_text("Review note: Clarify the sample handoff.", exact=True)).to_be_visible()
        page.get_by_label("Update the fictional entry note").fill("Revised sample handoff note")
        page.get_by_role("button", name="Apply sample note").click()
        expect(page.get_by_text("Revised sample handoff note", exact=False)).to_be_visible()
        page.get_by_role("button", name="Submit revised week").click()
        expect(page.get_by_text("Waiting for review · Revision 2", exact=True)).to_be_visible()
        page.get_by_role("button", name="Practice as reviewer").click()
        page.get_by_role("button", name="Sample employee", exact=False).click()
        expect(page.get_by_text("Revised sample handoff note", exact=False)).to_be_visible()
        page.get_by_role("button", name="Approve week").click()
        expect(page.get_by_text("No weeks assigned to you for review.", exact=True)).to_be_visible()
        page.get_by_role("button", name="Practice as employee").click()
        page.reload()
        expect(page.get_by_text("Approved · Revision 2", exact=True)).to_be_visible()
        page.get_by_text("Revision 1 · Returned for changes", exact=True).click()
        expect(page.get_by_text("Prepared the sample project handoff", exact=False)).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert not errors, errors
        print(f"{width}px: submit, reload, return reason, revise, approve and preserved history PASS", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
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
