"""Run real browser-engine smoke tests against a built, browser-local Pages demo."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright

from smoke_chat_sidebar import exercise as chat_rail
from smoke_chat_composer_shortcuts import exercise as composer_shortcuts
from smoke_chat_compact_layout import exercise as compact_chat_layout
from smoke_message_action_position import check as chat_action_position
from smoke_reactions import exercise as chat_reactions
from smoke_dashboard_illustrations import owner_cards
from smoke_theme_toggle import exercise as theme_toggle
from smoke_theme_consistency import ROUTES as THEME_ROUTES, exercise as theme_consistency
from smoke_interaction_motion import exercise as interaction_motion
from smoke_workspace_spacing import exercise as workspace_spacing
from smoke_enterprise_organize import exercise as enterprise_organize
from smoke_workspace_rail import verify as workspace_rail
from smoke_workspace_panel_collapse import exercise as workspace_panel_collapse
from smoke_audit_work_filters import verify as audit_work_filters
from smoke_audit_comms_calendar import exercise as audit_comms_calendar
from smoke_audit_comms_chat import exercise as audit_comms_chat
from smoke_audit_operations import exercise as audit_operations
from smoke_task_detail_height import verify as task_detail_height
from smoke_task_grid_click import verify as task_grid_click
from smoke_kanban_warning_contrast import exercise as kanban_warning_contrast
from smoke_settings_layout import verify as settings_layout
from smoke_settings_general_polish import verify as settings_general
from smoke_settings_people_polish import verify as settings_people
from smoke_settings_personal import verify as settings_personal
from smoke_settings_workspace_appearance import verify as settings_workspace
from smoke_quick_find_header import check as quick_find_header
from smoke_reports_date_range import check as reports_date_range
from smoke_project_task_create import exercise as project_task_create
from smoke_project_empty import verify as project_empty
from smoke_project_discussion import exercise as project_discussion
from smoke_project_starter import owner_flow as starter_project
from smoke_settings_preview_roles import exercise as settings_preview
from smoke_custom_task_fields import exercise as custom_task_fields
from smoke_task_steps import check as task_steps
from smoke_quick_task_create import verify as quick_task_create
from smoke_channel_threads import exercise as channel_thread
from smoke_dashboard_guide import exercise as dashboard_guide
from smoke_task_templates import verify as task_template
from smoke_timesheet_ui import exercise as weekly_timesheet
from smoke_finance_employee_journey import exercise as finance_employee_journey
from smoke_company_finance import verify as company_expenses
from smoke_workflows import Handler, exercise as project_review


def notifications_from_header(browser, base, width):
    with browser.new_context(viewport={"width": width, "height": 850}, reduced_motion="reduce") as context:
        page = context.new_page()
        page.goto(base + "dashboard")
        nav = page.get_by_role("navigation", name="Workspace pages")
        if width < 1024:
            page.get_by_role("button", name="Open workspace navigation").click()
        expect(nav.get_by_role("link", name="Overview", exact=True)).to_be_visible()
        expect(nav.get_by_role("link", name="Alerts", exact=True)).to_have_count(1)
        if width < 1024:
            page.keyboard.press("Escape")
            expect(nav).to_be_hidden()

        page.get_by_role("button", name="Notifications", exact=True).click()
        page.get_by_role("button", name="View All Notifications", exact=True).click()
        expect(page).to_have_url(base + "notifications")
        expect(page.get_by_role("heading", name="Notifications", exact=True, level=1)).to_be_visible()
        print(f"{width}px: contextual desktop Alerts and header Notifications verified", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, required=True)
    parser.add_argument("--browser", choices=("chromium", "firefox", "webkit"), required=True)
    parser.add_argument("--executable")
    parser.add_argument("--widths", type=int, nargs="+", default=[390, 1024])
    args = parser.parse_args()
    if not (args.root / "Flow-sync" / "index.html").is_file():
        parser.error("--root must contain a built Flow-sync/index.html")

    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=args.root))
    Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{server.server_port}/Flow-sync/#/"
    try:
        with sync_playwright() as playwright:
            engine = getattr(playwright, args.browser)
            with engine.launch(executable_path=args.executable, timeout=40000) as browser:
                print(f"Testing actual {browser.browser_type.name} {browser.version}", flush=True)
                workspace_spacing(browser, base)
                enterprise_organize(browser, base)
                interaction_motion(browser, base)
                workspace_rail(browser, base)
                workspace_panel_collapse(browser, base)
                theme_routes = {route: THEME_ROUTES[route] for route in ("dashboard", "channels", "tasks", "reports")}
                for scheme in ("Light", "Dark"):
                    theme_consistency(browser, base, 390, scheme, theme_routes)
                compact_chat_layout(browser, base)
                audit_comms_calendar(browser, base, 320)
                audit_comms_chat(browser, base, 320)
                audit_work_filters(browser, base, 1180)
                audit_operations(browser, base, 320)
                kanban_warning_contrast(browser, base)
                for width, height in ((904, 1254), (390, 750)):
                    with browser.new_context(viewport={"width": width, "height": height}, reduced_motion="reduce") as sheet_context:
                        task_detail_height(sheet_context.new_page(), base, width, height)
                for width in args.widths:
                    notifications_from_header(browser, base, width)
                    settings_layout(browser, base, width)
                    settings_general(browser, base, width, "dark" if width < 1024 else "light")
                    settings_people(browser, base, width)
                    settings_personal(browser, base, width)
                    settings_workspace(browser, base, width)
                    with browser.new_context(viewport={"width": width, "height": 850}, timezone_id="UTC", reduced_motion="reduce") as report_context:
                        reports_date_range(report_context.new_page(), base, width)
                    quick_task_create(browser, base, width)
                    task_grid_click(browser, base, width)
                    project_task_create(browser, base, width)
                    if width == 390:
                        project_empty(browser, base, width)
                        starter_project(browser, base, width)
                        project_discussion(browser, base, width)
                        settings_preview(browser, base, width)
                    custom_task_fields(browser, base, width)
                    with browser.new_context(viewport={"width": width, "height": 850}, reduced_motion="reduce") as steps_context:
                        task_steps(steps_context.new_page(), base, width)
                    theme_toggle(browser, base, width)
                    with browser.new_context(viewport={"width": width, "height": 850}, reduced_motion="reduce") as search_context:
                        quick_find_header(search_context.new_page(), base, width)
                    chat_rail(browser, base, width, None)
                    composer_shortcuts(browser, base, width)
                    if width == 390:
                        chat_action_position(browser, base, width, True)
                        chat_reactions(browser, base, width)
                    if width >= 1024:
                        owner_cards(browser, base, width, "reduce", None)
                    dashboard_guide(browser, base, width, "Member")
                    task_template(browser, base, width)
                    channel_thread(browser, base, width)
                    weekly_timesheet(browser, base, width)
                    finance_employee_journey(browser, base, width)
                    company_expenses(browser, base, width)
                    with browser.new_context(
                        viewport={"width": width, "height": 850},
                        reduced_motion="reduce",
                        accept_downloads=True,
                    ) as context:
                        page = context.new_page()
                        page.set_default_timeout(15000)
                        project_review(page, base, width, 0, None)
    finally:
        server.shutdown()


if __name__ == "__main__":
    main()
