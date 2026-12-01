# Independent weekend duty controls

Each duty in Rota Rules has independent **Allocate on Saturdays** and **Allocate on Sundays** switches. Existing Saturday behavior defaults to enabled. PAC Sunday behavior remains disabled by default; an explicitly saved Sunday choice is preserved.

The shared duty-calendar policy filters template requirements and allocation eligibility. It applies to CPU/GPU template replay, safe autofill, manual assignment, extra-duty filling, balancing and the independent monthly safety audit. Calendar restrictions cannot be bypassed through extra-duty fallback. Eligibility diagnostics identify the excluded weekday instead of suggesting that members are missing.

These switches refer to the start date of a duty. Overnight duties retain their full duration and rest requirements. Call-level, dated monthly posting, leave, staffing and overlap checks remain in force.

Existing assignments are never deleted automatically. If assigned duties conflict with a disabled weekend day, the safety report flags them and balancing requires a template review. Any such existing requirements need a separate reviewed template correction. This release does not rewrite the saved rota.

Verification so far: production build passed; 188 frontend unit tests and 22 desktop/mobile browser checks passed, including accessibility, keyboard controls, independent switches, stale edits and save payloads. A dedicated backend API test verified save, history and restore of the two flags.

Fresh full-database backup: `backups/production/2026/12-December/2026-12-01_05-21-30_IST_73f8d687fee3/`. Restore/content verification passed before deployment. The archive and credentials are excluded from Git.

Before integrating the concurrent rounds release, backend verification covered 278 unique passing cases across the calendar/rules/template/eligibility, API history, compute replay, extra-duty and balancing suites. The large-month runtime check initially exceeded its 10-second threshold at 11.72 seconds; the separate rerun passed the unchanged threshold and completed Apply plus the safety audit. An added compute test initially used an incorrect expected status; corrected to the existing completed-state contract, both workflows passed. Local GPU workflow tests used reference rankings, not a hardware performance benchmark.

Live release verification is performed by `tools/verify_saturday_duty_rules_release.py`; its generated evidence is `docs/allocation-progress/saturday-duty-rules-live-verification.json`. It checks both labels, authenticated rules, unchanged Saturday defaults, preserved PAC Sunday rules and the saved rota fingerprint without Apply or rule writes.

Integration: remote duty-rounds commits `07bf41b` and `f2453c6` were preserved by merge. The combined calendar/rounds/preview suite passed 74 cases and the combined frontend build passed. Preview version 6 invalidates pre-integration cached plans.

A second full backup after the concurrent release also passed isolated restore/content verification: `backups/production/2026/12-December/2026-12-01_05-38-55_IST_927a6811dbeb/`.

Live verification accepts either a completed safe preview or a calendar-review refusal when saved assignments actually conflict. It does not assume that earlier November conflicts remain present. No Apply action or rule write is sent.

Production verification passed on 1 December 2026: 9 checks; both controls present, all 12 PAC variants Sunday-disabled, Saturday defaults preserved, a completed preview and an unchanged saved-rota fingerprint. No Apply action or rule write occurred.
