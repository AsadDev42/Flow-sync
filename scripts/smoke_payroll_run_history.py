"""Verify payroll run history with fictional records in a disposable browser."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright

from smoke_operations import Handler, open_demo
from smoke_operations_roles import set_demo_role


def seed_history(page):
    page.evaluate("""() => {
      const key = "flowsync_local_db_v1";
      const data = JSON.parse(localStorage.getItem(key));
      const workspace_id = data.workspaces[0].id;
      const date = (value) => value.toString().padStart(2, "0");
      data.payroll_runs = Array.from({length: 27}, (_, n) => {
        const year = 2024 + Math.floor(n / 12);
        const month = n % 12 + 1;
        const period_start = [year, date(month), "01"].join("-");
        const period_end = [year, date(month), "28"].join("-");
        const period_label = new Date(year, month - 1, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" });
        return { id: "history-fixture-" + n, workspace_id, period_start, period_end, period_label,
          status: ["paid", "finalised", "draft"][n % 3], currency: "PKR",
          working_days: 22, overtime_enabled: false, overtime_multiplier: 1,
          total_gross: 500, total_deductions: 0, total_net: 500, headcount: 1,
          status_history: [] };
      });
      localStorage.setItem(key, JSON.stringify(data));
    }""")


def check_history(page, base, theme):
    open_demo(page, base, "payroll")
    tab = page.get_by_role("tab", name="Payroll Runs", exact=True)
    tab.click()
    expect(page.get_by_text("No payroll runs yet", exact=True)).to_be_visible()
    seed_history(page)
    if page.locator("html").evaluate("(node) => node.classList.contains('dark')") != (theme == "dark"):
        page.get_by_role("button", name=f"Switch to {theme} theme", exact=True).click()
    page.reload()
    tab.click()
    assert page.locator("html").evaluate("(node) => node.classList.contains('dark')") == (theme == "dark")
    runs = page.get_by_role("list", name="Payroll runs", exact=True)
    expect(runs.get_by_role("listitem")).to_have_count(25)
    expect(runs.get_by_role("listitem").first).to_contain_text("March 2026")
    page.get_by_role("button", name="Next", exact=True).click()
    expect(runs.get_by_role("listitem")).to_have_count(2)
    expect(runs.get_by_role("listitem").last).to_contain_text("January 2024")
    year = page.get_by_label("Payroll year")
    month = page.get_by_label("Payroll month")
    status = page.get_by_label("Run status")
    year.select_option("2025")
    month.select_option("01")
    status.select_option("paid")
    expect(runs.get_by_role("listitem")).to_have_count(1)
    expect(page.get_by_text("1 run matching · 0 draft · 0 awaiting payment · 1 paid", exact=True)).to_be_visible()
    runs.get_by_role("button", name="January 2025", exact=False).click()
    expect(page.get_by_role("heading", name="January 2025", exact=True)).to_be_visible()
    page.get_by_role("button", name="← All runs", exact=True).click()
    expect(year).to_have_value("2025")
    expect(month).to_have_value("01")
    expect(status).to_have_value("paid")
    status.select_option("draft")
    expect(page.get_by_text("No payroll runs match these filters", exact=True)).to_be_visible()
    page.get_by_role("button", name="Clear filters", exact=True).click()
    expect(page.get_by_text("27 runs · 9 draft · 9 awaiting payment · 9 paid", exact=True)).to_be_visible()
    for text in ("Draft", "Finalised", "Paid"):
        ratio = runs.get_by_text(text, exact=True).first.evaluate("""(node) => {
          const style = getComputedStyle(node);
          const canvas = document.createElement("canvas");
          canvas.width = canvas.height = 1;
          const ctx = canvas.getContext("2d", { willReadFrequently: true });
          const luminance = (color) => {
            ctx.clearRect(0, 0, 1, 1);
            ctx.fillStyle = color;
            ctx.fillRect(0, 0, 1, 1);
            const channels = [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3).map((value) => {
              value /= 255;
              return value < 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
            });
            return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
          };
          const colors = [luminance(style.color), luminance(style.backgroundColor)].sort((a, b) => b - a);
          return (colors[0] + 0.05) / (colors[1] + 0.05);
        }""")
        assert ratio >= 4.5, (theme, text, ratio)
    assert page.evaluate("document.documentElement.scrollWidth === innerWidth")
    print(f"{page.viewport_size['width']}px {theme}: history, filters, detail/back, pagination and layout passed", flush=True)


def main():
    options = argparse.ArgumentParser()
    options.add_argument("--root", required=True, type=Path)
    options.add_argument("--chromium")
    args = options.parse_args()
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root))
    Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{server.server_port}/Flow-sync/#/"
    try:
        with sync_playwright() as play, play.chromium.launch(executable_path=args.chromium) as browser:
            for width in (390, 1440):
                for theme in ("light", "dark"):
                    page = browser.new_page(viewport={"width": width, "height": 850}, color_scheme="light")
                    try:
                        check_history(page, base, theme)
                    finally:
                        page.close()
                for role in ("Member", "Manager", "Admin"):
                    page = browser.new_page(viewport={"width": width, "height": 850})
                    try:
                        set_demo_role(page, base, role)
                        open_demo(page, base, "payroll")
                        tab = page.get_by_role("tab", name="Payroll Runs", exact=True)
                        expect(tab).to_have_count(int(role == "Admin"))
                        if role == "Admin":
                            tab.click()
                            expect(page.get_by_role("heading", name="Payroll run history", exact=True)).to_be_visible()
                        print(f"{width}px {role}: payroll history access passed", flush=True)
                    finally:
                        page.close()
    finally:
        server.shutdown()


if __name__ == "__main__":
    main()
