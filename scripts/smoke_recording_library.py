"""Demo-only browser QA for uploaded MP4 recording and share-link flows."""
import argparse
import re
import subprocess
import tempfile
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright
from smoke_operations import Handler


def check(page, base, clip, width):
    page.goto(base + "files")
    expect(page.get_by_role("textbox", name="Search files")).to_be_visible()
    page.locator('input[type="file"]').set_input_files(str(clip))
    expect(page.get_by_text("File uploaded successfully", exact=True)).to_be_visible()
    page.goto(base + "video-recording")
    expect(page.get_by_role("heading", name=clip.name)).to_be_visible()
    search = page.get_by_role("textbox", name="Search recordings")
    search.fill("not-a-real-file")
    expect(page.get_by_role("heading", name="No recordings match your search")).to_be_visible()
    expect(page.get_by_role("button", name="Start First Recording")).to_have_count(0)
    page.get_by_role("button", name="Clear search").click()
    expect(search).to_have_value("")
    play = page.get_by_role("button", name=f"Play {clip.name}")
    expect(play).to_be_enabled()
    if width < 768:
        assert play.evaluate("(el) => getComputedStyle(el.parentElement).opacity") == "1", "touch Play not visible"
    else:
        play.focus()
        expect(play.locator("..")).to_have_css("opacity", "1")
    play.click()
    dialog = page.get_by_role("dialog", name=clip.name)
    expect(dialog.locator("video")).to_have_attribute("src", re.compile(r"^blob:"))
    page.wait_for_function("document.querySelector('[role=dialog] video')?.readyState >= 1")
    dialog.get_by_role("button", name="Close").click()
    with page.expect_download() as downloaded:
        page.get_by_role("button", name="Download").click()
    assert downloaded.value.suggested_filename == clip.name
    page.get_by_role("button", name="Share", exact=True).click()
    share = page.get_by_role("dialog", name="Share Recording")
    share.get_by_role("button", name="Copy workspace link").click()
    expect(page.get_by_text("Workspace recording link copied")).to_be_visible()
    url = page.evaluate("navigator.clipboard.readText()")
    assert urlparse(url).fragment.startswith("/files?file="), url
    page.goto(url)
    expect(page.get_by_role("dialog", name=clip.name)).to_be_visible()
    page.get_by_role("dialog", name=clip.name).get_by_role("button", name="Close").click()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.goto(base + "video-recording")
    page.get_by_role("button", name=f"Delete {clip.name}").click()
    page.get_by_role("alertdialog").get_by_role("button", name="Cancel").click()
    expect(page.get_by_role("heading", name=clip.name)).to_be_visible()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", type=Path, required=True)
    parser.add_argument("--chromium")
    args = parser.parse_args()
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root))
    Thread(target=server.serve_forever, daemon=True).start()
    host = f"http://127.0.0.1:{server.server_port}/"
    try:
        with tempfile.TemporaryDirectory() as tmp, sync_playwright() as playwright:
            clip = Path(tmp) / "sample-clip.mp4"
            subprocess.run([
                "ffmpeg", "-v", "error", "-f", "lavfi", "-i", "color=c=blue:s=160x90:d=1",
                "-c:v", "libx264", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(clip),
            ], check=True)
            browser = playwright.chromium.launch(executable_path=args.chromium)
            for width in (390, 1440):
                page = browser.new_page(
                    viewport={"width": width, "height": 850},
                    reduced_motion="reduce",
                    has_touch=width < 768,
                    permissions=["clipboard-read", "clipboard-write"],
                )
                page.route("**/*", lambda route: route.continue_() if route.request.url.startswith(host) else route.abort())
                try:
                    check(page, host + "Flow-sync/#/", clip, width)
                    print(f"{width}px: MP4 upload, search, playback, download, workspace link, and cancel delete passed", flush=True)
                finally:
                    page.close()
            browser.close()
    finally:
        server.shutdown()
        server.server_close()


if __name__ == "__main__":
    main()
