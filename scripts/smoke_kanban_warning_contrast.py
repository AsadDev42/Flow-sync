"""Verify actual priority and overdue text contrast on both board themes."""
import argparse
import re
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright

from smoke_account_tools import open_account_tool
from smoke_theme_toggle import set_theme
from smoke_workflows import Handler


def contrast_ratio(text):
    return text.evaluate(r"""text => {
        const rgba = color => {
            const [r, g, b, a = 1] = color.match(/[\d.]+/g).map(Number);
            return [r, g, b, a];
        };
        const over = (top, bottom) => bottom.map((channel, i) => channel * (1 - top[3]) + top[i] * top[3]);
        const luminance = color => color
            .map(c => c / 255)
            .map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4)
            .reduce((sum, c, i) => sum + c * [.2126, .7152, .0722][i], 0);
        const layers = [];
        for (let el = text; el; el = el.parentElement) {
            const layer = rgba(getComputedStyle(el).backgroundColor);
            layers.push(layer);
            if (layer[3] === 1) break;
        }
        const background = layers.reverse().reduce((under, layer) => over(layer, under), [255, 255, 255]);
        const foreground = over(rgba(getComputedStyle(text).color), background);
        const levels = [luminance(foreground), luminance(background)].sort((a,b) => b-a);
        return (levels[0]+.05)/(levels[1]+.05);
    }""")


def exercise(browser, base, width=1440):
    with browser.new_context(viewport={"width": width, "height": 900}, reduced_motion="reduce") as context:
        page = context.new_page()
        page.goto(base + "dashboard")
        open_account_tool(page, "Scale demo")
        demo = page.get_by_role("dialog", name="Explore a scale demo")
        demo.get_by_text("300 people", exact=False).click()
        demo.get_by_role("button", name="Open sample workspace", exact=True).click()
        expect(page.get_by_role("heading", name="Atlas Launch", exact=True)).to_be_visible()
        page.goto(base + "kanban?project=sd300_p0")
        cards = page.get_by_test_id("kanban-card")
        urgent = cards.filter(has=page.get_by_role("heading", name="Update QA runbook", exact=True))
        high = cards.filter(has=page.get_by_role("heading", name="Atlas: Verify mobile handoff", exact=True))
        labels = {
            "Urgent": urgent.get_by_text("Urgent", exact=True),
            "High": high.get_by_text("High", exact=True),
            "Overdue": urgent.get_by_text(re.compile(r"· Overdue$")),
        }
        for label in labels.values():
            expect(label).to_be_visible()
        expect(urgent).to_have_css("opacity", "1")

        for theme in ("light", "dark"):
            set_theme(page, theme)
            # Wait for the actual foreground style to finish changing before measuring.
            for item in labels.values():
                expect(item).to_have_css("color", "rgb(252, 165, 165)" if theme == "dark" else "rgb(185, 28, 28)")
            ratios = {text: round(contrast_ratio(label), 2) for text, label in labels.items()}
            assert all(value >= 4.5 for value in ratios.values()), ratios
            assert labels["Urgent"].evaluate("(el) => getComputedStyle(el).backgroundColor") != labels["High"].evaluate(
                "(el) => getComputedStyle(el).backgroundColor"
            )
            print(f"{width}px {theme}: Atlas Launch Board warning contrast {ratios}", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", required=True)
    parser.add_argument("--chromium")
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{server.server_port}/Flow-sync/#/"
        with sync_playwright() as playwright, playwright.chromium.launch(executable_path=args.chromium) as browser:
            for width in (390, 1440):
                exercise(browser, base, width)
