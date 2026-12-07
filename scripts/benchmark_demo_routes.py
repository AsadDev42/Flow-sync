"""Measure local demo route latency and full JSON decode time (not hosted load)."""

import argparse
import json
import statistics
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread
from time import perf_counter, sleep

from playwright.sync_api import sync_playwright
from smoke_account_tools import open_account_tool

from smoke_workflows import Handler

COUNT_DATABASE_DECODES = """(() => {
    const parse = JSON.parse;
    window.fsCost = {count: 0, milliseconds: 0};
    JSON.parse = function(t, ...args) {
        if (typeof t !== 'string' || t.length < 100000 || !t.startsWith('{"organizations":')) {
            return parse.call(this, t, ...args);
        }
        const start = performance.now();
        try {
            return parse.call(this, t, ...args);
        } finally {
            window.fsCost.count++;
            window.fsCost.milliseconds += performance.now() - start;
        }
    }
})()"""


def wait_for_route(page, route):
    if route == "dashboard":
        page.get_by_role("link", name="Atlas Launch Active 40% (4 of 10 tasks done)").wait_for()
    elif route == "projects":
        page.get_by_role("heading", name="Atlas Launch", exact=True).first.wait_for()
    elif route.startswith("projects/"):
        page.get_by_text("4 of 10 tasks complete", exact=True).wait_for()
    elif route == "tasks":
        page.get_by_placeholder("Search tasks...").fill("Atlas: Verify mobile handoff")
        page.get_by_role("button", name="Atlas: Verify mobile handoff", exact=True).wait_for()
    else:
        page.get_by_role("heading", name="Atlas: Verify mobile handoff", exact=True).wait_for()


def exercise(browser, base, args):
    for size in args.sizes:
        with browser.new_context(viewport={"width": args.width, "height": 850}, reduced_motion="reduce") as context:
            context.add_init_script(COUNT_DATABASE_DECODES)
            page = context.new_page()
            cdp = context.new_cdp_session(page)
            cdp.send("Emulation.setCPUThrottlingRate", {"rate": args.cpu_rate})
            page.set_default_timeout(20000)
            page.goto(base + "dashboard")
            if args.width < 1024:
                page.get_by_role("button", name="Open workspace navigation").click()
            open_account_tool(page, "Scale demo")
            dialog = page.get_by_role("dialog", name="Explore a scale demo")
            dialog.get_by_text(f"{size:,} people", exact=False).click()
            dialog.get_by_role("button", name="Open sample workspace", exact=True).click()
            page.get_by_role("heading", name="Atlas Launch", exact=True).first.wait_for()

            atlas_id = f"sd{size}_p0"
            output = {}
            routes = ("dashboard",) if args.dashboard_only else (
                "dashboard", "projects", f"projects/{atlas_id}", "tasks", f"kanban?project={atlas_id}"
            )
            for route in routes:
                trials = []
                for _ in range(args.runs):
                    page.goto(base + "settings")
                    page.get_by_role("heading", name="Settings", exact=True).wait_for()
                    # Reset transient storage-cache and read counters; keep chunks warmed.
                    sleep(args.settle_ms / 1000)
                    page.evaluate("window.fsCost = {count: 0, milliseconds: 0}")
                    start = perf_counter()
                    page.goto(base + route)
                    wait_for_route(page, route)
                    elapsed = (perf_counter() - start) * 1000
                    metrics = page.evaluate("window.fsCost")
                    trials.append([round(elapsed, 1), metrics["count"], round(metrics["milliseconds"], 1)])
                output[route] = {"trials": trials, "medians": list(map(statistics.median, zip(*trials)))}
            print(json.dumps({"size": size, "width": args.width, "routes": output}), flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root")
    parser.add_argument("--chromium")
    parser.add_argument("--runs", type=int, default=7)
    parser.add_argument("--sizes", type=int, nargs="+", default=[300, 1000])
    parser.add_argument("--dashboard-only", action="store_true")
    parser.add_argument("--width", type=int, default=390)
    parser.add_argument("--settle-ms", type=float, default=125)
    parser.add_argument("--cpu-rate", type=float, default=1)
    args = parser.parse_args()
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root))
    Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as client, client.chromium.launch(executable_path=args.chromium) as browser:
            exercise(browser, f"http://127.0.0.1:{server.server_port}/Flow-sync/#/", args)
    finally:
        server.shutdown()


if __name__ == "__main__":
    main()
