# Closing QA: Settings, Billing, knowledge, and communications

Baseline: public Pages source at `80712da`. Actual Chromium interactions used the browser-local app and fictional data, never hosted permissions or payments. The visible role preview options are **Super Admin, Owner, Admin, Manager, Team Lead, Member, Client**. They do not sign in as seven different accounts.

## Fixes and verification

- **Settings — high:** Open Workspace guide → Preview a demo role → choose Admin, Manager, Team Lead, Member, or Client → open Settings or follow `settings?tab=permissions`. Baseline retained the underlying demo Owner grants in this page (even though Billing changed to the lower-role display). The page now uses verified membership intersected with the optional preview role; the preview never grants additional permissions. Owner/Super Admin keep the permission matrix; Admin keeps General/Workspace/Appearance without owner-only permissions; the remaining roles retain personal settings and a read-only directory, with direct restricted URLs replaced by My Profile. Invite controls and loads respect the same restriction. No hosted permission policy changed.
- **Billing — medium:** Open `billing`, focus the cycle switch. Its accessible name was “Monthly” even though the checked state represented Annually. Now the switch is named “Annual billing”, checked means annual, and only the corresponding visible label is emphasized.
- Regression runner: `python scripts/smoke_settings_preview_roles.py --root <parent of Flow-sync build> --chromium <executable>`. Covers all seven real picker options at phone and desktop widths, direct Settings paths and reload, permitted/disabled controls, and Billing keyboard cycle switching.

## Remaining observations (not included in these changes)

| Priority | Route / role | Reproduction and expected behavior |
| --- | --- | --- |
| High | Messages — Owner/Admin/Manager phone plus Super Admin desktop | New Direct Message → Start Conversation → type dummy draft → click **@**. The draft does not change and no picker opens. Make the control work or omit it until supported. |
| Medium | Messages — verified phone and desktop | Open New Direct Message. “Select Team Member” is visible but isn't the combobox’s accessible name. Associate the label and input. |
| Medium | Messages — Super Admin phone | Start a new conversation; before the success toast clears, the bottom toast intercepts the composer toolbar tap. The body is not pointer-locked. Keep notices outside the input area or use inline feedback. |
| Policy clarification | Client preview — direct `channels`, `files` | Sidebar omits Channels but its direct route still offers New channel; Files offers New/Create Folder. Decide whether guests are intended to be active shared collaborators here, then align sidebar and controls. This is demo UI evidence, not a hosted access-control test. |

Scoped clicks exercised during the sweep: file search/clear and grid/list, open and cancel new folder; SOP search and open/cancel create when present (correctly read-only for Team Lead, Member and Client); Notifications bell to full inbox with search/status/reset where verified; Channel/DM search and creation dialogs. Existing seeded cross-account data, destructive confirms, invoices/real payments, production roles, cross-device sync, and every action on these pages are **not** certified by this pass.
