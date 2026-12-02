# Balance preview progress

The Balance dialog polls the existing durable, review-only job. It shows the
current pipeline stage, actual search notes/counters, elapsed and stage time,
and completed/remaining stages. Polling replaces only the progress panel, so it
does not reset report scroll or keyboard focus. Closing the dialog stops its
polling; reopening attaches to the saved job. Discard retains the existing
explicit cancellation workflow. No preview applies or publishes rota duties.

Elapsed time advances locally between observations. PostgreSQL persists a
heartbeat about every three seconds through a separate, time-limited connection.
The update requires the running status and matching worker attempt, so it cannot
resurrect a cancelled job. In-process observations also support SQLite. Delayed
heartbeats/polls are disclosed; a ticking clock does not prove search progress.
Transient poll failures keep the same job rather than starting another solver.

Remaining time is a rough range from up to eight completed previews for the same
month and engine version, using recorded durations for all remaining stages.
Missing history or an overrun shows "Still estimating". There is no fabricated
percentage or promised completion deadline. Search duration varies with the rota.
Progress observations and timings are excluded from allocation plan identities.
Clinical constraints, objective priorities and reviewed Apply remain authoritative.

Validation: 41 backend checks passed (lifecycle/night oracle/runtime, progress
clock/history/context, timing observability, selected safety/determinism and four
actual PostgreSQL concurrency cases). Twelve browser cases passed across
Chromium/Firefox/WebKit at 390/1440 pixels: progress and existing duty-mix review.
Progress cases cover failed poll recovery, elapsed advancement, focus retention,
estimates, reopen/completion, responsive overflow and serious/critical axe checks.
Production verification receipts are stored under docs/allocation-progress.
