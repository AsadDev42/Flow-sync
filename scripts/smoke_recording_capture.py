"""Record generated media in Chromium, never the host's physical camera or mic."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import re

from playwright.sync_api import expect, sync_playwright
from smoke_operations import Handler


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", required=True, type=Path)
    parser.add_argument("--chromium")
    args = parser.parse_args()
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root))
    Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{server.server_port}/Flow-sync/#/"
    try:
        with sync_playwright() as p, p.chromium.launch(
            executable_path=args.chromium,
            args=["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"],
        ) as browser, browser.new_context(permissions=["camera", "microphone"], accept_downloads=True) as context:
            page = context.new_page()
            page.goto(base + "video-recording")
            page.get_by_role("button", name="Record Screen", exact=True).click()
            page.get_by_role("button", name="Camera", exact=True).click()
            expect(page.get_by_text("Recording...", exact=True)).to_be_visible()
            expect(page.get_by_text("00:01", exact=True)).to_be_visible()
            page.get_by_role("button", name="Stop recording", exact=True).click()
            expect(page.get_by_text("Recording preview", exact=True)).to_be_visible()
            expect(page.get_by_text("Recording saved successfully", exact=True)).to_be_visible()
            title = page.get_by_role("heading", name=re.compile(r"Screen_Recording_\d+\.webm"))
            expect(title).to_be_visible()
            with page.expect_download() as result:
                page.get_by_role("button", name="Download", exact=True).first.click()
            assert result.value.suggested_filename.endswith(".webm")
            page.reload()
            expect(title).to_be_visible()
            print("Generated browser video: capture, save, download and reload PASS", flush=True)
    finally:
        server.shutdown()


if __name__ == "__main__":
    main()
