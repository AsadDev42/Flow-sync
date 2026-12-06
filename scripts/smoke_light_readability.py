"""Check computed contrast on actual FlowSync sample screens.

The checks use WCAG's sRGB math, composite translucent backgrounds, and
distinguish text (4.5:1) from control boundaries and selected states (3:1).
This is a focused regression check, not a whole-product WCAG audit.
"""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
import re
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright

from smoke_workflows import Handler


# Each checked component has a flat fill; composite all ancestor surfaces.
COMPUTED = r"""(element, options) => {
  const read = color => {
    const parts = (color.match(/[\d.]+/g) ?? []).map(Number);
    if (!color.startsWith('rgb') || parts.length < 3) {
      throw new Error('Expected an sRGB CSS color, got ' + color);
    }
    return [parts[0], parts[1], parts[2], parts[3] ?? 1];
  };
  const blend = (top, bottom) =>
    [0, 1, 2].map(i => top[i] * top[3] + bottom[i] * (1 - top[3])).concat(1);
  let layers = [];
  for (let current = options.adjacent ? element.parentElement : element;
       current; current = current.parentElement) {
    layers.push(read(getComputedStyle(current).backgroundColor));
  }
  const background = layers.reverse().reduce((base, top) => blend(top, base), [255, 255, 255, 1]);
  const style = getComputedStyle(element, options.pseudo || null);
  const value = style[options.property];
  return { foreground: blend(read(value), background), background, raw: value };
}"""


def luminance(rgb):
    def linear(channel):
        value = channel / 255
        return value / 12.92 if value <= 0.04045 else ((value + 0.055) / 1.055) ** 2.4

    return sum(linear(channel) * weight for channel, weight in zip(rgb, (0.2126, 0.7152, 0.0722)))


def check(metrics, name, locator, minimum=4.5, property="color", adjacent=False, pseudo=None):
    expect(locator).to_be_visible()
    colors = locator.evaluate(COMPUTED, {"property": property, "adjacent": adjacent, "pseudo": pseudo})
    high, low = sorted((luminance(colors["foreground"]), luminance(colors["background"])), reverse=True)
    metrics[name] = {"ratio": (high + 0.05) / (low + 0.05), "minimum": minimum, "colors": colors}


def exercise(browser, base, width, color_scheme):
    with browser.new_context(
        viewport={"width": width, "height": 900},
        reduced_motion="reduce",
        color_scheme=color_scheme,
    ) as context:
        page = context.new_page()
        page.set_default_timeout(10000)
        metrics = {}

        page.goto(base + "dashboard")
        start = page.get_by_text("This is a sample workspace.", exact=False).first
        expect(start).to_be_visible()
        expect(page.locator("html")).to_have_class("dark")
        menu = page.get_by_role("button", name="Color theme", exact=True)
        if menu.count():
            menu.click()
            page.get_by_role("menuitemradio", name=color_scheme.capitalize(), exact=True).click()
            expect(page.locator("html")).to_have_class(color_scheme)
            page.reload()
            expect(start).to_be_visible()
            expect(page.locator("html")).to_have_class(color_scheme)
            menu.click()
            expect(page.get_by_role("menuitemradio", name=color_scheme.capitalize(), exact=True)).to_have_attribute("aria-checked", "true")
            page.get_by_role("menuitemradio", name="Use workspace default").click()
            expect(page.locator("html")).to_have_class("dark")
            menu.click()
            page.get_by_role("menuitemradio", name=color_scheme.capitalize(), exact=True).click()
        def settle_theme():
            # The old preview cannot persist its quick toggle. Force the matching
            # CSS class only for baseline measurements, never for the candidate.
            if not menu.count():
                page.locator("html").evaluate(
                    "(element, scheme) => { element.classList.remove('light', 'dark'); element.classList.add(scheme); }",
                    color_scheme,
                )
            expect(page.locator("html")).to_have_class(color_scheme)

        settle_theme()
        check(metrics, "Dashboard sample introduction", start)

        page.goto(base + "projects")
        page.get_by_role("button", name="New Project", exact=True).click()
        dialog = page.get_by_role("dialog", name="Create New Project")
        field = dialog.get_by_label("Project Name")
        settle_theme()
        check(metrics, "Project field outline next to dialog", field, 3, "borderTopColor", adjacent=True)
        check(metrics, "Project field placeholder", field, pseudo="::placeholder")
        check(metrics, "Create Project action", dialog.get_by_role("button", name="Create Project", exact=True))

        page.goto(base + "channels")
        page.get_by_role("button", name="New channel", exact=True).click()
        page.get_by_placeholder("e.g. marketing").fill("readability-check")
        page.get_by_role("button", name="Create", exact=True).click()
        channel = page.get_by_role("textbox", name="Channel message")
        expect(channel).to_be_visible()
        settle_theme()
        check(metrics, "Channel composer placeholder", channel, pseudo="::placeholder")
        channel.blur()
        check(metrics, "Channel composer outline", channel.locator("xpath=.."), 3, "borderTopColor", adjacent=True)

        page.goto(base + "messages")
        page.get_by_role("button", name="New direct message", exact=True).click()
        conversation = page.get_by_role("dialog", name="New Direct Message", exact=True)
        conversation.locator("select").select_option(index=1)
        conversation.get_by_role("button", name="Start Conversation").click()
        composer = page.get_by_role("textbox", name="Message", exact=True)
        expect(composer).to_be_visible()
        settle_theme()
        check(metrics, "Direct message placeholder", composer, pseudo="::placeholder")
        # Give the cursor back to the control only after checking the blurred boundary.
        composer.blur()
        check(metrics, "Direct message composer outline", composer.locator("xpath=.."), 3, "borderTopColor", adjacent=True)
        tab = page.get_by_role("button", name="Chat", exact=True)
        check(metrics, "Selected direct-message Chat label", tab)
        check(metrics, "Selected direct-message Chat underline", tab, 3, "borderBottomColor")
        composer.fill("Contrast check https://example.com/reference")
        send = page.get_by_role("button", name=re.compile(r"^Send(?: direct message)?$"))
        check(metrics, "Send direct message action", send)
        composer.press("Enter")
        row = page.locator('[id^="dm-"]').filter(has_text="Contrast check")
        check(metrics, "Direct message body link", row.get_by_role("link", name="https://example.com/reference"))
        row.get_by_role("button", name="Message actions", exact=True).click()
        page.get_by_role("menuitem", name="Pin Message", exact=True).click()
        check(metrics, "Pinned message indicator", row.get_by_text("Pinned", exact=True))
        return metrics


def run(browser, root, width, scheme):
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=root))
    Thread(target=server.serve_forever, daemon=True).start()
    try:
        return exercise(browser, f"http://127.0.0.1:{server.server_port}/Flow-sync/#/", width, scheme)
    finally:
        server.shutdown()
        server.server_close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, required=True)
    parser.add_argument("--baseline-root", type=Path)
    parser.add_argument("--executable")
    parser.add_argument("--browser", choices=("chromium", "firefox", "webkit"), default="chromium")
    parser.add_argument("--widths", type=int, nargs="+", default=[390, 1024])
    args = parser.parse_args()

    failures = []
    with sync_playwright() as playwright:
        engine = getattr(playwright, args.browser)
        with engine.launch(executable_path=args.executable, timeout=40000) as browser:
            print(f"Testing actual {browser.browser_type.name} {browser.version}", flush=True)
            for width in args.widths:
                current = run(browser, args.root, width, "light")
                baseline = run(browser, args.baseline_root, width, "light") if args.baseline_root else None
                for name, result in current.items():
                    ratio, minimum = result["ratio"], result["minimum"]
                    before = f" (before: {baseline[name]['ratio']:.2f}:1)" if baseline else ""
                    print(f"{width}px {name}: {ratio:.2f}:1, minimum {minimum:.1f}:1{before}", flush=True)
                    if ratio < minimum:
                        failures.append(f"{width}px {name}: {ratio:.3f} < {minimum}")
                if args.baseline_root:
                    old_dark = run(browser, args.baseline_root, width, "dark")
                    new_dark = run(browser, args.root, width, "dark")
                    for name in new_dark:
                        if new_dark[name]["colors"] != old_dark[name]["colors"]:
                            failures.append(f"{width}px dark theme color changed at {name}")
                    print(f"{width}px dark theme: compared {len(new_dark)} colors/states", flush=True)
    assert not failures, "\n".join(failures)


if __name__ == "__main__":
    main()
