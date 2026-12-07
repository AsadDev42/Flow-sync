"""Verify channel voice notes via actual Chromium MediaRecorder and fake audio input."""
import argparse
import re
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from smoke_workflows import Handler


def exercise(browser, base, width, baseline=False):
    with browser.new_context(viewport={"width": width, "height": 850}, reduced_motion="reduce") as context:
        page = context.new_page()
        page.add_init_script("""(() => {
          const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
          navigator.mediaDevices.getUserMedia = async (...args) => {
            const stream = await original(...args);
            window.lastVoiceTestTrack = stream.getAudioTracks()[0];
            return stream;
          };
        })()""")
        page.goto(base + "channels")
        page.get_by_role("button", name="New channel").click()
        page.get_by_placeholder("e.g. marketing").fill("Voice QA")
        page.get_by_role("button", name="Create", exact=True).click()
        expect(page.get_by_role("heading", name="voice-qa", exact=True)).to_be_visible()
        composer = page.get_by_role("textbox", name="Channel message")
        if baseline:
            page.locator("button").filter(has=page.locator("svg.lucide-mic")).click()
            expect(page.get_by_text("Recording... (0:00)", exact=True)).to_be_visible()
            page.wait_for_timeout(1750)
            expect(page.get_by_text("Recording... (0:00)", exact=True)).to_be_visible()
            page.locator("button").filter(has=page.locator("svg.lucide-square")).click()
            expect(page.get_by_text("Preview (0:00)", exact=True)).to_be_visible()
            page.get_by_role("button", name="Send Voice Note").click()
            expect(page.locator("audio")).to_have_count(0)
            print(f"{width}px baseline: silent faux recording and send no-op", flush=True)
            return
        composer.fill("Keep draft while recording")
        page.get_by_role("button", name="Record voice note").click()
        expect(page.get_by_text(re.compile(r"Recording\.\.\. \(0:0[1-9]\)"))).to_be_visible(timeout=10000)
        page.get_by_role("button", name="Pause recording").click()
        expect(page.get_by_text(re.compile(r"^Paused \("))).to_be_visible()
        page.get_by_role("button", name="Resume recording").click()
        expect(page.get_by_text(re.compile(r"^Recording\.\.\. \("))).to_be_visible()
        page.get_by_role("button", name="Stop recording").click()
        expect(page.get_by_text(re.compile(r"^Preview \("))).to_be_visible()
        page.get_by_role("button", name="Play recording preview").click()
        expect(page.get_by_role("button", name="Pause recording preview")).to_be_visible()
        page.get_by_role("button", name="Send Voice Note").click()
        expect(composer).to_have_value("Keep draft while recording")
        clip = page.locator("audio")
        expect(clip).to_have_count(1)
        page.wait_for_function("document.querySelector('audio')?.readyState >= 1")
        page.reload()
        expect(page.get_by_role("heading", name="voice-qa", exact=True)).to_be_visible()
        page.wait_for_function("document.querySelector('audio')?.readyState >= 1")
        page.get_by_role("button", name="Record voice note").click()
        page.get_by_role("button", name="Cancel recording").click()
        expect(composer).to_be_visible()
        expect(clip).to_have_count(1)
        page.get_by_role("button", name="Record voice note").click()
        expect(page.get_by_role("button", name="Pause recording")).to_be_visible()
        page.get_by_role("button", name="Reports", exact=True).click()
        expect(page.get_by_role("heading", name="Channel Reports", exact=True)).to_be_visible()
        page.wait_for_function("window.lastVoiceTestTrack?.readyState === 'ended'", timeout=10000)
        page.get_by_role("button", name="Chat", exact=True).click()
        expect(composer).to_be_visible()
        expect(clip).to_have_count(1)
        print(f"{width}px: fake-device capture, pause/resume, preview, send/reload, discard, draft and tab switch", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", required=True)
    parser.add_argument("--chromium")
    parser.add_argument("--baseline", action="store_true")
    args = parser.parse_args()
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root))
    Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=args.chromium, args=["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"])
            for width in (390, 1440):
                exercise(browser, f"http://127.0.0.1:{server.server_port}/Flow-sync/#/", width, args.baseline)
    finally:
        server.shutdown()


if __name__ == "__main__":
    main()
