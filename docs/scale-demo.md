# Scale demo: find work without scanning everything

Open **Scale demo** from the bottom of the sidebar. The recommended 1,000-person sample has 60 projects, 600 tasks, 20 channels and 3,000 messages. The sample operator is separate from the fictional people in each preset.

| Fictional people | Projects | Tasks | Channels | Messages |
|---:|---:|---:|---:|---:|
| 300 | 24 | 240 | 12 | 900 |
| 800 | 48 | 480 | 16 | 2,400 |
| 1,000 | 60 | 600 | 20 | 3,000 |
| 2,000 | 120 | 1,200 | 24 | 6,000 |

Try **Harbor Onboarding** in Projects, **Mira Vale** in Team, **Atlas: Verify mobile handoff** in Tasks, or search **Atlas launch: mobile handoff** inside **release-war-room**. The 1,000-person release channel contains about 900 messages, so the message search and latest-history window are useful under real UI density.

Projects initially render 24 cards, Team and Tasks 30 rows, and the channel transcript 60 messages. Search covers the loaded sample data, not just the rendered slice; limits can be expanded without losing the filter. Existing Task Board views and actions are unchanged.

Samples are optional, fictional, and stored only in the current browser. Opening the same size preserves changes and does not duplicate records. Existing demo workspaces are not replaced or deleted. Several presets together can hit browser storage limits; if that happens, use a separate browser profile for the largest one.

## Verification and limits

Browser checks found a project, person, task and busy-channel message at 390 and 1440 px for both 1,000 and 2,000 people. Sample workspace entry was visible roughly 0.5–0.9 seconds on that local test runner. These are individual interface checks, not a service performance guarantee or a concurrent-user benchmark. This demo renders a bounded slice, but the sample browser still loads local records. A real large-team rollout needs server pagination/search, access controls, staging concurrency tests and working authentication.

Repeat with `python scripts/smoke_scale.py --root /tmp/flow-preview` against a local Pages-mode build. See [the company-workspace plan](company-workspace.md) for the separate production validation.
