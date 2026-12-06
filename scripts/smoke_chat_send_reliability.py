"""Slow-write browser regression; uses the isolated Vite local-demo dev fixture."""
import argparse
from playwright.sync_api import expect, sync_playwright
from smoke_chat_sidebar import seed_unread


def exercise(browser, base, width, kind):
    with browser.new_context(viewport={"width": width, "height": 850}, reduced_motion="reduce") as context:
        page = context.new_page()
        page.set_default_timeout(12000)
        path, param, composer_label, send_label = (
            ("channels", "channel", "Channel message", "Send channel message")
            if kind == "channel" else ("messages", "chat", "Message", "Send direct message")
        )
        first, second = f"rail-{kind}-0", f"rail-{kind}-1"
        page.goto(f"{base}{path}")
        expect(page.get_by_role("button", name="Chat Catch-up", exact=True)).to_be_visible()
        seed_unread(page)
        page.reload()
        page.evaluate("""async () => {
            const { db } = await import('/src/lib/db.ts');
            const create = db.messages.create;
            const pending = [];
            let attempts = 0;
            db.messages.create = row => {
                attempts++;
                return new Promise((resolve, reject) => pending.push({
                    release: () => create(row).then(resolve, reject),
                    fail: () => reject(new Error("Test: reconnect and retry")),
                }));
            };
            window.composerTest = {
                attempts: () => attempts,
                release: () => pending.shift().release(),
                fail: () => pending.shift().fail(),
            };
        }""")
        composer = page.get_by_role("textbox", name=composer_label, exact=True)
        send = page.get_by_role("button", name=send_label, exact=True)

        def open_chat(chat_id):
            page.evaluate("hash => { location.hash = hash; }", f"#/{path}?{param}={chat_id}")
            name = chat_id if kind == "channel" else page.evaluate("""id => {
                const data = JSON.parse(localStorage.getItem("flowsync_local_db_v1"));
                const peer = data.channel_members.find(row => row.channel_id === id && row.user_id !== "usr_asad_01");
                return data.profiles.find(profile => profile.id === peer.user_id).name;
            }""", chat_id)
            marker = "#" if kind == "channel" else ""
            expect(composer).to_have_attribute("placeholder", f"Message {marker}{name}...")

        def saved(content):
            return page.evaluate("""text => JSON.parse(localStorage.getItem("flowsync_local_db_v1"))
                .messages.filter(row => row.content === text).map(row => row.channel_id)""", content)

        open_chat(first)
        composer.fill("Original delayed send")
        send.click()
        composer.press("Enter")
        composer.press("Enter")
        expect(send).to_be_disabled()
        assert page.evaluate("composerTest.attempts()") == 1
        assert saved("Original delayed send") == []
        composer.fill("Later text in first chat")
        open_chat(second)
        expect(composer).to_have_value("")
        composer.fill("Draft in second chat")
        page.evaluate("composerTest.release()")
        expect(composer).to_have_value("Draft in second chat")
        assert saved("Original delayed send") == [first]
        assert saved("Later text in first chat") == []
        open_chat(first)
        expect(composer).to_have_value("Later text in first chat")
        expect(page.get_by_text("Original delayed send", exact=True)).to_be_visible()

        composer.press("Enter")
        page.evaluate("composerTest.fail()")
        expect(page.get_by_text("Failed to send message: Test: reconnect and retry")).to_be_visible()
        expect(composer).to_have_value("Later text in first chat")
        expect(send).to_be_enabled()
        assert saved("Later text in first chat") == []
        send.click()
        page.evaluate("composerTest.release()")
        expect(composer).to_have_value("")
        assert saved("Later text in first chat") == [first]
        assert page.evaluate("composerTest.attempts()") == 3
        open_chat(second)
        expect(composer).to_have_value("Draft in second chat")
        assert saved("Draft in second chat") == []
        print(f"{width}px {kind}: delayed send, duplicate Enter, both drafts, rejection and retry PASS", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base", default="http://127.0.0.1:4187/#/")
    parser.add_argument("--chromium")
    args = parser.parse_args()
    with sync_playwright() as play, play.chromium.launch(executable_path=args.chromium) as browser:
        for width in (390, 1440):
            for kind in ("channel", "dm"):
                exercise(browser, args.base, width, kind)
