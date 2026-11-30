# Person drilldown in the 360-degree HTML report

Click a member name in Member workload, Individual duty statistics, Individual duty-type breakdown, Complete duty register, calendar or fairness tables to open an accessible native HTML dialog. Links carry member IDs, so identical display names do not merge. The dialog uses the report's embedded saved-month statistics and assignments; it does not call a server or read other months.

The dialog shows total/weekend/24-hour/regular/holiday/ordinary/extra duties, known hours, available days and unknown timings. A duty-type breakdown and reconciliation status accompany the full searchable assignment table. Filter to weekend, 24-hour, regular, extra or holiday duties. Pagination supports10/20/50/100rows. Total-duty, weekend,24-hour and known-hours ranks compare people in the same call level for this report month; ties share competition rank and rank1means the greatest workload. The total-duty range and mean give context. Rankings are workload descriptions, not performance measures.

Close, Escape and focus restoration are supported. Search resets the page without changing the whole-month totals. User data is inserted as text; embedded JSON escapes angle brackets. The only executable script is the bundled offline dialog implementation. Printable tables remain available and the dialog is excluded from printing. Existing downloaded reports are snapshots; download again to obtain this feature or later rota changes.

Validation evidence is recorded in report-person-dialog-browser.json and backend test logs. Early Firefox accessibility-role locator timeouts are preserved in Debug; direct dialog checks passed and the test now targets the actual open dialog. Full production database backup and isolated exact-content restore are required before deployment; see report-person-dialog-backup.json. No duty assignments, rules or publication state are changed.

Validation:42backend/report/parity tests pass;2embedded-JSON safety tests pass;6offline browser cases pass across Chromium/Firefox/WebKit at390/1440. Backup exact-content restore verified and archive rehashed. Production checks follow deployment.

Live validation found that native search consumed the first Escape to clear text. The dialog now captures Escape and closes immediately even with an active search; a regression case covers all three engines. The initial live check failure was this close behavior, not table overflow. Production endpoint/data-guard checks passed.
