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
  return `<section data-proposal-fairness aria-label="Call-level fairness review">
    <h3>${availability ? "Availability-based allocation" : "Equal-count allocation"}</h3>
    <p ${review ? 'role="alert"' : ''}><strong>${review ? "Further balance review needed" : value.status === "within_target" ? "Selected count target met in this draft" : "Review the reported counts"}.</strong>
    ${availability ? "Targets reflect available posted days; raw duty counts can differ by more than two. Choose Equal counts in Admin settings if you want similar raw counts." : "The raw count target is a gap of at most two within each call level, subject to eligibility, leave, rest and staffing safety."}</p>
    <div class="table-scroll" role="region" tabindex="0" aria-label="Proposed counts within each call level"><table>
      <caption>Final proposed monthly duties, including preserved assignments</caption>
      <thead><tr><th scope="col">Call level</th><th scope="col">People</th><th scope="col">Minimum</th><th scope="col">Maximum</th><th scope="col">Raw gap</th>${availability ? '<th scope="col">Adjusted gap</th>' : ''}</tr></thead>
      <tbody>${value.after.map(row => `<tr><th scope="row">${escape(row.call_level.replace(/_/g, " "))}</th><td data-label="People">${number(row.members)}</td><td data-label="Minimum">${number(row.minimum)}</td><td data-label="Maximum">${number(row.maximum)}</td><td data-label="Raw gap">${number(row.gap)}</td>${availability ? `<td data-label="Adjusted gap">${number(row.adjusted_gap)}</td>` : ''}</tr>`).join("")}</tbody>
    </table></div>
    <p>${number(value.changed)} proposed holder or unit choices changed by final server balancing. Saved assignments remain protected.</p>
    ${(value.warnings ?? []).map(w => `<p>${escape(w)}</p>`).join("")}
    <p>Review remaining shortages and burden differences before applying. A bounded search does not prove an unavoidable gap.</p>
  </section>`;
}
