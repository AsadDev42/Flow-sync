"""Measure visible local demo hand-offs; this is not a concurrency test."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread
from time import perf_counter

from playwright.sync_api import sync_playwright
from smoke_account_tools import open_account_tool

from smoke_workflows import Handler


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", required=True)
    parser.add_argument("--chromium")
    parser.add_argument("--sizes", nargs="+", type=int, default=[1000, 2000])
    parser.add_argument("--widths", nargs="+", type=int, default=[390, 1440])
    args = parser.parse_args()
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root))
    Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{server.server_port}/Flow-sync/#/"
    with sync_playwright() as play:
        browser = play.chromium.launch(executable_path=args.chromium)
        for size in args.sizes:
            for width in args.widths:
                page = browser.new_page(viewport={"width": width, "height": 850}, reduced_motion="reduce")
                page.set_default_timeout(25000)
                errors = []
                page.on("pageerror", lambda error: errors.append(str(error)))
                page.goto(base + "dashboard")
                if width < 1024:
                    page.get_by_role("button", name="Open workspace navigation").click()
                open_account_tool(page, "Scale demo")
                dialog = page.get_by_role("dialog", name="Explore a scale demo")
                dialog.get_by_text(f"{size:,} people", exact=False).click()
                start = perf_counter()
                dialog.get_by_role("button", name="Open sample workspace", exact=True).click()
                page.get_by_role("heading", name="Atlas Launch", exact=True).first.wait_for()
                print(f"{size} people at {width}px: workspace visible in {perf_counter()-start:.2f}s", flush=True)
                page.get_by_placeholder("Search projects...").fill("Harbor Onboarding")
                page.get_by_role("heading", name="Harbor Onboarding", exact=True).first.wait_for()
                page.goto(base + "settings?tab=team")
                page.get_by_text(f"Showing 30 of {size+1} members", exact=True).wait_for()
                page.get_by_role("textbox", name="Find a team member").fill("Mira Vale")
                page.get_by_text("Mira Vale", exact=True).wait_for()
                page.get_by_role("textbox", name="Find a team member").fill("sample-1@scale-demo.invalid")
                page.get_by_text("Showing 1 of 1 members", exact=True).wait_for()
                page.goto(base + "tasks")
                page.get_by_placeholder("Search tasks...").fill("Atlas: Verify mobile handoff")
                page.get_by_role("button", name="Atlas: Verify mobile handoff", exact=True).wait_for()
                page.goto(base + "channels")
                page.get_by_role("textbox", name="Find a channel").fill("release-war-room")
                page.get_by_role("button", name="release-war-room", exact=True).click()
                page.get_by_role("button", name="Search this channel").click()
                page.get_by_role("textbox", name="Search channel messages").fill("Atlas launch: mobile handoff")
                page.get_by_text("Atlas launch: mobile handoff is ready for review.", exact=True).wait_for()
                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), "document overflow"
                assert not errors, errors
                print(f"{size} people at {width}px: project, person, task and busy-channel message found", flush=True)
                page.close()
        browser.close()
    server.shutdown()


if __name__ == "__main__":
    main()
