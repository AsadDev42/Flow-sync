"""Verify Dashboard action labels stay inside their widget at narrow card widths."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright

from smoke_workflows import Handler


def check_widget(page, heading_name, link_name, width, stacked=None):
    heading = page.get_by_role("heading", name=heading_name, exact=True)
    header = heading.locator("..")
    card = header.locator("..")
    link = header.get_by_role("link", name=link_name, exact=True)
    expect(link).to_have_text(link_name)
    expect(link).to_be_visible()
    if width is not None:
        card.evaluate("(card, width) => { card.style.width = width + 'px' }", width)
        expect(card).to_have_css("width", f"{width}px")
    measurements = header.evaluate("""(header) => {
      const card = header.parentElement.getBoundingClientRect();
      const title = header.querySelector('h2 span');
      const link = header.querySelector('a');
      const titleBox = title.getBoundingClientRect();
      const linkBox = link.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(link);
      const inCard = box => box.left >= card.left - 0.5 && box.right <= card.right + 0.5
           && box.top >= card.top - 0.5 && box.bottom <= card.bottom + 0.5;
      return {
        width: card.width,
        contained: [titleBox, linkBox, ...range.getClientRects()].every(inCard),
        overflow: header.scrollWidth - header.clientWidth,
        stacked: linkBox.top >= titleBox.bottom,
      };
    }""")
    assert measurements["contained"] and measurements["overflow"] <= 1, measurements
    if width is not None:
        assert abs(measurements["width"] - width) <= 1, measurements
    if stacked is not None:
        assert measurements["stacked"] == stacked, measurements
    return link


def exercise(browser, base):
    for viewport in (320, 1440):
        with browser.new_context(viewport={"width": viewport, "height": 850}, reduced_motion="reduce") as context:
            page = context.new_page()
            page.goto(base + "dashboard")
            for title, action in (("Team Workload", "Team directory"), ("Project Health", "All projects")):
                check_widget(page, title, action, None)
                if viewport == 1440:
                    check_widget(page, title, action, 224, stacked=True)
                    check_widget(page, title, action, 390, stacked=False)
            link = check_widget(page, "Team Workload", "Team directory", 224 if viewport == 1440 else None)
            link.press("Enter")
            expect(page).to_have_url(base + "settings?tab=team")
            expect(page.get_by_role("heading", name="Team directory", exact=True)).to_be_visible()
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            print(f"{viewport}px: Dashboard actions fit the card; Team directory link works", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", required=True)
    parser.add_argument("--chromium")
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{server.server_port}/Flow-sync/#/"
        with sync_playwright() as p:
            with p.chromium.launch(executable_path=args.chromium) as browser:
                exercise(browser, base)
