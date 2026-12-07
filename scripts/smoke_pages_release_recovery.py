"""Swap two stamped Pages fixtures with different commits and route assets under an open tab."""
import argparse
import json
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright


def verify(browser, old, new, old_sha, new_sha, switch_release):
    served = [old, old_sha]
    missing = []

    class Handler(SimpleHTTPRequestHandler):
        def __init__(self, *args):
            super().__init__(*args, directory=served[0])

        def log_message(self, *_args):
            pass

        def do_GET(self):
            path = urlsplit(self.path).path
            if path == "/Flow-sync/version.json":
                payload = json.dumps({"target": "pages-demo", "commit": served[1]}).encode()
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(payload)))
                self.end_headers()
                self.wfile.write(payload)
                return
            if "/assets/" in path and not Path(self.translate_path(self.path)).is_file():
                missing.append(path)
            super().do_GET()

    with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server, browser.new_context(
        viewport={"width": 1440, "height": 850}, reduced_motion="reduce"
    ) as context:
        Thread(target=server.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{server.server_port}/Flow-sync/?keep=example"
        page = context.new_page()
        page.goto(base + "#/dashboard")
        expect(page.get_by_role("heading", level=1).first).to_be_visible()
        page.evaluate("localStorage.setItem('layout-check-draft', 'kept after deploy')")
        rail = page.get_by_role("navigation", name="Workspace areas")
        organize = rail.get_by_role("link", name="Organize", exact=True)
        if organize.is_visible():
            organize.click()
            expect(page.get_by_role("heading", name="Calendar", exact=True)).to_be_visible()
            files = page.get_by_role("navigation", name="Workspace pages").get_by_role("link", name="Files", exact=True)
        else:
            # Keep the fixture useful with archived releases that had a Files shortcut.
            files = rail.get_by_role("link", name="Files", exact=True)
        served[0] = new
        if switch_release:
            served[1] = new_sha
        files.click()
        if switch_release:
            expect(page.get_by_role("heading", name="Files & Documents", level=1, exact=True)).to_be_visible()
            target = urlsplit(page.url)
            assert parse_qs(target.query) == {"keep": ["example"], "flow_release": [new_sha]}
            assert target.fragment == "/files"
            assert page.evaluate("localStorage.getItem('layout-check-draft')") == "kept after deploy"
        else:
            expect(page.get_by_role("heading", name="This page couldn't open", exact=True)).to_be_visible()
            expect(page.get_by_role("button", name="Reload page", exact=True)).to_be_visible()
            page.wait_for_load_state("networkidle")
            assert "flow_release" not in urlsplit(page.url).query
        assert missing, "The old route must fail to load before testing recovery"
        server.shutdown()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--old", required=True)
    parser.add_argument("--new", required=True)
    parser.add_argument("--old-sha", required=True)
    parser.add_argument("--new-sha", required=True)
    parser.add_argument("--chromium")
    args = parser.parse_args()
    with sync_playwright() as p, p.chromium.launch(executable_path=args.chromium) as browser:
        for switch in (True, False):
            verify(browser, args.old, args.new, args.old_sha, args.new_sha, switch)
            print("New release opens the requested route and preserves data." if switch
                  else "No auto-reload when the deployment version has not changed.", flush=True)
