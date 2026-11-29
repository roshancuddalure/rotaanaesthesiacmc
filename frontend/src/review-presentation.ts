import { esc } from './ui';

export function reviewState(item: { accepted?: boolean; severity?: string }): { label: string; tone: string } {
  if (item.accepted) return { label: 'Accepted', tone: 'ok' };
  if (item.severity === 'error') return { label: 'Hard Blocked', tone: 'error' };
  if (item.severity === 'warning') return { label: 'Needs Review', tone: 'warning' };
  return { label: 'Review required', tone: '' };
}

export function reportedSafetyCount(value: number | null | undefined): string {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? String(value) : 'Not reported';
}

export function reviewStatusKey(): string {
  return `<aside class="review-status-key" aria-label="Review status key">
    <p><strong>Read the status text as well as the colour.</strong> Duty types and call levels use their written labels.</p>
    <ul><li><span class="status error">Hard Blocked</span> A reported blocker needs correction.</li>
    <li><span class="status warning">Needs Review</span> An unresolved warning needs a decision.</li>
    <li><span class="status ok">Accepted</span> A decision is recorded; this does not certify every safety check.</li>
    <li><strong>Open slot</strong> No member is assigned. An excluded slot is a separate state and is not an open duty.</li></ul>
  </aside>`;
}

export function unitDistribution(rows: Array<{ unit: string; count: number }>): string {
  const max = rows.reduce((value, row) => Math.max(value, row.count), 0);
  return `<div class="rota-unit-distribution"><p class="panel-note">Bars compare slot counts with the busiest unit in this view. The longest bar is 100% of that unit's count; exact counts are written beside every bar. These are slot counts, not per-person fairness.</p>
    <div class="rota-distribution-list">${rows.map(row => `<div class="rota-distribution-row"><span>${esc(row.unit)}</span><div class="rota-distribution-track" aria-hidden="true"><i style="width:${max ? row.count / max * 100 : 0}%"></i></div><strong>${row.count}</strong></div>`).join('')}</div></div>`;
}
