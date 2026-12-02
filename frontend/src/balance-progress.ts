/** Server observations only: elapsed time is not a completion percentage. */
export type BalanceProgress = {
  stage: string; label: string; detail: string; elapsed_seconds: number;
  stage_elapsed_seconds: number; heartbeat_age_seconds?: number; heartbeat_stale?: boolean;
  completed_stages: string[]; stages: {key: string; label: string}[];
  metrics: Record<string, number>;
  remaining: null | {lower_seconds: number; upper_seconds: number; samples: number; basis: string};
};
const escape = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
export function duration(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  return `${Math.floor(total / 60)}m ${String(total % 60).padStart(2, '0')}s`;
}
export function balanceProgressHtml(progress: BalanceProgress | null, sinceReceived: number, connectionDelayed: boolean, waiting: number): string {
  const p = progress;
  const age = (p?.heartbeat_age_seconds ?? 0) + sinceReceived;
  const elapsed = (p?.elapsed_seconds ?? waiting) + (p ? age : 0);
  const delayed = connectionDelayed || p?.heartbeat_stale || age > 15;
  const estimate = p?.remaining;
  const remaining = estimate && estimate.upper_seconds > age
    ? `${duration(Math.max(0, estimate.lower_seconds - age))}–${duration(estimate.upper_seconds - age)}`
    : 'Still estimating';
  const metricNames: Record<string, string> = {work_used:'Search work units', work_limit:'Search work limit', proposed_moves:'Proposed moves', assignments:'Duty records', members:'Eligible members', holder_options:'Holder options', inspections:'Options inspected', safe_exchanges:'Safe exchanges found', neighbourhoods:'Groups searched'};
  return `<section class="balance-progress" aria-labelledby="balance-progress-title">
    <div class="balance-progress__heading"><span class="balance-spinner" aria-hidden="true"></span><h3 id="balance-progress-title">${escape(p?.label || 'Waiting for the preview worker')}</h3></div>
    <p>${escape(p?.detail || 'Checking the month and starting a saved, review-only preview.')}</p>
    <dl class="balance-progress__cards">
      <div><dt>${p?.stage === 'queued' ? 'Queue elapsed' : 'Search elapsed'}</dt><dd data-progress-elapsed>${duration(elapsed)}</dd></div>
      <div><dt>Estimated remaining</dt><dd>${escape(remaining)}</dd></div>
      <div><dt>Current stage</dt><dd>${duration((p?.stage_elapsed_seconds ?? 0) + (p ? age : 0))}</dd></div>
    </dl>
    <p class="hint">${estimate ? `${escape(estimate.basis)} Based on ${estimate.samples} completed preview${estimate.samples === 1 ? '' : 's'}.` : 'There is not enough comparable timing history yet, or this search is taking longer. No reliable finish time is available.'}</p>
    <p class="balance-progress__heartbeat ${delayed ? 'is-delayed' : ''}" data-progress-heartbeat>${delayed ? 'Progress updates are delayed. Checking the saved job; this does not mean the search has stopped.' : p?.stage === 'queued' ? 'Queued. Waiting for a worker; the rota is unchanged.' : p ? `Worker update ${Math.floor(age)} seconds ago.` : 'Waiting for the first worker update.'}</p>
    ${p?.stages.length ? `<ol class="balance-progress__stages" aria-label="Preview stages">${p.stages.map(s => {
      const done = p.completed_stages.includes(s.key), current = s.key === p.stage;
      return `<li class="${done ? 'is-done' : current ? 'is-current' : ''}" ${current ? 'aria-current="step"' : ''}><span aria-hidden="true">${done ? '✓' : current ? '●' : '○'}</span> ${escape(s.label)} <small>${done ? 'Done' : current ? 'In progress' : 'Next'}</small></li>`;
    }).join('')}</ol>` : ''}
    ${p && Object.keys(p.metrics).length ? `<dl class="balance-progress__metrics">${Object.entries(p.metrics).map(([key,value]) => `<div><dt>${escape(metricNames[key] || key.replace(/_/g,' '))}</dt><dd>${escape(Number(value).toLocaleString())}</dd></div>`).join('')}</dl>` : ''}
    <p class="hint">No duties are changed. Close and reopen Balance duties to resume this saved preview. Elapsed time continues while the window is open; worker updates confirm observed activity.</p>
  </section>`;
}
