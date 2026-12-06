# Archive

Historical artefacts removed from the active tree during the Phase 2 foundation
rebuild (branch `rebuild/foundation`). Nothing here is used by the app.

- `root-scripts/` — ~118 one-off debugging/check scripts that used to sit in the
  repo root (run_*.js, check_*.js, exec_*.js, test_*.js, list_tables.js, …).
- `sql/` — the contradictory one-off SQL patch files (fix_*.sql, supabase_*.sql)
  plus `onehive_production_migration.sql`, the production migration that was the
  starting draft for the (now superseded) canonical schema. Kept for reference
  only. The backend is Google Cloud / Firestore now — see `firestore.rules`.
- `supabase-legacy/migrations/` — the old Supabase migration stub directory.

Do not run anything in this folder against a live project.
