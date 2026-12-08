"""Check coherent chat rail layout, counts and existing actions at narrow widths."""
import argparse
import re
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from smoke_theme_toggle import set_theme
from smoke_workflows import Handler


def seed_unread(page):
    return page.evaluate("""() => {
      const key = "flowsync_local_db_v1";
      const db = JSON.parse(localStorage.getItem(key));
      const me = "usr_asad_01";
      const workspace = "ws_flowsync_main";
      db.channels = [];
      db.channel_members = [];
      db.messages = [];
      const peers = db.profiles.filter(({id}) => id !== me).slice(0, 7);
      while (peers.length < 7) {
        const id = "rail-person-" + peers.length;
        const profile = {id, name: "Sample teammate " + peers.length, status: "Online"};
        peers.push(profile);
        db.profiles.push(profile);
        db.workspace_members.push({workspace_id: workspace, user_id: id, status: "Active", role: "Member"});
      }
      for (const [index, peer] of peers.entries()) {
        for (const kind of ["channel", "dm"]) {
          const id = `rail-${kind}-${index}`;
          const direct = kind === "dm";
          db.channels.push({id, name: id, workspace_id: workspace, is_direct: direct, is_private: direct});
          if (direct) for (const user_id of [me, peer.id]) db.channel_members.push({channel_id: id, workspace_id: workspace, user_id});
          db.messages.push({id: `${id}-message`, channel_id: id, user_id: peer.id, message_type: "text",
            content: "Sample unread for sidebar layout", created_at: "2021-01-01T08:00:00.000Z"});
        }
      }
      localStorage.setItem(key, JSON.stringify(db));
      const savedKey = "flowsync:chat-later:" + JSON.stringify([workspace, me, "channel"]);
      localStorage.setItem(savedKey, JSON.stringify([{conversationId: "rail-channel-0", messageId: "rail-channel-0-message"}]));
      return peers[0].name;
    }""")


def check_rail(page, role, title, link):
    rail = page.get_by_role("complementary", name=role)
    heading = rail.get_by_role("heading", name=title, level=1)
    switch = rail.get_by_role("link", name=link, exact=True)
    expect(heading).to_be_visible()
    expect(switch).to_be_visible()
    views = rail.get_by_role("navigation", name="Chat views", exact=True)
    expect(views.get_by_role("link")).to_have_count(2)
    expect(views.locator('[aria-current="page"]')).to_have_text("Channels" if title == "Channels" else "Direct messages")
    assert views.bounding_box()["y"] >= heading.bounding_box()["y"] + heading.bounding_box()["height"]
    assert views.evaluate("el => el.scrollWidth <= el.clientWidth")
    filters = rail.get_by_role("group", name="Conversation filters")
    actions = rail.get_by_role("group", name="Chat tools")
    all_filter = filters.get_by_role("button", name="All", exact=True)
    unread = filters.get_by_role("button", name=re.compile(r"^Unread ?7$"))
    catchup = actions.get_by_role("button", name="Chat Catch-up", exact=True)
    later = actions.get_by_role("button", name=re.compile(r"^Later ?1$"))
    expect(catchup).to_have_text("Catch-up")
    expect(later).to_be_visible()
    expect(unread).to_be_visible()
    rows = [item.bounding_box() for item in (all_filter, unread, catchup, later)]
    assert abs(rows[0]["y"] - rows[1]["y"]) < 1 and abs(rows[2]["y"] - rows[3]["y"]) < 1, rows
    assert rows[2]["y"] > rows[0]["y"] + rows[0]["height"], rows
    assert abs(rows[2]["width"] - rows[3]["width"]) < 1, rows
    assert actions.evaluate("el => el.scrollWidth <= el.clientWidth")
    assert rail.evaluate("el => el.scrollWidth <= el.clientWidth")

    unread.focus()
    unread.press("Enter")
    expect(unread).to_have_attribute("aria-pressed", "true")
    all_filter.click()
    expect(all_filter).to_have_attribute("aria-pressed", "true")

    catchup.click()
    expect(page.get_by_role("dialog", name="Chat Catch-up", exact=True)).to_be_visible()
    page.keyboard.press("Escape")
    later.click()
    saved = page.get_by_role("dialog", name="Saved for later", exact=True)
    expect(saved.get_by_role("button", name="Open saved message", exact=False)).to_be_visible()
    page.keyboard.press("Escape")


def exercise(browser, base, width, screenshots):
    with browser.new_context(viewport={"width": width, "height": 850}, reduced_motion="reduce") as context:
        page = context.new_page()
        page.set_default_timeout(12000)
        page.goto(base + "channels")
        expect(page.get_by_role("button", name="Chat Catch-up", exact=True)).to_be_visible()
        seed_unread(page)
        page.reload()
        for scheme in ["Light", "Dark"]:
            set_theme(page, scheme)
            check_rail(page, "Channel list", "Channels", "Direct messages")
            if screenshots and width == 1440:
                page.get_by_role("complementary", name="Channel list").screenshot(path=f"{screenshots}/channels-{scheme.lower()}.png")
            page.get_by_role("complementary", name="Channel list").get_by_role("link", name="Direct messages", exact=True).click()
            check_rail(page, "Conversations", "Messages", "Channels")
            page.get_by_role("complementary", name="Conversations").get_by_role("link", name="Channels", exact=True).click()
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        print(f"{width}px: Channels and DMs, 7 unread + 1 Later, aligned controls, links, keyboard, dialogs, light and dark PASS", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", required=True)
    parser.add_argument("--chromium")
    parser.add_argument("--screenshots")
    args = parser.parse_args()
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root))
    Thread(target=server.serve_forever, daemon=True).start()
    try:
        base = f"http://127.0.0.1:{server.server_port}/Flow-sync/#/"
        with sync_playwright() as play:
            with play.chromium.launch(executable_path=args.chromium) as browser:
                for width in (320, 390, 1180, 1440):
                    exercise(browser, base, width, args.screenshots)
    finally:
        server.shutdown()
        server.server_close()
