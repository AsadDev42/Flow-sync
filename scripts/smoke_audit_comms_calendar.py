"""Check mobile Calendar navigation and the scrollable week schedule."""
import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


def exercise(browser, base, width):
    with browser.new_context(viewport={"width": width, "height": 760},
                             timezone_id="UTC", reduced_motion="reduce") as context:
        page = context.new_page()
        context.route("**/*", lambda route: route.continue_() if route.request.url.startswith(base.split("/Flow-sync")[0]) else route.abort())
        page.goto(base + "calendar")
        views = page.get_by_role("combobox").first
        for kind in ("month", "day", "week"):
            views.click()
            page.get_by_role("option", name=f"{kind.capitalize()} View", exact=True).click()
            prev = page.get_by_role("button", name=f"Previous {kind}", exact=True)
            next_btn = page.get_by_role("button", name=f"Next {kind}", exact=True)
            today = page.get_by_role("button", name="Today", exact=True)
            expect(next_btn).to_be_visible()
            header = today.locator("../..")
            title = header.get_by_role("heading", level=2)
            assert header.evaluate("""el => {
                const outer = el.getBoundingClientRect();
                return [...el.querySelectorAll("h2,button")].every(control => {
                    const inner = control.getBoundingClientRect();
                    return inner.left >= outer.left - 1 && inner.right <= outer.right + 1;
                });
            }"""), f"{kind} controls escape the calendar card at {width}px"
            current = title.inner_text()
            next_btn.click()
            expect(title).not_to_have_text(current)
            prev.click()
            expect(title).to_have_text(current)
            today.click()
            expect(title).to_have_text(current)

        schedule = page.get_by_role("region", name="Weekly schedule")
        expect(schedule).to_be_visible()
        if width < 700:
            assert schedule.evaluate("el => el.scrollWidth > el.clientWidth")
        else:
            assert schedule.evaluate("el => el.scrollWidth <= el.clientWidth")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        # Saturday should be reachable with both its date and time scale pinned.
        start = schedule.evaluate("el => el.getBoundingClientRect().left")
        schedule.evaluate("(el, narrow) => {el.scrollTo(narrow ? el.scrollWidth : 0, 320);}", width < 700)
        saturday = schedule.get_by_text("Sat", exact=True)
        time = schedule.get_by_text("Time", exact=True)
        assert abs(time.bounding_box()["x"] - start) <= 2
        assert abs(saturday.bounding_box()["y"] - schedule.bounding_box()["y"]) <= 15

        page.get_by_role("button", name="Create", exact=True).click()
        form = page.get_by_role("dialog", name="Create New Event")
        form.get_by_placeholder("e.g. Weekly Sync").fill("Weekend project handoff")
        saturday_date = page.evaluate("""() => {
            const day = new Date();
            day.setUTCDate(day.getUTCDate() + 6 - day.getUTCDay());
            return day.toISOString().slice(0,10);
        }""")
        form.get_by_label("Date", exact=True).fill(saturday_date)
        form.get_by_label("Time", exact=True).fill("14:35")
        form.get_by_role("button", name="Save", exact=True).click()
        event = schedule.get_by_role("button", name="Weekend project handoff 14:35", exact=True)
        event.focus()
        event.press("Enter")
        expect(page.get_by_role("dialog", name="Weekend project handoff", exact=True)).to_contain_text("14:35")
        print(f"{width}px: navigation fits, week dates/time stay pinned, Saturday event opens by keyboard", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", required=True)
    parser.add_argument("--chromium")
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        with sync_playwright() as playwright, playwright.chromium.launch(executable_path=args.chromium) as browser:
            for width in (320, 390, 1180, 1440):
                exercise(browser, f"http://127.0.0.1:{server.server_port}/Flow-sync/#/", width)
        server.shutdown()
