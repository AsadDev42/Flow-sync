"""Exercise demo team invites, brand settings, integrations and assistant on Pages."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright

from smoke_workflows import Handler


def settings(page, base):
    page.goto(base + "settings")
    expect(page.get_by_text("Custom workspace addresses aren’t available.", exact=False)).to_be_visible()
    expect(page.get_by_text("OneHivePro.com/", exact=True)).to_have_count(0)
    expect(page.get_by_role("button", name="Upload Logo", exact=True)).to_be_enabled()
    page.get_by_role("tab", name="Workspace", exact=True).click()
    expect(page.get_by_role("switch", name="Custom login page unavailable")).to_be_disabled()
    page.get_by_role("tab", name="Team Directory", exact=True).click()
    invite_btn = page.get_by_role("button", name="Invite Member", exact=True)
    invite_btn.click()
    invite = page.get_by_role("dialog", name="Invite Team Member", exact=True)
    expect(invite.get_by_text("This demo sends no email.", exact=False)).to_be_visible()
    invite.get_by_label("Full Name").fill("QA Team Member")
    email = invite.get_by_label("Email Address")
    email.fill("bad")
    invite.get_by_role("button", name="Create Invite Link", exact=True).click()
    assert not email.evaluate("(input) => input.validity.valid")
    email.fill("teammembershipcoordinationnorthcampussharedinbox@example.invalid")
    email.press("Enter")

    share = page.get_by_role("dialog", name="Invite link ready", exact=True)
    share_link = share.get_by_role("textbox", name="Invite link for teammembershipcoordinationnorthcampussharedinbox@example.invalid")
    expect(share_link).to_be_visible()
    url = share_link.input_value()
    assert url.startswith(base + "join/"), url
    share.get_by_role("button", name="Copy Invite Link", exact=True).click()
    expect(share.get_by_role("status")).to_have_text("Copied")
    assert page.evaluate("navigator.clipboard.readText()") == url
    share.get_by_role("button", name="Done", exact=True).click()
    page.reload()
    search = page.get_by_role("textbox", name="Find a team member")
    team_role = page.get_by_role("combobox", name="Filter team by role")
    team_role.select_option(index=1)
    search.fill("no matching directory records")
    expect(page.get_by_text("No members match this search.", exact=True)).to_be_visible()
    reset = page.get_by_role("button", name="Clear team filters", exact=True)
    reset.focus()
    reset.press("Enter")
    expect(search).to_be_focused()
    expect(search).to_have_value("")
    expect(team_role).to_have_value("")
    search.fill("teammembershipcoordinationnorthcampussharedinbox@example.invalid")
    address = page.get_by_text("teammembershipcoordinationnorthcampussharedinbox@example.invalid", exact=True)
    expect(address).to_be_visible()
    assert address.evaluate("""element => { const range = document.createRange(); range.selectNodeContents(element); return [...range.getClientRects()].every(rect => rect.right <= innerWidth); }""")
    page.get_by_role("button", name="Manage QA Team Member", exact=True).click()
    expect(page.get_by_role("menuitem", name="Email unavailable in demo", exact=True)).to_be_disabled()
    page.get_by_role("menuitem", name="Open Invite Link", exact=True).click()
    expect(share_link).to_have_value(url)
    share.get_by_role("button", name="Done", exact=True).click()

    page.get_by_role("button", name="Manage QA Team Member", exact=True).click()
    page.get_by_role("menuitem", name="Edit Details", exact=True).click()
    edit = page.get_by_role("dialog", name="Edit Member Details", exact=True)
    edit.get_by_label("Full Name").fill("QA Team Member Edited")
    edit.get_by_role("button", name="Save Changes", exact=True).click()
    expect(page.get_by_role("button", name="Manage QA Team Member Edited", exact=True)).to_be_visible()
    invite_btn.click()
    expect(invite.get_by_label("Full Name")).to_have_value("")
    invite.get_by_label("Full Name").fill("Duplicate")
    invite.get_by_label("Email Address").fill("TEAMMEMBERSHIPCOORDINATIONNORTHCAMPUSSHAREDINBOX@example.invalid")
    invite.get_by_role("button", name="Create Invite Link", exact=True).click()
    expect(invite.get_by_role("alert")).to_have_text("This email already has a workspace member or invitation.")
    invite.get_by_role("button", name="Close", exact=True).click()
    page.get_by_role("button", name="Manage QA Team Member Edited", exact=True).click()
    expect(page.get_by_role("menuitem", name="Cancel Invitation", exact=True)).to_have_count(0)
    page.get_by_role("menuitem", name="Revoke Invitation", exact=True).click()
    page.get_by_role("button", name="Revoke Invitation", exact=True).click()
    expect(page.get_by_text("No members match this search.", exact=True)).to_be_visible()
    page.reload()
    expect(page.get_by_role("button", name="Manage QA Team Member Edited", exact=True)).to_have_count(0)
    page.get_by_role("tab", name="Roles & Permissions", exact=True).click()
    expect(page.get_by_text("These preferences do not enforce server access.", exact=False)).to_be_visible()
    page.get_by_role("tab", name="Security", exact=True).click()
    expect(page.get_by_role("button", name="Set up 2FA", exact=True)).to_be_disabled()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")


def integrations_and_assistant(page, base, width):
    page.goto(base + "integrations")
    expect(page.get_by_role("heading", name="Integrations", exact=True)).to_be_visible()
    query = page.get_by_role("searchbox", name="Search integrations")
    query.fill("not an integration")
    page.get_by_role("button", name="Clear filters", exact=True).click()
    expect(query).to_have_value("")
    expect(page.get_by_role("heading", name="Slack", exact=True)).to_be_visible()
    expect(page.get_by_role("button", name="Connect", exact=True)).to_have_count(0)
    assistant = page.get_by_role("link", name="AI Assistant", exact=False).filter(has_text="Ask about workspace")
    assistant.click()
    expect(page).to_have_url(base + "ai")
    expect(page.get_by_text("no AI model is connected yet", exact=False)).to_have_count(1)
    expect(page.get_by_role("region", name="AI chat").get_by_text("no AI model is connected yet", exact=False)).to_be_visible()
    page.get_by_role("button", name="Show overdue tasks", exact=True).click()
    log = page.get_by_role("log", name="Chat messages")
    expect(log).to_contain_text("Show overdue tasks")
    expect(log.get_by_text("Computed from workspace data · demo assistant", exact=True)).to_be_visible()
    page.reload()
    expect(log).to_contain_text("Show overdue tasks")
    if width < 1024:
        page.get_by_role("button", name="Open chat history", exact=True).click()
    history = page.get_by_role("navigation", name="Conversation history", exact=True)
    history.get_by_role("button", name="Actions for Show overdue tasks", exact=True).click()
    history.get_by_role("button", name="Rename", exact=True).click()
    rename = page.get_by_role("dialog", name="Rename chat", exact=True)
    rename.get_by_placeholder("Chat name").fill("QA work summary")
    rename.get_by_role("button", name="Save", exact=True).click()
    page.reload()
    if width < 1024:
        page.get_by_role("button", name="Open chat history", exact=True).click()
    history.get_by_role("button", name="Actions for QA work summary", exact=True).click()
    history.get_by_role("button", name="Delete", exact=True).click()
    delete = page.get_by_role("alertdialog", name="Delete this chat?", exact=True)
    delete.get_by_role("button", name="Delete", exact=True).click()
    expect(log.get_by_text("Show overdue tasks", exact=True)).to_have_count(0)
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")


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
                    with browser.new_context(viewport={"width": width, "height": 860}, reduced_motion="reduce", permissions=["clipboard-read", "clipboard-write"]) as context:
                        page = context.new_page()
                        page.set_default_timeout(5000)
                        errors = []
                        page.on("pageerror", lambda error: errors.append(str(error)))
                        settings(page, base)
                        integrations_and_assistant(page, base, width)
                        assert not errors, errors
                        print(f"{width}px Settings, invites, access copy, catalogue and assistant history PASS", flush=True)


if __name__ == "__main__":
    main()
