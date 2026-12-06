"""Submit a sample intake request and verify exactly one persisted linked task."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread
from urllib.parse import parse_qs

from playwright.sync_api import expect, sync_playwright

from smoke_workflows import Handler


def exercise(page, url, width):
    page.goto(url)
    page.get_by_role("button", name="Submit a request", exact=True).click()
    dialog = page.get_by_role("dialog", name="Submit a work request")
    expect(dialog).to_be_visible()
    dialog.get_by_label("Request type").select_option("creative")
    dialog.get_by_label("Project", exact=True).select_option(index=1)
    title = "Print guide for the 300-person workspace"
    dialog.get_by_label("Request title").fill(title)
    dialog.get_by_label("Details").fill("Owners need a one-page guide to review the new flow.")
    dialog.get_by_role("button", name="Submit request", exact=True).click()
    done = page.get_by_role("dialog", name="Request received")
    expect(done).to_contain_text(title)
    done.get_by_role("link", name="Open request task", exact=True).click()
    task_dialog = page.get_by_role("dialog", name=title, exact=True)
    expect(task_dialog).to_contain_text("Creative brief")
    expect(task_dialog).to_contain_text("Owners need a one-page guide")
    task_id = parse_qs(page.url.split("?", 1)[1])["task"][0]
    count = page.evaluate("""([id, title]) => {
      const rows = JSON.parse(localStorage.getItem('flowsync_local_db_v1')).tasks;
      return rows.filter(task => task.title === title && task.id === id).length === 1 &&
        rows.filter(task => task.title === title).length === 1;
    }""", [task_id, title])
    assert count
    page.reload()
    expect(task_dialog).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    print(f"{width}px: typed request → one exact saved task → reload", flush=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", required=True)
    parser.add_argument("--chromium")
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        url = f"http://127.0.0.1:{server.server_port}/Flow-sync/#/tasks"
        with sync_playwright() as playwright:
            with playwright.chromium.launch(executable_path=args.chromium) as browser:
                for width in (390, 1440):
                    page = browser.new_page(viewport={"width": width, "height": 840}, reduced_motion="reduce")
                    exercise(page, url, width)
                    page.close()
        server.shutdown()


if __name__ == "__main__":
    main()
