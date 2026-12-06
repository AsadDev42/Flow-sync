"""Demo-only Assistant fault/recovery smoke using disposable synthetic browser data."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright

from smoke_workflows import Handler


def verify(browser, base, width):
    with browser.new_context(viewport={"width": width, "height": 850}, reduced_motion="reduce") as context:
        page = context.new_page()
        page.set_default_timeout(10000)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(base + "ai")
        composer = page.get_by_role("textbox", name="Message FlowSync AI Assistant", exact=True)
        send = page.get_by_role("button", name="Send to AI Assistant", exact=True)
        log = page.get_by_role("log", name="Chat messages", exact=True)

        def calendar_fixture(events):
            # Only this disposable browser's synthetic Calendar table is changed.
            page.evaluate("""events => {
                const key = "flowsync_local_db_v1";
                const fixture = JSON.parse(localStorage.getItem(key));
                if (!fixture) throw Error("This must run against the local demo fixture");
                fixture.calendar_events = events;
                localStorage.setItem(key, JSON.stringify(fixture));
            }""", events)

        def ask(text):
            composer.fill(text)
            send.click()
            expect(log.get_by_text(text, exact=True)).to_be_visible()

        expect(composer).to_be_visible()
        calendar_fixture({"synthetic_fixture": "not a row array"})
        ask("What meetings do I have today?")
        expect(log.get_by_text("Couldn’t load Calendar right now.", exact=False)).to_be_visible()
        expect(log.get_by_text("No meetings on the calendar today.", exact=True)).to_have_count(0)
        ask("What needs my attention today?")
        partial = log.get_by_text("Today’s summary is incomplete", exact=False)
        expect(partial).to_contain_text("Couldn’t load: Calendar")
        expect(partial).not_to_contain_text("No meetings on the calendar today.")
        expect(partial).to_contain_text("Time you've tracked today:")

        calendar_fixture([])
        ask("What's on the calendar today?")
        expect(log.get_by_text("No meetings on the calendar today.", exact=True)).to_be_visible()
        # Prior truthful answer remains in history, but the source recovered.
        expect(log.get_by_text("Couldn’t load Calendar right now.", exact=False)).to_have_count(1)
        assert not errors, errors
        print(f"{width}px Calendar unavailable → partial summary → confirmed empty after recovery PASS", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", required=True)
    parser.add_argument("--chromium")
    parser.add_argument("--widths", nargs="+", type=int, default=[390, 1440])
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{server.server_port}/Flow-sync/#/"
        with sync_playwright() as playwright:
            with playwright.chromium.launch(executable_path=args.chromium) as browser:
                for width in args.widths:
                    verify(browser, base, width)


if __name__ == "__main__":
    main()
