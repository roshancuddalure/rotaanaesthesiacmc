# Individual duty statistics and synchronized Analysis

The final approved/review Excel workbook and printable HTML audit report gain Individual statistics and Duty register sections. The individual table includes member, monthly call level, posting unit, all-duty total, 24-hour and regular counts, known hours, weekends, holidays, ordinary/extra counts, available posted days, unknown timings and a duty-type breakdown. The complete register includes every active saved assignment and every unassigned slot, with person and duty call levels, unit, date, start/end, hours, category and status. Assignment IDs and slot IDs are retained in Excel for reconciliation.

Duty Analysis has a Monthly Duty Report tab using the same canonical read-only builder. Search, unit/call/duty/date filters apply to its two tables and charts; downloadable reports contain the complete month. Counts reconcile to assignment IDs; ledger rows classify the same duty rather than adding a second duty. Unassigned rows never add to person totals. Separate physical assignment records for the same person/slot are flagged for review, rather than silently discarded.

The current saved month is visible even during drafting, with its actual status. Approval/publication changes are fetched on local/cross-tab data notifications; active views also refresh on return and every minute. Historical Analysis keeps its existing labelled 24-hour categories and approved/history scope, refreshes after changes, and displays a freshness warning if a refresh fails. Monthly statistics include all duty types, so their all-duty total is intentionally distinct from a labelled historical 24-hour subtotal.

Both formats carry the canonical data fingerprint. Data is calculated on demand from institute records; no duplicate statistics database, migration, allocation algorithm or fairness-policy change is introduced. Existing downloaded files remain snapshots: download again after edits. Another device's changes appear on return or the next visible one-minute refresh, rather than through server push.

## Verification gates

- Backend regressions: 69 passed, including analysis/publication/current and historical report parity.
- New canonical reconciliation tests: person/type/hour totals, API/report identity, HTML escaping, new Excel columns/sheets, changed assignments and publication status, unknown timings, and overlapping approved half-day leave counted once as 0.5.
- Frontend unit suite:188 passed. Build passes with existing bundle-size warnings.
- Six actual-app browser workflows at390/768/1440 in light/dark passed on frozen source before the final chart-title/print refinement. Final Chromium workflow and landscape print checks:6cases pass with unchanged source,0serious accessibility findings,0JS errors and no page overflow. Final report/canonical suite:33passed. Final Firefox4 and WebKit4 workflows also pass with unchanged source, including all filters, refresh/month selection, print geometry and accessibility. Final copy-only delta:2Chromium cases pass with unchanged source. The first cross-engine test did not commit a month field before waiting; it was corrected to blur the field and both reruns passed. Final member-ID parity:2tests pass.
- Full database backup restored and exact-content verified:52tables/13,318rows, archive independently rehashed. No private data or credentials enter Git.

Physical devices and human screen-reader audio are not tested. Production deployment and live read-only parity are final gates, not inferred from the local dashboard.
