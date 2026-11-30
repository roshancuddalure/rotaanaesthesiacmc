# Duty-type fairness refinement

This change addresses repeated allocation of one duty type to a person even when
other duty types are eligible. It supplements the selected total-count fairness
policy; it does not replace call-level eligibility or availability rules.

The generation candidate score now includes an exact-duty-type repetition cost.
Generation and Balance duties also run a bounded duty-mix refinement after the
existing count, weekend, hours and night refinements.

Duty-type targets account for dated eligibility and available opportunities within
the person's preserved burden profiles. Profiles retain duration, 24-hour status,
weekend, holiday, night and extra-credit classification. Locked assignments and
earlier balancing changes stay protected. Valid extra-duty records may exchange
with other extra duties while keeping each person's credit count unchanged.

The search uses deterministic limits, atomic clinically checked exchanges and
strict improvement of squared deviation from the opportunity targets. It may
revisit an assignment internally, but emits each assignment only once as an
original-to-final change. The final proposal groups balanced flows into cycles.
Reviewed Apply and the independent verifier remain mandatory.

The balance preview includes searchable individual before/after duty-type counts,
fractional opportunity targets, remaining limitations and search-limit warnings.
These counts compare the duty-type phase; earlier balancing changes are reported
separately. A bounded search is not a global optimality or infeasibility proof.

## Verification status

Verified:45 duty-mix scenarios,127 existing fairness/clinical regressions,12 preview-version/job lifecycle tests,188 frontend unit checks,production build and six browser cases across Chromium/Firefox/WebKit at390/1440px. The production-data simulation preserves all840filled duties and all personal burden totals, passes independent clinical/staffing/quota checks, and replays to the identical reviewed plan. Mix deviation falls507.7736 to94.772 (81.34%);208 unique net assignment changes are proposed. The search reached its inspection limit, so further improvements may exist. A restored and rehashed52-table production backup was verified before release.

The native progress state and final completion evidence record release outcomes. No saved production rota is changed
by the read-only simulations. Identifiable examples and database snapshots stay
in private local evidence and are excluded from Git.
