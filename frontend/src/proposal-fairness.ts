export interface FairnessRow {
  call_level: string; members: number; minimum: number; maximum: number; gap: number;
  adjusted_gap?: number;
}
export interface ProposalFairness {
  allocation_mode: string; status: string; after: FairnessRow[];
  changed: number; warnings?: string[];
}
const escape = (value: unknown) => String(value ?? "").replace(/[&<>"']/g,
  c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const number = (value: unknown) => typeof value === "number" && Number.isFinite(value)
  ? String(Math.round(value * 1000) / 1000) : "Not reported";

export function proposalFairnessReview(value?: ProposalFairness) {
  if (!value) return "";
  const availability = value.allocation_mode === "availability";
  const review = value.status === "review_needed";
  const finiteRows = value.after.filter(row => [row.members, row.minimum, row.maximum, row.gap].every(Number.isFinite));
  const largestGap = finiteRows.length && finiteRows.length === value.after.length ? Math.max(...finiteRows.map(row => row.gap)) : undefined;
  const people = finiteRows.length === value.after.length ? finiteRows.reduce((sum, row) => sum + row.members, 0) : undefined;
  const scale = Math.max(1, ...value.after.filter(row => Number.isFinite(row.maximum) && row.maximum >= 0).map(row => row.maximum));
  const ranges = value.after.map(row => {
    const valid = Number.isFinite(row.minimum) && Number.isFinite(row.maximum) && row.minimum >= 0 && row.maximum >= row.minimum;
    return `<li><span>${escape(row.call_level.replace(/_/g, " "))}</span><span class="fairness-range-track" aria-hidden="true">${valid ? `<i style="left:${row.minimum / scale * 100}%;width:${(row.maximum - row.minimum) / scale * 100}%"></i>` : ""}</span><strong>${valid ? `${number(row.minimum)}–${number(row.maximum)}` : "Not reported"}</strong><small>${number(row.members)} people · gap ${number(row.gap)}</small></li>`;
  }).join("");
  return `<section data-proposal-fairness aria-label="Call-level fairness review">
    <p class="fairness-state-label">Proposed plan · not saved</p>
    <h3>${availability ? "Availability-based allocation" : "Equal-count allocation"}</h3>
    <p ${review ? 'role="alert"' : ''}><strong>${review ? "Further balance review needed" : value.status === "within_target" ? "Selected count target met in this draft" : "Review the reported counts"}.</strong>
    ${availability ? "Targets reflect available posted days; raw duty counts can differ by more than two. Choose Equal counts in Admin settings if you want similar raw counts." : "The raw count target is a gap of at most two within each call level, subject to eligibility, leave, rest and staffing safety."}</p>
    <dl class="fairness-summary-cards"><div><dt>Call levels reported</dt><dd>${number(value.after.length)}</dd></div><div><dt>People in reported levels</dt><dd>${number(people)}</dd></div><div><dt>Largest raw count gap</dt><dd>${number(largestGap)}</dd></div></dl>
    <figure class="fairness-range-chart"><figcaption>Proposed minimum–maximum duties by call level</figcaption><ul>${ranges}</ul><p class="muted-text">Ranges show the returned minimum and maximum, not every person's distribution. The table contains the exact values.</p></figure>
    <div class="table-scroll" role="region" tabindex="0" aria-label="Proposed counts within each call level"><table>
      <caption>Final proposed monthly duties, including preserved assignments</caption>
      <thead><tr><th scope="col">Call level</th><th scope="col">People</th><th scope="col">Minimum</th><th scope="col">Maximum</th><th scope="col">Raw gap</th>${availability ? '<th scope="col">Adjusted gap</th>' : ''}</tr></thead>
      <tbody>${value.after.map(row => `<tr><th scope="row">${escape(row.call_level.replace(/_/g, " "))}</th><td data-label="People">${number(row.members)}</td><td data-label="Minimum">${number(row.minimum)}</td><td data-label="Maximum">${number(row.maximum)}</td><td data-label="Raw gap">${number(row.gap)}</td>${availability ? `<td data-label="Adjusted gap">${number(row.adjusted_gap)}</td>` : ''}</tr>`).join("")}</tbody>
    </table></div>
    ${value.after.length ? "" : '<p role="status">No call-level fairness measurements were returned for this proposal.</p>'}
    <p class="fairness-data-note">This section reports the proposed result only. A saved-rota comparison is not included in this response; use the Balance review for its available before-and-after measurements.</p>
    <p>${number(value.changed)} proposed holder or unit choices changed by final server balancing. Saved assignments remain protected.</p>
    ${(value.warnings ?? []).map(w => `<p>${escape(w)}</p>`).join("")}
    <p>Review remaining shortages and burden differences before applying. A bounded search does not prove an unavoidable gap.</p>
  </section>`;
}
