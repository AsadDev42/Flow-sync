"""Demo-only message-to-task round trips and provenance isolation."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread
from urllib.parse import parse_qs

from playwright.sync_api import expect, sync_playwright

from smoke_workflows import Handler


def open_conversion(page, row):
    row.hover()
    row.get_by_role("button", name="Message actions", exact=True).click()
    page.get_by_role("menuitem", name="Create task", exact=True).click()
    return page.get_by_role("dialog", name="Create task from message", exact=True)



def check_file_attachment_entry(page, chat):
    page.get_by_role("button", name="Files", exact=True).click()
    with page.expect_file_chooser() as chooser:
        page.get_by_role("button", name="Attach to message", exact=True).click()
    source = {"name": f"{chat}-draft-fixture.txt", "mimeType": "text/plain", "buffer": b"Demo only"}
    chooser.value.set_files(source)
    expect(page.get_by_text(source["name"], exact=False)).to_be_visible()
    row = '[id^="channel-message-"]' if chat == "channel" else '[id^="dm-"]'
    expect(page.locator(row).filter(has_text=source["name"])).to_have_count(0)
    page.get_by_role("button", name="Send channel message" if chat == "channel" else "Send direct message", exact=True).click()
    expect(page.locator(row).filter(has_text=source["name"])).to_be_visible()
    page.get_by_role("button", name="Files", exact=True).click()
    expect(page.get_by_role("link", name=source["name"], exact=False)).to_be_visible()
    page.get_by_role("button", name="Chat", exact=True).click()


def check_workspace_task_entry(page, base):
    return_url = page.url
    page.get_by_role("button", name="Tasks", exact=True).click()
    expect(page.get_by_role("heading", name="Workspace tasks", exact=True)).to_be_visible()
    page.get_by_role("link", name="Create Task", exact=True).click()
    dialog = page.get_by_role("dialog", name="Create New Task", exact=True)
    expect(dialog).to_be_visible()
    assert "/Flow-sync/#/tasks?new=1" in page.url
    dialog.get_by_role("button", name="Cancel", exact=True).click()
    expect(dialog).not_to_be_visible()
    expect(page.get_by_role("combobox", name="Filter by due date")).to_have_value("all")
    page.get_by_role("combobox", name="Filter by due date").select_option("without-date")
    page.reload()
    expect(page.get_by_role("combobox", name="Filter by due date")).to_have_value("without-date")
    page.goto(return_url)


def exercise(browser, base, width):
    context = browser.new_context(viewport={"width": width, "height": 852}, reduced_motion="reduce")
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.set_default_timeout(10000)
    page.goto(base + "channels")
    page.get_by_role("button", name="New channel", exact=True).click()
    page.get_by_placeholder("e.g. marketing").fill("Sample handoffs")
    page.get_by_role("button", name="Create", exact=True).click()
    expect(page.get_by_role("heading", name="sample-handoffs", exact=True)).to_be_visible()
    channel_id = parse_qs(page.url.split("?", 1)[1])["channel"][0]
    # Confirm new public channels have explicit visibility metadata.
    page.evaluate("""id => {
      const db = JSON.parse(localStorage.getItem("flowsync_local_db_v1"));
      const channel = db.channels.find((row) => row.id === id);
      if (channel.is_private !== false || channel.is_direct !== false) {
        throw new Error("Public channel creation did not persist explicit visibility metadata");
      }
      const member = db.profiles.find((row) => row.id === "usr_sarah_02");
      if (member && !db.workspace_members.some((row) => row.workspace_id === channel.workspace_id && row.user_id === member.id && row.status === "Active")) {
        db.workspace_members.push({
          id: "member-smoke-qa", workspace_id: channel.workspace_id,
          user_id: member.id, role: "Member", status: "Active", profiles: member,
        });
      }
      localStorage.setItem("flowsync_local_db_v1", JSON.stringify(db));
    }""", channel_id)
    page.reload()
    composer = page.get_by_role("textbox", name="Channel message")
    composer.fill("Public smoke message, not a task title")
    page.get_by_role("button", name="Send channel message").click()
    public_row = page.locator('[id^="channel-message-"]').filter(has_text="Public smoke message, not a task title")
    dialog = open_conversion(page, public_row)
    expect(dialog.get_by_label("Task title")).to_have_value("")
    dialog.get_by_label("Task title").fill("Public follow-up")
    dialog.get_by_label("Project").select_option(index=1)
    dialog.get_by_label("Assignee (optional)").select_option(value="usr_sarah_02")
    dialog.get_by_role("button", name="Create task", exact=True).click()
    detail = page.get_by_role("dialog", name="Public follow-up", exact=True)
    expect(detail.get_by_role("button", name="View source message", exact=True)).to_be_visible()
    task_path = page.url.split("#", 1)[1]
    notices = page.evaluate("""link => {
      const db = JSON.parse(localStorage.getItem("flowsync_local_db_v1"));
      return db.notifications.filter(row => row.link === link);
    }""", task_path)
    assert len(notices) == 1, notices
    notice = notices[0]
    assert notice["type"] == "task" and notice["user_id"] == "usr_sarah_02", notice
    assert notice["content"] == "Public follow-up" and not notice["is_read"], notice
    assert "Public smoke message" not in str(notice) and channel_id not in str(notice), notice
    page.reload()
    detail.get_by_role("button", name="View source message", exact=True).click()
    expect(public_row).to_be_visible()
    assert parse_qs(page.url.split("?", 1)[1]).get("msg"), page.url
    check_workspace_task_entry(page, base)
    check_file_attachment_entry(page, "channel")

    page.goto(base + "messages")
    page.get_by_role("button", name="New direct message", exact=True).click()
    conversation = page.get_by_role("dialog", name="New Direct Message", exact=True)
    conversation.locator("select").select_option(index=1)
    conversation.get_by_role("button", name="Start Conversation").click()
    composer = page.get_by_role("textbox", name="Message", exact=True)
    composer.fill("Private smoke message body that must stay private")
    composer.press("Enter")
    private_row = page.locator('[id^="dm-"]').filter(has_text="Private smoke message body that must stay private")
    dialog = open_conversion(page, private_row)
    expect(dialog.get_by_text("This private source link stays in this browser tab.", exact=False)).to_be_visible()
    expect(dialog.get_by_label("Task title")).to_have_value("")
    dialog.get_by_label("Task title").fill("Private follow-up")
    dialog.get_by_label("Project").select_option(index=1)
    dialog.get_by_role("button", name="Create task", exact=True).click()
    detail = page.get_by_role("dialog", name="Private follow-up", exact=True)
    expect(detail.get_by_text("Private link · this tab only", exact=True)).to_be_visible()
    expect(detail.get_by_text("Private smoke message body that must stay private", exact=True)).to_have_count(0)
    task_url = page.url
    task_id = parse_qs(task_url.split("?", 1)[1])["task"][0]
    stored_task = page.evaluate(
        """taskId => {
          for (const value of Object.values(localStorage)) {
            try {
              const parsed = JSON.parse(value);
              if (Array.isArray(parsed?.tasks)) {
                const task = parsed.tasks.find((row) => row.id === taskId);
                if (task) return task;
              }
            } catch {}
          }
          return null;
        }""", task_id)
    assert stored_task and not stored_task.get("source_channel_message"), stored_task
    assert "Private smoke message body" not in str(stored_task), stored_task
    assert not page.evaluate("""link => JSON.parse(localStorage.getItem("flowsync_local_db_v1"))
      .notifications.some(row => row.link === link)""", task_url.split("#", 1)[1])

    isolated_tab = context.new_page()
    isolated_tab.goto(task_url)
    isolated_detail = isolated_tab.get_by_role("dialog", name="Private follow-up", exact=True)
    expect(isolated_detail).to_be_visible()
    expect(isolated_detail.get_by_role("button", name="View source message", exact=True)).to_have_count(0)
    isolated_tab.close()

    page.reload()
    detail.get_by_role("button", name="View source message", exact=True).click()
    expect(private_row).to_be_visible()
    assert parse_qs(page.url.split("?", 1)[1]).get("msg"), page.url
    check_workspace_task_entry(page, base)
    check_file_attachment_entry(page, "dm")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert not errors, errors
    print(f"{width}px: public and DM hand-offs, reload, source navigation, one scoped assignment alert and private link isolation PASS", flush=True)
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
            for width in (390, 1440):
                exercise(browser, base, width)
            browser.close()
    finally:
        server.shutdown()


if __name__ == "__main__":
    main()
