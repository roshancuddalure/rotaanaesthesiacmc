const escapeHtml = (value: unknown) => String(value ?? "").replace(/[&<>"\']/g, c => ({"&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"})[c]!);

export interface PlanningExecution {
  version: number; workload: string; engine: string; gpu_used: boolean;
  browser_preference_applied: boolean; elapsed_ms: number;
  stage_ms: Record<string, number>; reason: string; timing_scope: string;
}

/** Report actual execution, independently of the browser's GPU preference. */
export function planningExecutionHtml(execution?: PlanningExecution): string {
  if (!execution) return "";
  const esc = escapeHtml;
  const milliseconds = (value: number) => Number.isFinite(value) && value >= 0 ? `${(value / 1000).toFixed(2)} s` : "Not recorded";
  return `<details class="compute-help" data-planning-execution>
    <summary>Computation: ${execution.gpu_used ? "GPU-assisted" : "server CPU"} &middot; ${esc(milliseconds(execution.elapsed_ms))}</summary>
    <p>${esc(execution.reason)}</p><p>${esc(execution.timing_scope)}</p>
    <dl>${Object.entries(execution.stage_ms).map(([stage, ms]) => `<dt>${esc(stage.replace(/_/g, " "))}</dt><dd>${esc(milliseconds(ms))}</dd>`).join("")}</dl>
    <p>Changing the compute preference does not change clinical rules or duty targets.</p>
  </details>`;
}
