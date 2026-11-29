import './rota-table-context.css';

/** Preserve the identifying date or person while reading wide rota reports.
 * Existing nodes, sorting, actions and saved data are never replaced.
 */
export function refreshRotaTableContext(doc: Document): void {
  const isRota = /^(Rota Template|Rota Review|Publish & Export)$/.test(
    doc.querySelector('#section-eyebrow')?.textContent?.trim()
      ?? doc.querySelector('#section-title')?.textContent?.trim() ?? '',
  );
  doc.querySelectorAll<HTMLTableElement>('#view-root table').forEach(table => {
    const first = table.tHead?.rows[0]?.cells[0];
    const label = first?.textContent?.trim() ?? '';
    const applicable = isRota && /^(Date|Member|Person)$/.test(label)
      && first?.colSpan === 1;
    table.classList.toggle('rota-context-table', applicable);
    if (!applicable) return;
    const region = table.closest<HTMLElement>('.table-scroll, .table-panel');
    if (!region) return;
    if (!region.hasAttribute('tabindex')) region.tabIndex = 0;
    if (!region.hasAttribute('role')) region.setAttribute('role', 'region');
    if (!region.hasAttribute('aria-label') && !region.hasAttribute('aria-labelledby')) {
      const title = region.querySelector('h3, caption')?.textContent?.trim();
      region.setAttribute('aria-label', title || `Rota report with ${label.toLowerCase()} context`);
    }
  });
}
