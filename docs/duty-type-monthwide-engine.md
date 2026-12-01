# Duty-type balancing: architecture and monthwide search

This document describes the allocation engine as inspected on 1 December 2026.
It distinguishes the existing safety contract from the monthwide search added
in this implementation. A solver result is a candidate until canonical checks
accept it. No search status alone authorizes applying a rota.

## Entry points and data flow

| Path | Responsibility |
| --- | --- |
| `backend/app/services/rota_candidates.py` | Ordinary allocation candidate ranking, including zero-aware duty-type repetition penalties. |
| `backend/app/services/rota_optimizer.py` | CP-SAT generation and validated incumbent refinement. |
| `backend/app/services/allocation_objective_model.py` | Shared generation objective expressions and independent objective calculation. |
| `backend/app/services/extra_duty.py` | Extra-duty candidate eligibility, dated context and justice ranking. |
| `backend/app/services/balance_duties.py` | Month loading, repair stages, total-count balancing, canonical atomic transfers, preview/apply/replay and ledger handling. |
| `backend/app/services/allocation_duty_mix.py` | Type opportunities, holder model, bounded exchanges, neighborhoods, final polishing and diagnostic summary. |
| `backend/app/services/allocation_duty_rounds.py` | Shared rounds/repetition definitions and type-fairness metrics. |
| `backend/app/services/duty_type_opportunities.py` | Dated structural opportunities, including eligible types held zero times. |
| `backend/app/services/duty_count_fairness.py` | Selected monthly total-count policy bounds and full-precision verification. |
| `frontend/src/balance-duties.ts` | Review dialog with per-person type counts, call-level coverage and search limitations. |

`balance_duties._plan()` loads one month, refuses saved duties disabled by the
current duty-calendar rules, repairs scope/clinical/individual-limit problems,
balances total counts, then refines duty types before weekends, hours, nights
and joint night loads. Weekend refinement is conditional on equal-count mode.
The later burden stages run behind a type-priority guard: a pass which worsens
the protected incoming type measures is rolled back rather than silently
undoing the achieved type result. Its summary can report
`rejected_type_priority`; that is an explicit retained-incumbent result, not a
successful burden improvement.
The type report's before/after values describe the incoming and outgoing type
step; they do not by themselves describe the original saved rota versus the
complete final proposal. `summary.pipeline_type_contract` separately reports
saved and final missing pairs, worst same-type gap, personal-round exceptions,
repeat severity and assigned rows against the same saved-month structural
eligibility. Its preservation boolean covers missing pairs, worst gap and repeat
severity, not every displayed metric. Mandatory safety repairs and higher-priority
total-count balancing can change saved-rota type metrics before the protected
type/burden stages begin; the final comparison discloses that outcome.

`duty_mix_refinement.final_people` and `final_type_coverage` carry actual final
counts after later accepted burden passes. The UI prefers these over the
type-step snapshots, while clearly labeling rounds assessments and observed
refusal diagnostics as type-step evidence. Missing final fields fall back to
the older stage-only display, with an explicit description of that scope.

Preview is a proposal. Apply uses the reviewed plan, checks context/rules
revisions under the existing locks, replays and validates transfers and records
the reversible balance batch. A stale plan must be regenerated.

## What equality means

There are two distinct comparisons:

1. **Same type, eligible peers:** compare, for example, CART counts among the
   eligible members of the same call-level fairness cohort.
2. **One person's mix:** compare that person's counts across their eligible
   types. `rounds_excess()` penalizes counts more than one above their least-held
   eligible type; its convex cost emphasizes severe repetition.

A person can satisfy their own rounds while another eligible peer holds none
of a type. Consequently both comparisons are necessary. Scarce duty types and
different dated eligibility can make perfect equality impossible, even with
enough overall duties. A structural opportunity is not a promise that all such
opportunities can coexist in one safe rota.

Eligibility requires an active person, an included active unit and a dated
posting, the configured call-level/pool and duty rules, duty calendar and leave
compatibility. An excluded-only or unposted person does not receive ordinary or
extra duties merely to improve the denominator. Deliberately configured call
pools retain their configured eligibility; fairness does not invent crossovers.

## Objective priorities and safeguards

The existing type search evaluates these tiers, with lower values preferred:

1. Worst same-type gap among eligible call-level peers.
2. Eligible person/type pairs with zero assigned duties.
3. Convex premature-repeat severity.
4. Number of people outside their personal type rounds.
5. Opportunity-share deviation (advisory targets).
6. Holder stability.

The independent `type_fairness_vector()` returns a different storage order:
`(missing_pairs, scaled_worst_peer_gap, people_outside_rounds, repeat_cost)`.
Search scoring explicitly reorders those fields. The distinction matters when
displaying diagnostics or testing parity.

The type step protects its incoming missing-pair count and worst-peer gap
separately. A lexicographic improvement must not be mistaken for improvement of
every reported metric. Small personal mix exceptions may increase while severe
repetition decreases. Opportunity targets are fitted from the incoming movable
loads and monthly demand; joint count transfers can change personal totals.

The selected equal-count or availability-based total policy remains a hard
acceptance condition. Per call level the total, target-deviation spread,
maximum absolute deviation and squared deviation sum must not worsen. Integer
model bounds are followed by a full-precision independent check. Type refinement
does not promise to fix an already unbalanced total-count baseline by itself.

Per-person extra-duty credits remain unchanged. Weekend, night, holiday,
24-hour and working-time spreads stay within the existing displayed call-level
bounds. These are bounded changes, not a claim that every burden profile stays
identical.

## Canonical safety and protected data

All proposed holder changes must pass `_Planner.transfer()` and the existing
canonical checks. These include dated scope/postings, configured call eligibility,
leave intersections, overlap, post-duty rest in both time directions, individual
limits, capacity, OT availability and unit staffing no worse than the current
state. Model shortcuts do not replace these checks.

Protected/manual/confirmed assignments and invalid or protected ledger-backed
rows remain fixed according to the existing movable-row contract. A balance
changes holders of existing filled duties; it does not create duties or fill
unassigned slots. Extra-duty filling remains the separate authorized layer.
Duty timing follows saved rules and the approved defaults; this work does not
change clinical timing or rest policy.

## Monthwide holder search

The new stage considers the whole month's movable holder options together,
rather than relying only on small neighborhoods. It attempts explicit per-type
peer-gap goals of one, then two, before a bounded general improvement search.
The stage is part of the existing type refinement, not a replacement solver or
an independent write path. No historical fairness policy or new dependency is
introduced.

`monthwide.coverage.assignment_rows` counts movable rows. Fixed assignments
remain in the model's baseline but are not misrepresented as movable options.
`monthwide.attempts` records feasibility probes and subsequent objective tiers.
A feasibility probe with `OPTIMAL` status establishes a model witness for its
gap cap; it is not a proof that the final fairness objective is optimal. Reviewed
apply replays canonical steps rather than rerunning the timed monthwide search.

The pipeline report also includes fractional opportunity shares. These summarize
dated structural opportunities and identify slots with no structural candidate;
they are advisory diagnostics, not new quotas, changed availability policy or a
guarantee that the fractional shares have a jointly safe integral realization.

Its model uses structural holder options, fixed assignments, rest conflicts,
individual limits, total-count/credit safeguards and burden bounds from the
existing builder. Unit-dependent staffing, campus or OT interactions still
require canonical transfer validation. Rejected candidates must leave the
incumbent untouched and cannot be displayed as applied improvements.

The report records whole-month coverage, each attempted gap, solver status and
candidate acceptance separately. `INFEASIBLE` is scoped to the stated holder
model and its incumbent-preservation bounds. `UNKNOWN` or an exhausted time
budget is not proof of impossibility. `FEASIBLE` does not prove optimality or
clinical acceptability. A smaller neighborhood can still be useful when the
monthwide model reaches its budget.

## Verification requirements and limits

Tests must check full-month improvements beyond a small exchange, protected
holders, zero-held eligible types, call-level cohorts, unavailable dates,
total-count policy/extra-credit preservation, refusal rollback, time-budget
handling, adversarial non-improving incumbents and reviewed replay. Shared
objective tests must compare actual independent metrics with model expressions.
Browser verification covers diagnostic text, safe escaping, search, mobile and
desktop widths, accessibility and absence of page overflow.

Synthetic and snapshot tests serve different purposes: synthetic fixtures expose
specific algorithmic failures; a read-only production snapshot exercises the
whole configured month. A full-pipeline report must compare original saved
metrics with the final proposal in addition to the type-step comparison.
Read-only production preview must not silently apply the proposal.

Exact commands, outcomes, deployment revision and unresolved limitations belong
in the release execution log/report. This architecture document does not claim
that a test ran or that a release was deployed. A time-limited incumbent is
best-found unless proof covers the complete relevant model and validation scope.

## Measured implementation checkpoint (1 December 2026)

The inspected November snapshot contained 795 movable assignment rows and
17,863 holder options. The global stage took 19.19 seconds; both gap-one and
gap-two probes returned `UNKNOWN`, and it supplied no new canonically accepted
witness. These are bounded unsuccessful attempts, not infeasibility proofs.

Separate read-only snapshots with matching saved aggregate metrics showed the
priority-reordered proposal improve from 125 to 119 missed eligible person/type
pairs, retain a worst peer gap of
two and reduced repeat severity from 168 to 157. This improvement belongs to the
reordered local engine, not the new global stage. The baseline session lacked a
context fingerprint, so identical inputs across sessions are not proved; the
final instrumented candidate captures a fingerprint. Initial source-stable snapshot
audits passed reviewed replay and safety. The configured absolute total-count
target is one, while the second-, third- and fourth-call raw gaps remain two.
The absolute acceptance audit therefore remains failed. Candidate total-count
vectors exactly match the released engine, including the same two configured
mixed-pool fourth-to-third-call transfers: the scoped no-regression gate passes,
but that does not make the absolute acceptance gate pass. Release/live
verification and disposition of the existing target failure remain pending.

Frontend build and TypeScript checks passed. Six browser cases passed across
Chromium, Firefox and WebKit at 390/1440 pixels, including final-endpoint
rendering and model-proof caveats. Evidence is in
`Debug/monthwide-type-frontend-build.log` and
`Debug/monthwide-type-browser-final-evidence.json`; the executable assertions
are in `frontend/tests/duty-mix.browser.mjs`. This checkpoint does not claim
deployment or perfect equality.
