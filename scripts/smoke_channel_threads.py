"""Demo-only channel thread round trips."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright

from smoke_workflows import Handler


def exercise(browser, base, width):
    context = browser.new_context(viewport={"width": width, "height": 840}, reduced_motion="reduce")
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.set_default_timeout(10000)
    page.goto(base + "channels")
    page.get_by_role("button", name="New channel", exact=True).click()
    page.get_by_placeholder("e.g. marketing").fill("Thread example")
    page.get_by_role("button", name="Create", exact=True).click()
    composer = page.get_by_role("textbox", name="Channel message")
    for text in ("Sample proposal to discuss", "A separate conversation"):
        composer.fill(text)
        page.get_by_role("button", name="Send channel message").click()
    first = page.locator('[id^="channel-message-"]').filter(has_text="Sample proposal to discuss")
    original = page.locator(f'#{first.get_attribute("id")}')
    original.hover()
    original.get_by_role("button", name="Message actions", exact=True).click()
    page.get_by_role("menuitem", name="Reply in thread", exact=True).click()
    drawer = page.get_by_role("dialog", name="Thread", exact=True)
    expect(drawer.get_by_role("article", name="Original message")).to_contain_text("Sample proposal to discuss")
    expect(drawer.get_by_text("A separate conversation")).to_have_count(0)
    expect(drawer.get_by_text("No replies yet", exact=True)).to_be_visible()
    expect(drawer.get_by_role("button", name="Send reply", exact=True)).to_be_disabled()
    drawer.get_by_role("textbox", name="Reply", exact=True).fill("Confirmed thread feedback")
    drawer.get_by_role("button", name="Send reply", exact=True).click()
    expect(drawer.get_by_role("region", name="Replies")).to_contain_text("Confirmed thread feedback")
    assert drawer.evaluate("node => node.getBoundingClientRect().width <= innerWidth")
    page.keyboard.press("Escape")
    expect(drawer).not_to_be_visible()
    expect(original.get_by_role("button", name="1 reply", exact=True)).to_be_visible()
    page.reload()
    original.get_by_role("button", name="1 reply", exact=True).click()
    expect(drawer.get_by_text("Confirmed thread feedback", exact=True)).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    drawer.get_by_role("button", name="Close", exact=True).click()
    original.hover()
    expect(original.get_by_role("button", name="Reply in channel", exact=True)).to_be_visible()
    expect(original).to_contain_text("Sample proposal to discuss")
    original_channel = page.url
    # Insert a second disposable demo workspace, then switch via actual navigation.
    page.evaluate("""() => {
      const storageKey = "flowsync_local_db_v1";
      const db = JSON.parse(localStorage.getItem(storageKey));
      const profile = JSON.parse(localStorage.getItem("oneflow_userProfile"));
      db.workspaces.push({ id: "ws_channel_test_scope", name: "Separate scope", created_by: profile.id });
      db.workspace_members.push({
        workspace_id: "ws_channel_test_scope", user_id: profile.id, status: "Active", role: "Super Admin",
      });
      localStorage.setItem(storageKey, JSON.stringify(db));
    }""")
    page.reload()
    expect(original).to_be_visible()
    nav = page.get_by_role("button", name="Open workspace navigation", exact=True)
    if nav.is_visible():
        nav.click()
    page.get_by_role("button", name="Switch workspace: FlowSync Workspace", exact=True).click()
    page.get_by_role("button", name="Separate scope", exact=True).click()
    current = page.get_by_role("button", name="Switch workspace: Separate scope", exact=True)
    expect(current).to_be_visible()
    current.click()
    selected = page.get_by_role("button", name="Separate scope", exact=True)
    expect(selected).to_have_attribute("aria-current", "true")
    selected.press("Escape")
    if page.get_by_role("dialog", name="Workspace navigation").is_visible():
        page.keyboard.press("Escape")
        expect(page.get_by_role("dialog", name="Workspace navigation")).not_to_be_visible()
    page.goto(original_channel)
    expect(page.get_by_role("button", name="New channel", exact=True)).to_be_visible()
    expect(page.get_by_text("Sample proposal to discuss", exact=True)).to_have_count(0)
    expect(page.get_by_text("Confirmed thread feedback", exact=True)).to_have_count(0)
    expect(drawer).to_have_count(0)
    assert not errors, errors
    print(f"{width}px: channel thread open, send, reply grouping, reload, keyboard Close, existing reply, and workspace scope PASS", flush=True)
    context.close()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", required=True)
    parser.add_argument("--chromium")
    args = parser.parse_args()
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root))
    Thread(target=server.serve_forever, daemon=True).start()
    try:
        base = f"http://127.0.0.1:{server.server_port}/Flow-sync/#/"
        with sync_playwright() as play:
            browser = play.chromium.launch(executable_path=args.chromium)
            for width in (320, 1024):
                exercise(browser, base, width)
            browser.close()
    finally:
        server.shutdown()


if __name__ == "__main__":
    main()
