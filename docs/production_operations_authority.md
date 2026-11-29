# Production operations authority

On 29 November 2026 the project owner authorized Codex to add, commit and push
project code, deploy to production, and test production for this project.
Do not request the same permission again. Domain-policy changes still require
their own explicit basis. Preserve institute records and audit history.

Before deployment, take a full consistent production database backup and verify
it by restoring to an isolated local database. Use
`backend/.venv/Scripts/python.exe tools/production_backup_checkpoint.py --force`.
Credentials and database contents must never enter Git, tool output or deployment
archives. Archives live under `backups/production/YYYY/MM-Month/date_time_IST_commit/`.
Each includes a checksum, inventory, restore verification and recovery instructions.

Local Git post-commit and pre-push hooks run the checkpoint without `--force`.
A backup is due after 50 first-parent commits since the last verified backup.
This applies to this configured checkout, requires it to be online with Railway
credentials and PostgreSQL client/local restore tools available, and is not a
cloud scheduler. Failure does not advance the checkpoint; pre-push blocks on a
due backup failure. Other clones need the same hook installation.

Deployment/testing permission does not authorize clearing the database or
silently generating, publishing or replacing the institute rota. Use read-only
checks first and reviewed, attributable repair workflows when writes are needed.

The checkpoint rechecks retained manifest and archive checksums and exact-content
restore evidence even when fewer than 50 commits have elapsed. Divergent or merged
side-branch checkpoints require a new verified backup; failed checks never advance
the trusted checkpoint. Hook installation preflights both hooks before writing.
