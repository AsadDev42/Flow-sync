"""Verify Reminders and exact Calendar links on a local FlowSync Pages build.

Example: python scripts/smoke_reminders.py --root /tmp/flow-preview --chromium /tmp/chromium
The root must contain Flow-sync/index.html. No production backend is used.
"""
import argparse
from playwright.sync_api import sync_playwright, expect
from datetime import date, timedelta
from threading import Thread
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

class Handler(SimpleHTTPRequestHandler):
    def log_message(self,*_): pass

def nav(page, root, path):
    page.goto(root+path, wait_until='domcontentloaded')
def tab(page, title):
    page.get_by_role('tab',name=title,exact=False).click()
def actions(page, text):
    page.get_by_role('button',name=f'Actions for {text}',exact=True).click()

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', required=True, help='Directory containing Flow-sync/index.html')
    parser.add_argument('--chromium', help='Chromium executable when not using the Playwright default')
    args = parser.parse_args()
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(Handler, directory=args.root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        root = f'http://127.0.0.1:{server.server_port}/Flow-sync/#/'
        exercise(root, args.chromium)
        server.shutdown()

def exercise(root, chromium):
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=chromium)
        for width in [360,768,1440]:
            page=browser.new_page(viewport={'width':width,'height':780})
            page.route('https://**/*',lambda route: route.abort())
            selected=date.today()+timedelta(days=40)
            title=f'Northstar reminder QA {width}'
            nav(page,root,'reminders')
            expect(page.get_by_role('heading',name='Reminders',exact=True)).to_be_visible()
            page.get_by_role('button',name='New Reminder',exact=True).click()
            dialog=page.get_by_role('dialog',name='Create Reminder')
            expect(dialog.get_by_role('button',name='Save Reminder')).to_be_disabled()
            dialog.get_by_label('Title',exact=True).fill(title)
            dialog.get_by_label('Due Date',exact=True).fill(str(selected))
            dialog.get_by_label('Due Time (Optional)',exact=True).fill('15:30')
            dialog.get_by_role('button',name='1 Day Before').focus()
            page.keyboard.press('Space')
            expect(dialog.get_by_role('button',name='1 Day Before')).to_have_attribute('aria-pressed','true')
            dialog.get_by_role('button',name='Save Reminder').click()
            expect(dialog).not_to_be_visible()
            page.reload(wait_until='domcontentloaded')
            expect(page.get_by_role('heading',name=title,exact=True)).to_be_visible()
            card=page.get_by_role('heading',name=title,exact=True).locator('xpath=../..')
            card.get_by_role('link',name='View on Calendar').click()
            target=page.get_by_role('dialog').filter(has_text=title)
            expect(target).to_be_visible()
            expect(target).to_contain_text('15:30')
            page.reload(wait_until='domcontentloaded')
            expect(target).to_be_visible()
            target.get_by_role('button',name='Open in Reminders').click()
            linked=page.get_by_role('region',name='Linked reminder')
            expect(linked.get_by_role('heading',name=title,exact=True)).to_be_visible()
            page.reload(wait_until='domcontentloaded')
            expect(linked.get_by_role('heading',name=title,exact=True)).to_be_visible()
            actions(page,title)
            page.get_by_role('menuitem',name='Snooze 1 hour').click()
            expect(linked).to_contain_text('Snoozed until')
            page.reload(wait_until='domcontentloaded')
            expect(linked).to_contain_text('Snoozed until')
            linked.get_by_role('button',name='End snooze',exact=True).click()
            expect(linked).not_to_contain_text('Snoozed until')
            page.reload(wait_until='domcontentloaded')
            expect(linked.get_by_role('button',name='End snooze',exact=True)).to_have_count(0)
            actions(page,title)
            page.get_by_role('menuitem',name='Snooze until tomorrow, 9 AM',exact=True).click()
            expect(linked).to_contain_text('Snoozed until')
            linked.get_by_role('button',name='Complete',exact=True).click()
            expect(linked.get_by_role('button',name='Complete',exact=True)).to_have_count(0)
            page.reload(wait_until='domcontentloaded')
            actions(page,title)
            page.get_by_role('menuitem',name='Edit',exact=True).click()
            e=page.get_by_role('dialog',name='Edit Reminder')
            expect(e.get_by_role('button',name='1 Day Before')).to_have_attribute('aria-pressed','true')
            e.get_by_label('Title',exact=True).fill(title+' edited')
            e.get_by_role('button',name='Save Reminder').click()
            linked.get_by_role('link', name='All reminders').click()
            tab(page,'Completed')
            expect(page.get_by_role('heading',name=title+' edited',exact=True)).to_be_visible()
            stored=page.evaluate("""(title) => {
              const db=JSON.parse(localStorage.getItem('flowsync_local_db_v1'));
              const reminder=db.reminders.find(row=>row.title===title);
              return { reminder, schedules:db.reminder_schedules.filter(s=>s.reminder_id===reminder.id),
                event:db.calendar_events.find(row=>row.workspace_id==='ws_flowsync_main') };
            }""",title+' edited')
            assert stored['reminder']['status']=='Completed'
            assert {s['schedule_type'] for s in stored['schedules']}=={'At exact time','1 Day Before'}
            eid=stored['event']['id']; ename=stored['event']['title']
            nav(page,root,'calendar?event='+eid)
            expect(page.get_by_role('dialog').filter(has_text=ename)).to_be_visible()
            page.reload(wait_until='domcontentloaded')
            expect(page.get_by_role('dialog').filter(has_text=ename)).to_be_visible()
            nav(page,root,'reminders?reminder=not-in-this-workspace')
            expect(page.get_by_text('This reminder is unavailable',exact=False)).to_be_visible()
            size=page.evaluate("""() => ({ actual:document.documentElement.scrollWidth, viewport:innerWidth })""")
            assert size['actual']<=size['viewport'],size
            print(width,'create + keyboard schedule + reload + bidirectional deep link + snooze/resume + preserve completed edit + missing link + exact Calendar event',flush=True)
            page.close()
        browser.close()


if __name__ == '__main__':
    main()
