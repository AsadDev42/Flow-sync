"""Run real browser-engine smoke tests against a built, browser-local Pages demo."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import sync_playwright

from smoke_channel_threads import exercise as channel_thread
from smoke_dashboard_guide import exercise as dashboard_guide
from smoke_task_templates import verify as task_template
from smoke_timesheet_ui import exercise as weekly_timesheet
from smoke_workflows import Handler, exercise as project_review


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, required=True)
    parser.add_argument("--browser", choices=("chromium", "firefox", "webkit"), required=True)
    parser.add_argument("--executable")
    parser.add_argument("--widths", type=int, nargs="+", default=[390, 1024])
    args = parser.parse_args()
    if not (args.root / "Flow-sync" / "index.html").is_file():
        parser.error("--root must contain a built Flow-sync/index.html")

    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root))
    Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{server.server_port}/Flow-sync/#/"
    try:
        with sync_playwright() as playwright:
            engine = getattr(playwright, args.browser)
            with engine.launch(executable_path=args.executable, timeout=40000) as browser:
                print(f"Testing actual {browser.browser_type.name} {browser.version}", flush=True)
                for width in args.widths:
                    dashboard_guide(browser, base, width, "Member")
                    task_template(browser, base, width)
                    channel_thread(browser, base, width)
                    weekly_timesheet(browser, base, width)
                    with browser.new_context(
                        viewport={"width": width, "height": 850},
                        reduced_motion="reduce",
                        accept_downloads=True,
                    ) as context:
                        page = context.new_page()
                        page.set_default_timeout(15000)
                        project_review(page, base, width, 0, None)
    finally:
        server.shutdown()


if __name__ == "__main__":
    main()
