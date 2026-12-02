# Unit OT Calendar administrator switch

Admin Tools → Unit OT Calendars now contains an **Enable/Disable Unit OT Calendar**
button. Only a computer admin or superadmin can read/change the setting. The
button remains available when the feature is disabled. The confirmation explains
the impact; disabling preserves calendars and duty holders but removes OT-calendar
staffing protection. Eligibility, leave, post-duty rest and other existing rules
continue to apply.

The saved `features.ot_calendar` RuleSetting takes precedence over the legacy
`OT_CALENDAR_ENABLED` environment fallback. No extra migration is required beyond
the existing OT tables. Changes record the operator, timestamp, revision and audit
event. A stale admin page must reload before overwriting another change. Failed
or uncertain browser writes are never automatically replayed.

Every existing OT integration now consults the same database setting, including
ordinary assignment, candidates, balancing/undo, extra duties/verification,
template, publication, leave impact/import, restoration and scheduling snapshots.
PostgreSQL transaction-level shared/exclusive advisory locks serialize switch
changes against in-flight scheduling checks. A busy setting change returns a
retryable conflict after five seconds. The flag is cached only for its owning
PostgreSQL transaction. Changed rule rows/revisions invalidate old scheduling
snapshots, including an off/on cycle.

Enabling does **not** configure theatre schedules. Missing/incomplete calendars
remain unknown and can block new allocation or publication checks. Administrators
must enter and review real departmental schedules, dates, minimums, reserve policy
and any qualification bindings. No calendar is invented or treated as closed.
Existing assignments are never regenerated or applied by the toggle.

Verification on 2 December 2026: 188 frontend unit tests; final production build;
four new browser switch workflows at 1440/390/320px with no tested accessibility
violations or horizontal overflow; eleven existing calendar browser workflows in
desktop/mobile light/dark; 20 real PostgreSQL switch/calendar/allocation races.
The broad OT regression run passed 346 cases and found two Balance import errors
introduced during development. Those imports were corrected and both exact
Balance cases passed on rerun. See the focused final settings and guard receipt
for the saved-switch allocation integration check.

A full production backup was restore/content verified before release:
`backups/production/2026/12-December/2026-12-02_10-23-24_IST_4dcab0ea09c8`:
54 tables, 15,367 application rows. Production activation is separately verified
in `docs/allocation-progress/ot-admin-switch-live.json`; this document alone does
not assert deployment or activation succeeded.
