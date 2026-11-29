import { esc as escapeHtml } from "./ui";

export interface AnalysisBarEntry {
  label: string;
  total: number;
  weekend?: number;
  title?: string;
}

const DEFERRED_CHART_THRESHOLD = 40;

function renderColumns(entries: AnalysisBarEntry[], max: number, plotHeight: number): string {
  const value = (number: number) => Number.isFinite(number) ? escapeHtml(String(number)) : "Unavailable";
  const height = (number: number) => Math.round(number / max * plotHeight);
  const bar = (number: number, kind: string) => `<div class="bar ${kind}" ${number === 0 ? 'hidden' : ''} style="height:${height(number)}px"></div>`;
  return entries.map(entry => {
    const weekend = entry.weekend ?? 0;
    const canPlot = Number.isFinite(entry.total) && entry.total >= 0
      && (entry.weekend === undefined || (Number.isFinite(entry.weekend) && entry.weekend >= 0 && entry.weekend <= entry.total));
    const bars = !canPlot ? '<span class="chart-unavailable">&#8212;</span>'
      : entry.weekend !== undefined ? `${bar(weekend, "weekend-bar")}${bar(entry.total - weekend, "weekday-bar")}` : bar(entry.total, "weekday-bar");
    return `<div class="bar-col" aria-hidden="true"><span>${value(entry.total)}</span><div class="bar-stack">${bars}</div><small>${escapeHtml(entry.label)}</small></div>`;
  }).join("");
}

/** Presentation only: callers retain their existing analysis calculations and exports. */
export function renderAnalysisBars(entries: AnalysisBarEntry[], title: string, maxH = 120): string {
  if (!entries.length) return '<p class="empty">No chart data available for this scope.</p>';
  const stacked = entries.some(entry => entry.weekend !== undefined);
  const canPlot = (entry: AnalysisBarEntry) => Number.isFinite(entry.total) && entry.total >= 0
    && (entry.weekend === undefined || (Number.isFinite(entry.weekend) && entry.weekend >= 0 && entry.weekend <= entry.total));
  const max = entries.reduce((largest, entry) => canPlot(entry) ? Math.max(largest, entry.total) : largest, 1);
  const value = (number: number | undefined) => Number.isFinite(number) ? escapeHtml(String(number)) : "Unavailable";
  const plotHeight = Number.isFinite(maxH) && maxH > 0 ? Math.min(600, maxH) : 120;
  const deferred = entries.length > DEFERRED_CHART_THRESHOLD;
  // A JSON payload avoids constructing thousands of offscreen decorative DOM nodes.
  // The exact accessible table below is always rendered immediately.
  const payload = deferred ? JSON.stringify({ entries, max, plotHeight }).replace(/</g, "\\u003c") : "";
  const columns = deferred ? '<span aria-hidden="true">Chart loads when in view. Exact values are available in View chart data.</span>' : renderColumns(entries, max, plotHeight);
  const rows = entries.map(entry => `<tr><th scope="row">${escapeHtml(entry.title ?? entry.label)}</th><td data-label="Total">${value(entry.total)}</td>${stacked ? `<td data-label="Weekend">${value(entry.weekend)}</td><td data-label="Weekday">${value(canPlot(entry) && entry.weekend !== undefined ? entry.total - entry.weekend : undefined)}</td>` : ""}</tr>`).join("");
  return `<figure class="analysis-chart"${deferred ? ' data-deferred-analysis-chart="pending"' : ""}>
    <figcaption class="analysis-chart-title visually-hidden">${escapeHtml(title)}</figcaption>
    ${stacked ? '<p class="chart-legend"><span><i class="analysis-chart-swatch is-weekend" aria-hidden="true"></i>Weekend · striped</span><span><i class="analysis-chart-swatch is-weekday" aria-hidden="true"></i>Weekday · solid</span></p>' : ""}
    <div class="bar-chart" role="region" aria-label="${escapeHtml(title)} visual chart" tabindex="0">${columns}</div>
    ${entries.some(entry => !canPlot(entry)) ? '<p class="chart-data-note">Some values cannot be plotted. Check the data table for the returned values.</p>' : ""}
    ${deferred ? `<script type="application/json" data-analysis-chart-payload>${payload}</script>` : ""}
    <details class="chart-data"><summary>View chart data<span class="visually-hidden">: ${escapeHtml(title)}</span></summary>
      <p class="comparison-scroll-cue">If columns extend beyond this panel, scroll horizontally. Keyboard: focus the table region and use the arrow keys.</p>
      <div class="chart-data__scroll" role="region" aria-label="${escapeHtml(title)} data" tabindex="0">
        <table><caption>${escapeHtml(title)}</caption><thead><tr><th scope="col">Period</th><th scope="col">Total</th>${stacked ? '<th scope="col">Weekend</th><th scope="col">Weekday</th>' : ""}</tr></thead><tbody>${rows}</tbody></table>
      </div>
    </details>
  </figure>`;
}


const chartInstallations = new WeakSet<Document>();

/** Defer only large decorative charts. Data, keyboard access and printing remain immediate. */
export function installDeferredAnalysisCharts(root: Document = document): void {
  if (chartInstallations.has(root)) return;
  chartInstallations.add(root);
  const view = root.defaultView;
  if (!view) return;
  const pending = new Set<HTMLElement>();
  const hydrate = (figure: HTMLElement) => {
    if (figure.dataset.deferredAnalysisChart !== "pending") return;
    const payload = figure.querySelector<HTMLScriptElement>("script[data-analysis-chart-payload]");
    const chart = figure.querySelector<HTMLElement>(".bar-chart");
    if (!payload || !chart) return;
    const { entries, max, plotHeight } = JSON.parse(payload.textContent || "{}");
    chart.innerHTML = renderColumns(entries, max, plotHeight);
    figure.dataset.deferredAnalysisChart = "ready";
    payload.remove();
    pending.delete(figure);
    intersection?.unobserve(figure);
  };
  const intersection = typeof view.IntersectionObserver === "function"
    ? new view.IntersectionObserver(records => records.forEach(record => {
      if (record.isIntersecting) hydrate(record.target as HTMLElement);
    }), { rootMargin: "200px" }) : null;
  const scan = () => {
    // Removed view nodes must not remain retained by the observer between navigation.
    for (const figure of pending) if (!figure.isConnected) {
      intersection?.unobserve(figure); pending.delete(figure);
    }
    root.querySelectorAll<HTMLElement>('[data-deferred-analysis-chart="pending"]').forEach(figure => {
      if (pending.has(figure)) return;
      pending.add(figure);
      if (intersection) intersection.observe(figure); else hydrate(figure);
    });
  };
  let scheduled = false;
  const mutation = new view.MutationObserver(() => {
    if (scheduled) return;
    scheduled = true;
    view.requestAnimationFrame(() => { scheduled = false; scan(); });
  });
  mutation.observe(root.documentElement, { childList: true, subtree: true });
  root.addEventListener("focusin", event => {
    const target = event.target;
    if (target instanceof view.Element) {
      const figure = target.closest<HTMLElement>('[data-deferred-analysis-chart="pending"]');
      if (figure) hydrate(figure);
    }
  });
  const printDetails = new Map<HTMLDetailsElement, boolean>();
  view.addEventListener("beforeprint", () => {
    scan();
    [...pending].forEach(hydrate);
    root.querySelectorAll<HTMLDetailsElement>('details.chart-data').forEach(details => {
      if (!printDetails.has(details)) printDetails.set(details, details.open);
      details.open = true;
    });
  });
  view.addEventListener('afterprint', () => {
    for (const [details, wasOpen] of printDetails) if (details.isConnected) details.open = wasOpen;
    printDetails.clear();
  });
  scan();
}
