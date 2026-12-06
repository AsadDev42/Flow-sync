"""Demo-only Calendar event lifecycle and time validation at two widths."""
import argparse

from playwright.sync_api import sync_playwright,expect
from datetime import date,timedelta
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from threading import Thread
from functools import partial
class Handler(SimpleHTTPRequestHandler):
    def log_message(self,*_): pass
class DemoServer(ThreadingHTTPServer):
    def handle_error(self, request, client):
        # A page reload may close an in-flight static asset request.
        import sys
        if not isinstance(sys.exc_info()[1], (BrokenPipeError, ConnectionResetError)):
            super().handle_error(request, client)
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument("--root", required=True)
parser.add_argument("--chromium")
args=parser.parse_args()
server=DemoServer(('127.0.0.1',0),partial(Handler,directory=args.root))
Thread(target=server.serve_forever,daemon=True).start()
host=f'http://127.0.0.1:{server.server_port}/'
base=host+'Flow-sync/#/'
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=args.chromium)
    for width, zone in [(390,'America/Los_Angeles'),(1440,'Asia/Karachi')]:
        page=browser.new_page(viewport={'width':width,'height':850},timezone_id=zone)
        page.route('**/*',lambda route:route.continue_() if route.request.url.startswith(host) else route.abort())
        errors=[]
        page.on('pageerror',lambda err:errors.append(str(err)))
        page.goto(base+'calendar')
        expect(page.get_by_role('heading',name='Calendar',exact=True)).to_be_visible()
        page.get_by_role('button',name='Create',exact=True).click()
        new=page.get_by_role('dialog',name='Create New Event')
        new.get_by_role('button',name='Save').click()
        expect(page.get_by_text('Title is required.',exact=True)).to_be_visible()
        new.get_by_placeholder('e.g. Weekly Sync').fill('Sample Calendar Handoff')
        new.get_by_placeholder('Agenda or notes...').fill('Demo-only decisions')
        new.get_by_placeholder('https://meet.google.com/...').fill('not-a-url')
        new.get_by_role('button',name='Save').click()
        expect(page.get_by_text('Please enter a valid meeting link',exact=False)).to_be_visible()
        new.get_by_placeholder('https://meet.google.com/...').fill('https://meet.example.invalid/flow-demo')
        future=(date.today()+timedelta(days=45)).isoformat()
        new.locator('input[type=date]').fill(future)
        new.locator('input[type=time]').fill('14:35')
        new.get_by_text('30 mins',exact=True).click()
        page.get_by_role('option',name='45 mins').click()
        new.get_by_role('button',name='Save').click()
        expect(new).to_have_count(0)
        expect(page.get_by_text("Reminder: Sample Calendar Handoff", exact=True)).to_have_count(0)

        event=page.evaluate("""() => {
           const row=JSON.parse(localStorage.getItem('flowsync_local_db_v1')).calendar_events.find(row=>row.title==='Sample Calendar Handoff');
           const at=new Date(row.start_time);
           const pad=n=>String(n).padStart(2,'0');
           return {id:row.id, time:pad(at.getHours())+':'+pad(at.getMinutes()), date:at.getFullYear()+'-'+pad(at.getMonth()+1)+'-'+pad(at.getDate()),duration:(new Date(row.end_time)-at)/60000};
        }""")
        assert (event['time'],event['date'],event['duration']) == ('14:35',future,45),event
        exact=base+'calendar?event='+event['id']
        page.goto(exact)
        details=page.get_by_role('dialog',name='Sample Calendar Handoff')
        expect(details).to_contain_text('14:35')
        expect(details).to_contain_text('Demo-only decisions')
        expect(details.get_by_role('link',name='https://meet.example.invalid/flow-demo')).to_have_attribute('href','https://meet.example.invalid/flow-demo')
        page.reload()
        expect(details).to_be_visible()
        details.get_by_role('button',name='Edit').click()
        edit=page.get_by_role('dialog',name='Edit Event')
        expect(edit.locator('input[type=date]')).to_have_value(future)
        edit.locator('input[type=time]').fill('15:10')
        edit.get_by_role('button',name='Save').click()
        page.reload()
        expect(details).to_contain_text('15:10')
        details.get_by_role('button',name='Complete').click()
        page.reload()
        expect(details).to_contain_text('Completed')
        expect(details.get_by_role('button',name='Complete')).to_have_count(0)
        details.get_by_role('button',name='Delete').click()
        confirm=page.get_by_role('alertdialog',name='Delete Event')
        confirm.get_by_role('button',name='Cancel').click()
        page.reload()
        expect(details).to_be_visible()
        details.get_by_role('button',name='Delete').click()
        confirm.get_by_role('button',name='Delete',exact=True).click()
        page.reload()
        expect(details).to_have_count(0)
        assert page.evaluate("""id => !JSON.parse(localStorage.getItem('flowsync_local_db_v1')).calendar_events.some(row=>row.id===id)""",event['id'])
        assert not errors, errors
        print(f'{width}px {zone}: Calendar create/title+URL validation/date+time/45min/linked record/reload/edit/complete/cancel+confirm deletion passed',flush=True)
        page.close()

    page=browser.new_page(viewport={'width':390,'height':820},timezone_id='UTC')
    page.route('**/*',lambda route:route.continue_() if route.request.url.startswith(host) else route.abort())
    page.goto(base+'calendar')
    page.get_by_role('button',name='Create',exact=True).click()
    new=page.get_by_role('dialog',name='Create New Event')
    new.get_by_placeholder('e.g. Weekly Sync').fill('Local midnight probe')
    new.get_by_label('Date', exact=True).fill('')
    new.get_by_role('button',name='Save').click()
    expect(page.get_by_text("Choose a valid date and time.")).to_be_visible()
    expect(new).to_be_visible()
    expect(new.get_by_placeholder('e.g. Weekly Sync')).to_have_value('Local midnight probe')
    future=(date.today()+timedelta(days=45)).isoformat()
    new.get_by_label('Date', exact=True).fill(future)
    new.get_by_label('Time', exact=True).fill('')
    new.get_by_role('button',name='Save').click()
    expect(new).to_be_visible()
    new.get_by_label('Time', exact=True).fill('00:30')
    new.get_by_role('button',name='Save').click()
    expect(new).to_have_count(0)
    row=page.evaluate("""() => JSON.parse(localStorage.getItem('flowsync_local_db_v1')).calendar_events.find(row=>row.title==='Local midnight probe')""")
    assert row['start_time'] == f'{future}T00:30:00.000Z', row
    page.goto(base+'calendar?event='+row['id'])
    expect(page.get_by_role('dialog',name='Local midnight probe')).to_contain_text('00:30')
    expect(page.get_by_text('Reminder: Local midnight probe',exact=True)).to_have_count(0)
    print('390px: empty date/time recovery, exact 00:30 reopening, and no premature distant reminder passed',flush=True)
    browser.close()
server.shutdown()
server.server_close()
