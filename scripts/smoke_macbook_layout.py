"""Check logical MacBook window sizes and a narrower zoom-like viewport."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from smoke_workflows import Handler


VIEWPORTS = ((1100, 680), (1280, 680), (1440, 780), (1470, 825), (1512, 850), (1728, 990))


def shell_measurements(page):
    return page.evaluate("""() => {
      const sidebar = document.getElementById('desktop-workspace-sidebar');
      const rail = sidebar.querySelector('[aria-label="Workspace areas"]');
      const panel = sidebar.querySelector('.workspace-shell-panel');
      const sidebarToolbar = sidebar.querySelector('.workspace-shell-toolbar');
      const switcher = sidebar.querySelector('button[aria-label^="Switch workspace:"]');
      const create = sidebar.querySelector('button[aria-label="Create in workspace"]');
      const header = document.querySelector('main > header.workspace-content-toolbar');
      const search = header.querySelector('button[aria-label="Search workspace"]');
      const account = header.querySelector('button[aria-label="Account menu"]');
      const actions = [...account.parentElement.children];
      const main = document.getElementById('workspace-main-content');
      const rect = el => el.getBoundingClientRect();
      const inside = (inner, outer, margin = 1) =>
        inner.left >= outer.left - margin && inner.right <= outer.right + margin &&
        inner.top >= outer.top - margin && inner.bottom <= outer.bottom + margin;
      const lineBoxes = node => {
        const range = document.createRange();
        range.selectNodeContents(node);
        return [...range.getClientRects()];
      };
      const rowLabelsFit = [...panel.querySelectorAll('.workspace-shell-row')]
        .every(row => {
          const label = row.querySelector('span');
          return lineBoxes(label).every(box => inside(box, rect(label)) && inside(box, rect(row)));
        });
      const railItemsFit = [...rail.querySelectorAll('a')]
        .every(link => lineBoxes(link.lastElementChild).every(box => inside(box, rect(link)) && inside(box, rect(rail))));
      const searchBox = rect(search);
      const headerBox = rect(header);
      return {
        viewport: [innerWidth, innerHeight],
        documentOverflow: document.documentElement.scrollWidth - innerWidth,
        dashboardOverflow: main.scrollWidth - main.clientWidth,
        headerOverflow: header.scrollWidth - header.clientWidth,
        toolbarBottomDelta: Math.abs(rect(sidebarToolbar).bottom - headerBox.bottom),
        sidebarWidth: rect(sidebar).width,
        panelWidth: rect(panel).width,
        mainWidth: main.clientWidth,
        railWidth: rect(rail).width,
        rowLabelsFit,
        railItemsFit,
        switcherFits: inside(rect(switcher), rect(sidebar)),
        createFits: inside(rect(create), rect(panel)),
        searchFits: inside(searchBox, headerBox),
        searchWidth: searchBox.width,
        searchCenterError: Math.abs((searchBox.left + searchBox.right - headerBox.left - headerBox.right) / 2),
        searchActionGap: Math.min(...actions.map(action => rect(action).left)) - searchBox.right,
        actionsFit: actions.every(action => inside(rect(action), headerBox)),
        actionsSeparated: actions.slice(1).every((action, index) => rect(action).left >= rect(actions[index]).right),
      };
    }""")


def widget_measurements(page, title, action):
    heading = page.get_by_role("heading", name=title, exact=True)
    widget_header = heading.locator("..")
    control = widget_header.get_by_role("link", name=action, exact=True)
    expect(control).to_be_visible()
    return control.evaluate("""link => {
      const header = link.parentElement;
      const card = header.parentElement.getBoundingClientRect();
      const title = header.querySelector('h2 span');
      const titleRect = title.getBoundingClientRect();
      const linkRect = link.getBoundingClientRect();
      const textBoxes = node => {
        const range = document.createRange();
        range.selectNodeContents(node);
        return [...range.getClientRects()];
      };
      const inCard = box => box.left >= card.left - 1 && box.right <= card.right + 1 &&
        box.top >= card.top - 1 && box.bottom <= card.bottom + 1;
      return {
        contained: [titleRect, linkRect, ...textBoxes(title), ...textBoxes(link)].every(inCard),
        separated: linkRect.left >= titleRect.right - 1 || linkRect.top >= titleRect.bottom - 1,
        overflow: header.scrollWidth - header.clientWidth,
      };
    }""")


def exercise(page, base, width, height):
    page.goto(base + "dashboard")
    sidebar = page.locator("#desktop-workspace-sidebar")
    rail = sidebar.get_by_role("navigation", name="Workspace areas")
    rows = sidebar.get_by_role("navigation", name="Workspace pages")
    overview = rows.get_by_role("link", name="Overview", exact=True)
    project = rows.get_by_role("link", name="Project hub", exact=True)
    search = page.get_by_role("button", name="Search workspace", exact=True)
    expect(overview).to_have_attribute("aria-current", "page")
    expect(project).to_be_visible()
    expect(search.get_by_text("Search workspace", exact=True)).to_be_visible()
    expect(rail.get_by_role("link", name="Settings", exact=True)).to_be_in_viewport(ratio=1)
    expect(page.get_by_role("button", name="Account menu", exact=True)).to_be_visible()
    expect(page.get_by_role("heading", name="Project Health", exact=True)).to_be_visible()
    metrics = shell_measurements(page)
    assert metrics["viewport"] == [width, height], metrics
    assert all(metrics[key] <= 1 for key in ("documentOverflow", "dashboardOverflow", "headerOverflow")), metrics
    assert abs(metrics["railWidth"] - 58) <= 1 and 215 <= metrics["panelWidth"] <= 254, metrics
    assert metrics["mainWidth"] >= width - 320 and metrics["toolbarBottomDelta"] <= 1, metrics
    assert all(metrics[key] for key in (
        "rowLabelsFit", "railItemsFit", "switcherFits", "createFits",
        "searchFits", "actionsFit", "actionsSeparated",
    )), metrics
    assert metrics["searchActionGap"] >= 2 and metrics["searchCenterError"] <= 3, metrics
    assert (260 if width < 1280 else 320) <= metrics["searchWidth"] <= 440, metrics

    for title, action in (("Team Workload", "Team directory"), ("Project Health", "All projects")):
        bounds = widget_measurements(page, title, action)
        assert bounds["contained"] and bounds["separated"] and bounds["overflow"] <= 1, (title, bounds)

    project.click()
    expect(page).to_have_url(base + "projects")
    expect(project).to_have_attribute("aria-current", "page")
    overview.click()
    expect(page).to_have_url(base + "dashboard")
    rail.get_by_role("link", name="Organize", exact=True).click()
    expect(page).to_have_url(base + "calendar")
    expect(rows.get_by_role("link", name="Calendar", exact=True)).to_have_attribute("aria-current", "page")
    expect(rows.get_by_role("link", name="Files", exact=True)).to_be_visible()
    print(
        f"{width}×{height}: {metrics['sidebarWidth']:.0f}px sidebar, {metrics['panelWidth']:.0f}px menu, "
        f"{metrics['searchWidth']:.0f}px search, {metrics['searchActionGap']:.0f}px action clearance; "
        f"{metrics['toolbarBottomDelta']:.1f}px toolbar misalignment; dashboard cards and core routes PASS",
        flush=True,
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", required=True)
    parser.add_argument("--browser", "--engine", choices=("chromium", "webkit"), default="chromium")
    parser.add_argument("--executable", "--chromium", help="Optional browser executable for the selected engine.")
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{server.server_port}/Flow-sync/#/"
        with sync_playwright() as playwright, getattr(playwright, args.browser).launch(executable_path=args.executable) as browser:
            for width, height in VIEWPORTS:
                with browser.new_context(viewport={"width": width, "height": height}, reduced_motion="reduce") as context:
                    exercise(context.new_page(), base, width, height)
